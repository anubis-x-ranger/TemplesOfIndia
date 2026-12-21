# Temples of India: Project Plan

> **Goal:** an open, free, fast 3D archive of every Indian temple built before the 17th century (construction begun on or before 1600 CE). Anyone can open a temple in a browser on an ordinary phone, look at it under real light for that place and date (sunrise, noon, golden hour, a full-moon night, a sanctum lit only by oil lamps) and download the model for Blender or any other 3D tool.

*Status: draft v1 · December 2026*

---

## 1. Guiding principles

1. **Built for the public.** Free, no login, no app to install. It must work on an entry-level Android phone on mobile data, not only on a gaming PC.
2. **Fast by default.** Every page is static HTML that loads at once. The 3D model streams in step by step, and extra detail is optional.
3. **Open standards, open licences.** glTF, 3D Tiles, Creative Commons, open-source code. No proprietary format or single vendor that can lock the archive in.
4. **Honest about what is shown.** Every model says how it was made, by whom, how accurate it is, and which parts are conjecture.
5. **Respectful.** Follow ASI rules and the wishes of living temples. Nothing is captured where photography is forbidden, which includes many sanctums.
6. **Built to last beyond us.** Raw data is archived with DOIs, and the catalogue syncs with Wikidata, so the work survives even if this website does not.

---

## 2. What we are building

| Part | What it is |
|---|---|
| **Catalogue** | Every qualifying temple, including the ones with no model yet: location, date, dynasty, style, material, protection status, photos. Browse it by map, century, dynasty, style or state. |
| **Viewer** | A three.js viewer that lights each temple with the real sun, moon and sky for its coordinates on any date and at any time. |
| **Downloads** | A GLB file that opens directly in Blender, Windows 3D Viewer and similar tools; full-resolution source files for professionals; USDZ for iPhone AR; a Blender lighting template. |
| **Contribute** | A capture guide, an upload flow, review and credit, so the community can add temples. |

### 2.1 Viewer features

**MVP (Phase 1)**
- Orbit, zoom, pan and tap-to-focus, plus a first-person **walk mode** at eye height.
- **Date and time controls:** a 24-hour slider, a date picker, a "now at the temple" button (IST) and a time-lapse play button (watch sunrise to sunset).
- **Presets:** Sunrise · Noon · Golden hour · Sunset · Blue hour · Full-moon night · New-moon night.
- **Moon phase** indicator, with "jump to next Purnima / Amavasya". A tithi is just the moon's angular distance from the sun divided into 12° steps, so it can be computed exactly from the same astronomy library.
- Two ways to see at night: **Eye** (what a person standing there would see) and **Camera** (a long-exposure photo).
- Automatic quality level, a manual override, and a **data-saver** mode.
- **Share links** that reproduce the exact view (camera position plus date and time). These matter a lot for WhatsApp sharing, and each temple gets a pre-rendered preview card.
- Download buttons with file sizes shown.

**Later phases**
- **Oil-lamp (diya) lighting** in the mandapa and garbhagriha, with a toggle between "today" (floodlights) and "historical" (lamps only). This shows the designed progression from a bright exterior to the dark womb-chamber.
- **Real night sky:** stars and planets placed correctly for the date and place, with an optional nakshatra overlay.
- **Astronomical alignments:** "jump to the event" for documented alignments, for example the equinox sunrise reported to light the sanctum at Modhera Sun Temple, or the Makara Sankranti sun at Gavi Gangadhareshwara. Users can test the claim themselves.
- **Architecture tools:** plan and section views (clipping planes), a measuring tool, a human-scale figure, and two temples side by side at the same scale.
- **Annotated hotspots** (shikhara, vimana, mandapa, gopuram, amalaka…) and **guided tours** with narration in several languages.
- **Historical sky:** the sun's path in the year of construction, which differs slightly from today's because the Earth's axial tilt changes over centuries.
- **Weather and season:** monsoon overcast, haze, wet stone.
- **Then and now:** reconstructions of ruined temples (for example Martand), always clearly labelled as conjecture with sources.
- **WebXR:** AR (place the temple on your table) and a VR walk-through.
- **Photoreal mode** using Gaussian splats, as an alternative "as captured" view (see §3).

---

## 3. Key technology decisions

You asked for the best option for public use rather than a particular tool. Here are the choices and the reasons for each.

| Layer | Choice | Why |
|---|---|---|
| 3D engine | **three.js**, `WebGPURenderer` with automatic WebGL 2 fallback, lighting written in TSL so it runs on both | Largest web-3D community, small core, full control over custom lighting, and ready-made add-ons for 3D Tiles and splats. WebGPU now ships in most major browsers, and the fallback covers the rest. |
| Delivery format | **glTF 2.0 / GLB** + meshopt compression + mesh quantization + **KTX2 (Basis Universal)** textures | An open ISO/Khronos standard that loads natively in three.js and Blender. Meshopt decodes fast on weak phones, and KTX2 textures stay compressed on the GPU, which is the biggest mobile memory saving. |
| Large sites (Hampi, Khajuraho groups, Ellora) | **OGC 3D Tiles 1.1** + `3d-tiles-renderer` (NASA-AMMOS) | Streams only what is visible at the right level of detail, so a whole complex works on a phone. |
| Sun, moon and stars | **Astronomy Engine** (MIT) | Accurate to about an arcminute over many centuries, which suits historical dates. Gives sun and moon positions, moon phase, equinoxes and sidereal time. *SunCalc is a lighter alternative but less accurate for the far past.* |
| Sky | three.js `Sky` (Preetham model) for the MVP; evaluate **`@takram/three-atmosphere`** (precomputed Bruneton scattering) for higher quality | Start simple, upgrade to physically based twilight and sky colour. |
| Website | **Astro** (static output), with the viewer as a `<temple-viewer>` **web component** | Temple pages are plain HTML (instant, searchable, shareable). The 3D code loads only when someone opens the viewer. A web component can also be embedded by museums, schools and other sites. |
| Map | **MapLibre GL JS** + OpenStreetMap data as a self-hosted **Protomaps PMTiles** file | Free, no API key or per-view billing. |
| Search | **Pagefind** | Static search with no server. |
| Hosting and CDN | **Cloudflare Pages** at `temples.satyajitsahu.in` + **R2** object storage at `temples-assets.satyajitsahu.in` (setup in [`hosting.md`](hosting.md)) | R2 charges **no egress fees**, which matters most for big 3D files. Cloudflare has many points of presence across India, and the portfolio domain's DNS is already there. |
| Catalogue data | YAML files in git + JSON Schema, keyed by **Wikidata QIDs** | Every change can be reviewed in a pull request; no database to run. Metadata is CC0 so improvements can flow back to Wikidata. |
| Asset pipeline | glTF-Transform, meshoptimizer (`gltfpack`), KTX-Software, Khronos glTF-Validator, headless Blender, Obj2Tiles, all run in **GitHub Actions** | Open source, scriptable, reproducible. |
| Reconstruction | RealityScan (formerly RealityCapture) or Agisoft Metashape; open-source route: COLMAP + OpenMVS or Meshroom | Contributors use what they have; the pipeline only accepts the output. |
| Long-term archive | **Zenodo** (DOIs) and/or **Internet Archive** for raw photos and scans | Free, permanent and citable. |
| Analytics | Cookieless analytics + real-user performance monitoring (load time, fps, device) | Shows where the experience is slow, without tracking people. |

### Considered and rejected

- **Cloud rendering / pixel streaming** (for example Unreal Pixel Streaming): needs a GPU server for every concurrent viewer, so cost grows with the audience, and latency on mobile networks is poor. Rendering on the user's device costs nothing extra per viewer.
- **Unity or Unreal WebGL exports:** tens of MB of engine runtime before anything appears, and poor on mobile.
- **Native apps first:** installing is a barrier. The web reaches everyone, and an installable PWA can come later.
- **Gaussian splats as the main format:** they look stunning, but lighting is baked in, so they cannot be relit for moonlight. Relighting needs meshes with clean PBR textures. Splats are added later as an optional photoreal mode (for example with the Spark renderer).
- **Models stored in git or Git LFS:** size and bandwidth limits and costs. Git holds code and metadata; models live in R2.
- **Babylon.js:** an excellent engine with more built in, but a larger bundle and a smaller ecosystem for 3D Tiles and splats. It remains a reasonable fallback if three.js ever falls short.

---

## 4. Architecture

```mermaid
flowchart LR
  subgraph Capture
    A["Photos / drone / laser scans"] --> B["Reconstruction<br/>RealityScan, Metashape, COLMAP"]
    B --> C["Cleanup in Blender<br/>scale, true north, de-light, bake"]
  end
  C -->|"master GLB + raw archive"| D[("R2: masters")]
  D --> E["CI pipeline<br/>validate, LODs, meshopt, KTX2,<br/>3D Tiles, thumbnails, budgets"]
  E --> F[("R2: delivery assets<br/>content-hashed")]
  G["data/temples/*.yaml<br/>+ Wikidata sync"] --> H["Astro static build"]
  H --> I["Cloudflare CDN"]
  F --> I
  I --> J["Browser: temple page + viewer<br/>three.js + sun/moon model"]
  I --> K["Downloads<br/>GLB, OBJ/PLY, USDZ, .blend"]
  D --> L["Zenodo / Internet Archive<br/>raw data with DOI"]
```

There is no application server. The site is static, and the only server-side code is a small Cloudflare Worker that hands out signed upload URLs to contributors.

**Addresses**, all subdomains of the portfolio domain `satyajitsahu.in`:
- `temples.satyajitsahu.in`: the website (Cloudflare Pages).
- `temples-assets.satyajitsahu.in`: 3D models, textures, posters and downloads (R2).
- `<branch>.<project>.pages.dev`: an automatic preview for every branch and pull request.

Step-by-step setup is in [`hosting.md`](hosting.md).

### 4.1 Proposed repository layout

```
TemplesOfIndia/
├── apps/
│   └── web/                  # Astro site: catalogue, map, temple pages, docs
├── packages/
│   ├── viewer/               # <temple-viewer> web component (three.js + TypeScript)
│   ├── sky/                  # sun / moon / stars / exposure model: pure TS, unit-tested
│   └── schema/               # JSON Schema + TS types for temple records
├── pipeline/
│   ├── optimize/             # glTF-Transform scripts: LODs, meshopt, KTX2, budget checks
│   ├── blender/              # headless Blender scripts: align north, bake maps, export
│   ├── tiles/                # 3D Tiles generation for large sites
│   └── catalogue/            # Wikidata / ASI list importers
├── data/
│   └── temples/
│       └── konark-sun-temple/
│           ├── temple.yaml   # metadata, provenance, pointer to asset manifest
│           └── tour.yaml     # optional guided tour and annotations
├── docs/                     # this plan, capture guide, contributing, glossary
└── .github/workflows/        # validate data, process assets, deploy previews
```

This is a pnpm workspace in TypeScript. No binary assets are committed: everything heavy lives in R2 under content-hashed paths.

---

## 5. The lighting model

### 5.1 Why this is harder than it looks

1. **Captured textures contain the light of the day they were photographed.** A photogrammetry model shot at 2 pm has 2 pm shadows painted into its colours, so "moonlight" would still show the afternoon sun. Fix: capture on overcast days or in even shade, shoot a colour checker, and run a **de-lighting** step (for example Metashape's lighting-removal tool) to recover the true stone colour (albedo). QA rejects models with strong baked shadows.
2. **Models must be in metres and aligned to true north.** Otherwise the sun comes from the wrong side. Convention: glTF +Y up, 1 unit = 1 m, −Z = true north, +X = east. The pipeline enforces it, using GPS-tagged photos or ground control points.
3. **The brightness range is enormous.** Noon sun is about 400,000 times brighter than full moonlight. That needs physical light units and a camera-style exposure model, not a single brightness slider.

### 5.2 Components

| Component | Approach |
|---|---|
| Sun and moon position | Astronomy Engine, using the temple's latitude and longitude and the chosen date and time (IST converted to UTC). |
| Sunlight | `DirectionalLight` in lux; colour and intensity derived from altitude and air mass (warm and dim near the horizon). |
| Sky and ambient light | A physically based atmosphere (Rayleigh, Mie and ozone, evaluated at the sRGB primaries' dominant wavelengths so twilight turns blue), computed on the CPU into a small sky radiance map only when the time changes. The sky dome samples the map, and its irradiance lights the scene. *(Built in Phase 0; a PMREM environment map for reflections can come later.)* |
| Moonlight | `DirectionalLight` at about 0.1–0.3 lux for a full moon, using a real **lunar phase curve**: a half moon gives about 10% of full-moon light, not 50%. |
| Stars | A bright-star catalogue placed using local sidereal time, so the constellations over the temple are correct for that night. |
| Exposure | A physical camera exposure (EV100) with smooth **eye adaptation** between day and night, using the Frostbite/Filament formula with pre-exposure so bright values do not overflow half-float buffers. |
| Tone mapping | Khronos PBR Neutral for accurate stone colour, with its toe applied to luminance at half strength. The standard toe more than doubles saturation in moonlight. Exposure is calibrated so a grey card in daylight renders at 18%, as a camera would. *(Built in Phase 0.)* |
| Night vision ("Eye" mode) | Simulates the Purkinje effect: below a luminance threshold, colours desaturate and shift blue, and fine detail softens, as in real human night vision. "Camera" mode skips this and looks like a long-exposure photo, with warm moonlight and a starry sky. |
| Shadows | Cascaded shadow maps for the sun and moon; ambient occlusion baked from the full-resolution scan into textures (cheap and very effective); GTAO only on high-end devices. |
| Lamps (later phase) | Point lights at about 1800 K with gentle flicker; only one or two cast shadows, for performance. |
| Horizon (later phase) | Terrain from the Copernicus GLO-30 elevation model around each site, so sunrise happens at the moment it really does there (hills, Hampi's boulders). |
| Stone materials | PBR roughness tuned per stone: sandstone, granite, khondalite, chloritic schist (soapstone), basalt, marble. |

### 5.3 Reference light levels

| Condition | Illuminance (lux) | ≈ EV100 |
|---|---|---|
| Direct sun, clear noon | ~100,000 | 15 |
| Overcast day | 1,000–10,000 | 9–12 |
| Sunrise / sunset | ~400 | 7 |
| End of civil twilight | ~3 | 0 |
| Full moon | 0.1–0.3 | −3 |
| Half moon | ~0.02 | −7 |
| Starlight only | ~0.001 | −11 |

### 5.4 The same light in Blender

Each download includes a `.blend` template that uses Blender's built-in **Sun Position** extension, set to the temple's coordinates. A Blender user can make the same lighting study offline, or render high-quality stills and animations.

---

## 6. Performance plan

### 6.1 Budgets (checked automatically in CI)

| Metric | Budget |
|---|---|
| Temple page before 3D (HTML + CSS + JS) | ≤ 150 KB transferred; Lighthouse performance ≥ 90 |
| Viewer code, lazy-loaded | ≤ 400 KB gzip |
| Poster image | ≤ 80 KB (AVIF/WebP) |
| First 3D view (preview level of detail) | ≤ 3 MB; interactive in under 5 s on 4G on a mid-range Android phone |
| Full detail, streamed and optional | ≤ 40 MB per temple; ≤ 1.5 M triangles on screen on mobile |
| Frame rate | ≥ 30 fps on mid-range phones, 60 fps on desktop |
| GPU memory | ≤ 300 MB on mobile |

### 6.2 How we meet them

**Assets**
- Levels of detail (LODs): about 50k, 300k and 1–2 M triangles. Normal and AO maps baked from the full scan make the light versions look detailed.
- Texture sizes of 1K, 2K and 4K, all KTX2 (ETC1S for colour, UASTC for normal maps).
- Big complexes become 3D Tiles (hierarchical LOD), so only what is visible is downloaded.

**Loading**
- The poster image appears at once, the preview LOD loads next, and detail streams in after it.
- Mesh and texture decoders are self-hosted and run in Web Workers, so the page never freezes.
- Nothing 3D downloads until the user opens the viewer. On mobile data or with Save-Data on, the viewer shows "Load 3D (12 MB)" first.

**Runtime**
- A starting quality tier is chosen from the GPU (`detect-gpu`), then adjusted from live frame times.
- Resolution adapts automatically, and shadow-map size, cascades and ambient occlusion follow the tier.
- **Render on demand:** when nothing moves, nothing renders. This makes a large battery difference on phones.

**Network**
- Content-hashed, immutable URLs, cached for a year at the CDN and in the browser.
- Brotli compression, HTTP/3, and Indian CDN locations.
- A service worker keeps visited temples available offline, which helps at sites with poor signal.

**Testing**
- Three **reference phones** (low, mid, high) are tested before every release, and the low-end one represents most Indian users.
- Real-user monitoring shows which devices struggle.
- A **lite mode** (turntable video and 360° images) serves devices that cannot run 3D.

---

## 7. Asset pipeline

### 7.1 Capture

Capture protocol highlights (full guide in `docs/capture-guide.md`, written in Phase 2):
- Overcast light or even shade; no flash; RAW where possible; a colour checker in a few frames.
- 70–80% overlap, in rings at several heights; detail passes on sculpture.
- Scale bars and GPS, plus ground control points for higher tiers.
- Early mornings to avoid crowds. People and vehicles are masked out automatically before reconstruction.
- **Permissions:** drones need DGCA Digital Sky clearance and ASI permission near protected monuments. Never capture where photography is prohibited. Each asset records the permission it was captured under.

**Quality tiers**, shown on every model:

| Tier | Method | Typical accuracy |
|---|---|---|
| Bronze | Phone photogrammetry, exterior | a few cm |
| Silver | DSLR or mirrorless + drone, georeferenced, interior where allowed | ~1–2 cm |
| Gold | Terrestrial laser scan + photogrammetry, survey-grade control | mm-level |

### 7.2 Processing steps

1. **Reconstruct** the dense mesh and texture (RealityScan, Metashape, or COLMAP + OpenMVS).
2. **Clean** in Blender: remove scaffolding and tourists, fill holes, set scale in metres, align to true north.
3. **De-light** textures to albedo.
4. **Make a master:** a high-resolution mesh with 8K textures, archived as the source of truth.
5. **Automated (CI):** retopologise and decimate into LODs → bake normal and AO maps → quantize and compress with meshopt → convert textures to KTX2 → validate with Khronos glTF-Validator → check budgets → render poster, share card and turntable with the same viewer in headless Chromium → upload to R2 under content hashes.
6. **Large sites:** tile into 3D Tiles 1.1 (Obj2Tiles or similar).

### 7.3 Outputs per temple

- `preview.glb` (≤ 2 MB), `lod1.glb`, `lod2.glb`, or `tileset.json` for large sites
- `download/temple.glb` (full resolution), `download/source.zip` (OBJ/PLY + 8K textures), `download/temple.usdz`, `download/lighting.blend`
- `poster.avif`, `share-card.jpg`, `turntable.mp4`
- `manifest.json`: sizes, hashes, triangle counts, provenance, licence

### 7.4 Contribution flow (CI)

1. The contributor uploads the master through a signed URL (Cloudflare Worker → R2).
2. They open a pull request that adds or updates `data/temples/<id>/temple.yaml`.
3. GitHub Actions validates the schema, processes the asset, checks budgets, and posts a **preview link** on the pull request.
4. A reviewer checks it against the QA list: scale, north, holes, de-lighting, licence proof, capture restrictions.
5. Merging publishes it.

**Security:** only data formats are accepted (glTF/GLB, OBJ, PLY, images). The automated pipeline never opens contributor `.blend` files, because Blender files can embed auto-running Python. Size limits apply, and processing runs in an isolated CI job.

---

## 8. Catalogue and data model

**Seeding the list:** a Wikidata query (Hindu, Jain and Buddhist temples in India with inception ≤ 1600), merged with the ASI list of Monuments of National Importance, state protected-monument lists and UNESCO listings. Many entries lack dates, so curation is ongoing work, and improved dates go back to Wikidata.

**Inclusion rule (proposed):** the main surviving fabric was begun on or before 1600 CE. Temples substantially rebuilt later are listed but flagged; Somnath, for example, is a 1951 structure on an ancient site.

**Example record:**

```yaml
id: konark-sun-temple
wikidata: Q…                 # canonical cross-reference
names:
  en: Konark Sun Temple
  hi: कोणार्क सूर्य मंदिर
location: { lat: 19.8876, lon: 86.0945, state: Odisha }
built:
  start: 1250                # CE (negative = BCE)
  precision: decade          # year | decade | century
  dynasty: Eastern Ganga
  patron: Narasimhadeva I
style: kalinga
religion: hindu
deity: surya
materials: [khondalite, laterite, chlorite]
protection: [asi-national, unesco-whs]
living_temple: false
capture_restrictions: []     # e.g. no-photography-in-sanctum
models:
  - id: konark-2027-a
    status: published        # planned | captured | processing | published
    authenticity: captured   # captured | restored | reconstructed
    tier: silver
    accuracy_cm: 2
    licence: CC-BY-4.0
    credits: [ ... ]
    manifest: assets/konark-sun-temple/<hash>/manifest.json
```

---

## 9. Content strategy: where thousands of models come from

**The real bottleneck is content, not code.** The catalogue comes first, so every temple has a page from day one, even before a model exists ("help us scan this temple"). Models come from five sources, cheapest first:

1. **Existing open models:** CC-licensed models on Sketchfab/Fab, CyArk Open Heritage, university projects. Check the licence of each and keep the attribution.
2. **Existing open photos:** Wikimedia Commons holds many photos of well-known temples, and a structure-from-motion reconstruction from them can give a usable exterior. Derivatives of CC BY-SA photos must stay BY-SA.
3. **Community capture:** "scan-a-thons" with architecture and engineering colleges, heritage-walk groups and INTACH chapters, and a 3D track alongside Wiki Loves Monuments, which has run in India. Phone photogrammetry is good enough for Bronze tier.
4. **Institutional scans:** partnerships with ASI, IITs, architecture schools, CyArk and similar bodies for Gold-tier laser scans.
5. **Reconstructions:** for ruined or lost temples, artist and scholar models, always labelled `reconstructed` with sources.

**AI** may help with masking people out of photos and with de-lighting. It never invents geometry that is presented as authentic.

### Wave 1: 20 temples spanning every major style, region, material and building type

| Temple | Place | Date (c.) | Why it is in wave 1 |
|---|---|---|---|
| Konark Sun Temple | Odisha | 1250 | Kalinga style, UNESCO, sun symbolism |
| Brihadisvara, Thanjavur | Tamil Nadu | 1010 | Chola granite vimana, UNESCO |
| Kandariya Mahadeva, Khajuraho | Madhya Pradesh | 1030 | Nagara peak, sandstone, UNESCO |
| Kailasa (Ellora Cave 16) | Maharashtra | 8th c. | Monolithic rock-cut, UNESCO |
| Shore Temple, Mahabalipuram | Tamil Nadu | early 8th c. | Pallava, coastal, UNESCO |
| Virupaksha, Pattadakal | Karnataka | 740 | Chalukya, UNESCO |
| Chennakeshava, Belur | Karnataka | 1117 | Hoysala soapstone, UNESCO |
| Ramappa (Rudreshwara) | Telangana | 1213 | Kakatiya, UNESCO |
| Vittala Temple complex, Hampi | Karnataka | 15th–16th c. | Vijayanagara; first 3D Tiles site |
| Modhera Sun Temple | Gujarat | 1026 | Solanki; equinox alignment |
| Mukteshwara, Bhubaneswar | Odisha | 10th c. | Small, ideal pipeline test |
| Dashavatara, Deogarh | Uttar Pradesh | 6th c. | Early Gupta temple |
| Mahabodhi, Bodh Gaya | Bihar | 5th–6th c. | Buddhist, brick, UNESCO |
| Ranakpur Jain Temple | Rajasthan | 15th c. | Jain, marble, complex interior |
| Martand Sun Temple | Jammu & Kashmir | 8th c. | Ruin; reconstruction candidate |
| Airavatesvara, Darasuram | Tamil Nadu | 12th c. | Chola, UNESCO |
| Durga Temple, Aihole | Karnataka | 7th–8th c. | Apsidal plan, early experiment |
| Elephanta Cave 1 | Maharashtra | 5th–6th c. | Rock-cut interior, UNESCO |
| Jageshwar group | Uttarakhand | 7th–12th c. | Himalayan cluster |
| Madan Kamdev | Assam | 10th–12th c. | Northeast, ruins |

Living temples where capture is restricted, such as Jagannath Puri and Lingaraja, are catalogued but modelled only from permitted exterior viewpoints, and only with the consent of the temple authority.

---

## 10. Roadmap

The timeline assumes a core team of two or three dedicated people. Community work starts running in parallel from Phase 2.

### Phase 0: Foundations (2–3 weeks)
- Settle the open decisions in §13; choose licences and a name.
- Monorepo skeleton (pnpm, TypeScript, Astro, Vite), CI, preview deployments on Cloudflare.
- Temple JSON Schema and 3 sample records.
- **Lighting spike:** a viewer with one test model, sun and moon from Astronomy Engine, EV exposure, and a date and time slider.
- Choose the 3 reference phones.
- **Exit:** a link anyone can open on a mid-range Android phone that shows a temple at any date and time at ≥ 30 fps.

### Phase 1: MVP (about 2 months)
- Viewer v1 with the MVP features in §2.1.
- Pipeline v1: scripted optimisation, with the Blender steps documented.
- Site: home, map, temple pages, downloads, licence and about pages.
- 5–10 temples published (open models first, then the first in-house captures).
- **Exit:** budgets met on all reference phones; 10 temples live.

### Phase 2: Catalogue and automated pipeline (about 2–3 months)
- Wikidata and ASI import → a complete candidate catalogue (thousands of pages, with "not yet modelled" status).
- Fully automated CI asset pipeline with budgets and pull-request previews.
- Search, filters, translation framework (English and Hindi first).
- Capture guide and contribution flow (upload Worker, pull-request template, QA checklist).
- First 3D Tiles site (Hampi Vittala complex).
- **Exit:** a contributor outside the core team takes a temple from photos to published with no help except review.

### Phase 3: Community, night and reach (from month 5, ongoing)
- Partnerships: colleges, INTACH, Wiki Loves Monuments, ASI, universities; scan-a-thons.
- Quality tiers and a reviewer team.
- Oil-lamp lighting, star field, moon-phase calendar of festivals.
- More languages (each featured temple's state language), guided tours, annotations.
- Lite mode and an offline PWA.
- **Exit:** 50+ temples modelled; contributors in 5+ states.

### Phase 4: Advanced (from month 8)
- Alignment events, historical sky, terrain horizon, weather.
- Plan and section views, measuring tool, side-by-side comparison.
- Labelled reconstructions; WebXR AR and VR; photoreal splat mode.
- A yearly dataset snapshot on Zenodo with a DOI, plus a public read-only API (static JSON).

---

## 11. Team and running costs

**Roles:** a 3D and web engineer (viewer and lighting); a pipeline and 3D artist (Blender, photogrammetry); a heritage researcher (catalogue, dates, texts); a community and partnerships lead. Volunteers can cover translation and review.

**Running costs stay very low:**
- The static site fits in free or cheap tiers.
- R2 storage costs about $0.015 per GB per month with **no download fees**. For example, 500 GB of delivery assets costs about $8/month, and 5 TB of masters and raw data about $75/month.
- Raw photo archives can go to Zenodo or Internet Archive at no cost.

The real costs are people's time and capture: travel and equipment (camera, drone, scanner rental), or partners who already own the equipment. Funding options include grants (Ministry of Culture and NMMA programmes, Wikimedia, heritage foundations) and transparent donations through a fiscal host such as Open Collective.

---

## 12. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Capture permissions (ASI, temple trusts, drones) block content | Partner early. Start with permitted ground photography and existing open data. Record the permission for each asset. |
| Religious sensitivity | Nothing captured in no-photography zones. An opt-out and takedown process. An advisory group that includes temple communities. Respectful presentation. |
| Lighting baked into textures breaks relighting | Overcast capture protocol, a mandatory de-lighting step, and a QA check. |
| Too slow on low-end phones, which excludes most users | Budgets enforced in CI, reference devices, quality tiers, lite mode. |
| Uneven quality across contributors | Quality tiers, a review checklist, provenance shown on every model. |
| Licence contamination | A provenance manifest per asset, a licence check in review, only clearly licensed inputs. |
| Thousands of temples to cover | Catalogue first, waves by priority, community campaigns. |
| Conjectural reconstructions mistaken for fact | Strict labels (captured / restored / reconstructed) with sources cited. |
| Malicious uploads | Data-only formats, sandboxed processing, size limits. |
| Rising costs | No egress fees, static hosting, grants and donations. |
| The project lives on a personal domain | If it outgrows the portfolio, add a dedicated domain and 301-redirect the old one, so shared links keep working (see [`hosting.md`](hosting.md)). Raw data in Zenodo and Internet Archive does not depend on the domain. |

---

## 13. Decisions needed from you

Each has a recommended default. Change any of them.

1. **Geography:** modern India first, with the data model ready to extend to the wider subcontinent later. *(Recommended)*
2. **What counts as a temple:** Hindu, Jain and Buddhist shrines, including rock-cut cave temples. Stupas, mosques and forts are out of scope for now. *(Recommended)*
3. **Cutoff:** main surviving fabric begun on or before 1600 CE; later rebuilds listed but flagged. *(Recommended)*
4. **Licences:** models **CC BY 4.0** (CC BY-SA where derived from SA sources) and metadata **CC0** (needed to sync with Wikidata) *(Recommended)*; code **Apache-2.0** *(decided: like MIT, plus an explicit patent licence from contributors)*.
5. **Ruins:** shown as they are today, with reconstructions as a separate, clearly labelled layer. *(Recommended)*
6. **Domain:** *decided*. The site is a subdomain of the portfolio, `temples.satyajitsahu.in`, with assets on `temples-assets.satyajitsahu.in`. The public **name** is still open.

---

## 14. Immediate next steps (Phase 0)

- [ ] Confirm the decisions in §13 (Phase 0 was built on the recommended defaults)
- [x] Scaffold the monorepo (`apps/web`, `packages/viewer`, `packages/sky`, `packages/schema`, `pipeline`)
- [x] Write the temple JSON Schema and 3 sample records (Konark, Brihadisvara, Kandariya Mahadeva). The records are drafts: their facts still need checking against sources.
- [x] Build the lighting spike: viewer, Astronomy Engine sun and moon, EV exposure, date and time slider, Eye and Camera night modes
- [x] CI: record validation, type checks, unit tests, build and performance budgets
- [ ] Source one open-licensed temple model for testing (until then, a procedurally generated stand-in, clearly labelled as not a real building)
- [ ] Create the R2 bucket on `temples-assets.satyajitsahu.in` (see [`hosting.md`](hosting.md))
- [ ] Connect the Pages project and `temples.satyajitsahu.in` (the site is ready; see [`hosting.md`](hosting.md) §2)
- [ ] Choose and acquire the 3 reference phones
- [ ] Phase 0 exit: open the lab on a mid-range Android phone and confirm ≥ 30 fps
- [x] Draft the Wikidata query for the candidate catalogue (see [`data/candidates`](../data/candidates/README.md))
