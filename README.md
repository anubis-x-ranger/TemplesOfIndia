# Temples of India

An open, free 3D archive of Indian temples built before the 17th century, viewable in any browser on any phone.

- **See each temple under real light:** the sun, moon and sky are computed for the temple's exact location on any date and at any time, so you can watch sunrise, noon, golden hour, a full-moon night, or a sanctum lit only by oil lamps.
- **Download the models** (glTF/GLB, full-resolution sources, a Blender lighting template) under open licences, and open them in Blender or any other 3D app.
- **Help build it:** a capture guide and contribution flow let anyone add a temple.

The full project plan is in [`docs/PLAN.md`](docs/PLAN.md): technology choices, the lighting model, performance budgets, the asset pipeline, the catalogue, the roadmap and the open decisions.

## Status

**Phase 0 (foundations), in progress.** What works now:

- **Lighting lab** (`/lab/`): a three.js viewer (WebGPU, falling back to WebGL 2) that lights a temple with the real sun, moon and sky for any date and time at the temple's location. It has presets for sunrise, noon, golden hour, sunset, blue hour, full-moon night and new-moon night, an **Eye** mode (night vision, Purkinje shift) and a **Camera** mode (long exposure). It also shows the moon phase and tithi.
- **The model is a stand-in.** It is procedurally generated, not a real temple, and it is labelled as such everywhere. Real models come next.
- **Catalogue:** a JSON Schema for temple records, and 3 draft records (Konark, Brihadisvara, Kandariya Mahadeva) with pages on the site. [`data/candidates`](data/candidates/README.md) lists 759 candidate temples from Wikidata for curators to check.
- **CI** validates records, type-checks, runs the tests, builds the site, and enforces the performance budgets.

See the roadmap in the plan for what comes next.

## Run it locally

You need Node 22.23 or later and pnpm 10 (`corepack enable` sets up pnpm).

```sh
pnpm install
pnpm dev        # generates the test model, then serves the site at http://localhost:4321
pnpm check      # validate records, type-check, unit tests
pnpm build      # production build in apps/web/dist, then the performance budget check
```

Other tasks:

```sh
pnpm --filter @temples/pipeline catalogue   # refresh data/candidates from Wikidata
```

## What's where

| Path | What it is |
|---|---|
| `apps/web` | The website (Astro, static): home, temple pages, lighting lab |
| `packages/viewer` | `<temple-viewer>`, the 3D viewer as a web component, embeddable in any page |
| `packages/sky` | Sun and moon positions, atmosphere, light levels, exposure and tithi. Pure TypeScript, with tests |
| `packages/schema` | The JSON Schema for temple records, its types, and the record loader |
| `data/temples` | One folder per temple, with `temple.yaml` (metadata is CC0) |
| `data/candidates` | Candidate temples from Wikidata, waiting to be checked |
| `pipeline` | Validation of records, model generation and optimisation, budget checks, the Wikidata import |
| `docs` | The [plan](docs/PLAN.md), the [capture guide](docs/capture-guide.md), [model sources](docs/model-sources.md) and the [hosting setup](docs/hosting.md) |

## Licences

Code is licensed under the [Apache License 2.0](LICENSE). Like MIT it lets anyone use, change and share the code, and it also gives every user a licence to any patents contributors hold on their contributions. Anyone who sues over such patents loses that licence.

Temple metadata is CC0. Models will be CC BY 4.0 unless a source requires otherwise. *(The metadata and model licences are the plan's recommended defaults, §13.)*
