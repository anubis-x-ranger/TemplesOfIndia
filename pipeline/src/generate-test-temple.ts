// Build the procedural test temple, optimise it the way every model will be optimised, validate
// it, and write it with a content-hashed name plus a manifest.
//
//   apps/web/public/assets/test-temple/test-temple.<hash>.glb
//   apps/web/public/assets/test-temple/manifest.json
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { cloneDocument, dedup, meshopt, prune, quantize, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { validateBytes } from 'gltf-validator';
import { findRepoRoot } from '@temples/schema/loader';
import { MATERIALS, type MaterialName, buildTestTemple } from './test-temple.ts';

const NOTICE = 'Procedurally generated test model. Not a real building.';

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

const model = buildTestTemple();
const doc = new Document();
const buffer = doc.createBuffer();
doc.getRoot().getAsset().generator = 'Temples of India asset pipeline';
doc.getRoot().getAsset().copyright = `CC0-1.0. ${NOTICE}`;

const materials = new Map<MaterialName, ReturnType<Document['createMaterial']>>();
for (const [name, m] of Object.entries(MATERIALS) as [MaterialName, (typeof MATERIALS)[MaterialName]][]) {
  materials.set(name, doc.createMaterial(name).setBaseColorFactor([...m.color, 1]).setRoughnessFactor(m.roughness).setMetallicFactor(0));
}

const scene = doc.createScene('test-temple');
const root = doc.createNode('test-temple').setExtras({ procedural: true, notice: NOTICE, coordinates: '+X east, +Y up, -Z north, metres' });
scene.addChild(root);
for (const m of model.meshes) {
  const accessor = (type: 'VEC3' | 'SCALAR', array: Float32Array | Uint32Array) =>
    doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', accessor('VEC3', new Float32Array(m.positions)))
    .setAttribute('NORMAL', accessor('VEC3', new Float32Array(m.normals)))
    .setAttribute('COLOR_0', accessor('VEC3', new Float32Array(m.colors)))
    .setIndices(accessor('SCALAR', new Uint32Array(m.indices)))
    .setMaterial(materials.get(m.material)!);
  root.addChild(doc.createNode(m.name).setMesh(doc.createMesh(m.name).addPrimitive(prim)));
}

await doc.transform(dedup(), weld(), prune());

// Validate the quantized (uncompressed) form: the Khronos validator cannot read meshopt data.
const check = cloneDocument(doc);
await check.transform(quantize());
const report = await validateBytes(await io.writeBinary(check));
const issues = report.issues;
if (issues.numErrors > 0) {
  console.error(JSON.stringify(issues.messages.filter((m: { severity: number }) => m.severity === 0), null, 2));
  throw new Error(`glTF validation failed with ${issues.numErrors} errors`);
}

// Compress: reorder for the GPU cache, quantize, and meshopt-encode.
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
const glb = await io.writeBinary(doc);

// Read it back to prove the compressed file decodes, and count what it holds.
const back = await io.readBinary(glb);
let triangles = 0;
let vertices = 0;
for (const mesh of back.getRoot().listMeshes()) {
  for (const prim of mesh.listPrimitives()) {
    triangles += (prim.getIndices()?.getCount() ?? 0) / 3;
    vertices += prim.getAttribute('POSITION')?.getCount() ?? 0;
  }
}

const sha256 = createHash('sha256').update(glb).digest('hex');
const file = `test-temple.${sha256.slice(0, 12)}.glb`;
const outDir = join(findRepoRoot(), 'apps', 'web', 'public', 'assets', 'test-temple');
mkdirSync(outDir, { recursive: true });
for (const f of readdirSync(outDir)) rmSync(join(outDir, f));
writeFileSync(join(outDir, file), glb);

const round = (v: number[]) => v.map((x) => Math.round(x * 100) / 100);
const manifest = {
  id: 'test-temple',
  kind: 'procedural-stand-in',
  notice: NOTICE,
  licence: 'CC0-1.0',
  coordinates: '+X east, +Y up, -Z north, metres',
  height_m: Math.round(model.height * 10) / 10,
  bounds: { min: round(model.bounds.min), max: round(model.bounds.max) },
  lods: [{ level: 0, file, bytes: glb.byteLength, sha256, triangles, vertices, compression: 'EXT_meshopt_compression + KHR_mesh_quantization' }],
  validation: { validator: 'Khronos glTF-Validator', errors: issues.numErrors, warnings: issues.numWarnings },
};
writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

console.log(`✓ ${file}: ${(glb.byteLength / 1024).toFixed(0)} KB, ${triangles.toLocaleString('en')} triangles, ${vertices.toLocaleString('en')} vertices, height ${manifest.height_m} m, validator ${issues.numErrors} errors / ${issues.numWarnings} warnings`);
