# Hosting setup

The site is served as a subdomain of the portfolio: **https://temples.satyajitsahu.in**.

DNS for `satyajitsahu.in` is already on Cloudflare, so everything lives in the same Cloudflare account. The portfolio site, its hosting and its existing DNS records do not change, and no nameserver change is needed.

## Addresses

| Address | What it serves | Served by |
|---|---|---|
| `temples.satyajitsahu.in` | Website: catalogue, temple pages, viewer code, mesh and texture decoders | Cloudflare Pages |
| `temples-assets.satyajitsahu.in` | 3D models, textures, 3D Tiles, posters, share cards, downloads | R2 bucket through a custom domain |
| `<branch>.<project>.pages.dev` | A preview of every branch and pull request | Cloudflare Pages (automatic) |

**Why a separate assets domain:** Pages limits each file to 25 MiB and each deployment to a fixed number of files, and a catalogue of thousands of temples would hit both. Keeping assets in R2 also means a site deploy never re-uploads models, and assets can be cached forever and embedded by other sites.

**Why `temples-assets.` and not `assets.temples.`:** Cloudflare's free Universal SSL certificate covers `satyajitsahu.in` and one level of subdomain (`*.satyajitsahu.in`). A deeper name such as `assets.temples.satyajitsahu.in` can need a paid certificate.

---

## 1. R2 bucket for 3D assets (can be done now)

1. **R2 → Create bucket.** Name: `temples-of-india-assets`. Location hint: Asia-Pacific.
2. **Bucket → Settings → Custom Domains → Connect domain:** `temples-assets.satyajitsahu.in`. Cloudflare creates the DNS record and certificate itself.
3. **Leave the `r2.dev` public URL disabled.** It is rate-limited and meant only for development.
4. **Bucket → Settings → CORS policy:**

   ```json
   [
     {
       "AllowedOrigins": ["*"],
       "AllowedMethods": ["GET", "HEAD"],
       "AllowedHeaders": ["*"],
       "MaxAgeSeconds": 86400
     }
   ]
   ```

   Read access is open to every origin on purpose. The assets are openly licensed, the viewer is meant to be embeddable by museums and schools, and R2 has no egress fees, so other sites linking to the files costs no bandwidth. Writes never go through CORS: they use signed upload URLs or the CI pipeline's API token.

5. **Caching → Cache Rules → Create rule**:
   - When: *Hostname equals* `temples-assets.satyajitsahu.in`
   - Then: *Eligible for cache*; Edge TTL: *use cache-control header if present*; Browser TTL: *respect origin*.

   Without this rule Cloudflare caches only common file types by default, so `.glb`, `.ktx2` and `.bin` files would go back to R2 on every request.
6. Optional: **Caching → Tiered Cache → Smart Tiered Cache** (free), which further reduces reads from R2.

### Upload conventions (enforced by the pipeline)

- Paths are content-hashed (`<temple-id>/<hash>/…`), so a file never changes after upload; a new version gets a new path.
- Every object is uploaded with `Cache-Control: public, max-age=31536000, immutable`.
- Correct content types:

  | Extension | Content-Type |
  |---|---|
  | `.glb` | `model/gltf-binary` |
  | `.gltf` | `model/gltf+json` |
  | `.ktx2` | `image/ktx2` |
  | `.bin` | `application/octet-stream` |
  | `.json` (manifests, `tileset.json`) | `application/json` |
  | `.usdz` | `model/vnd.usdz+zip` |
  | `.avif` / `.webp` / `.jpg` | `image/avif` / `image/webp` / `image/jpeg` |
  | `.mp4` | `video/mp4` |

## 2. Pages project for the website (once the site scaffold exists, Phase 0)

1. **Workers & Pages → Create → Pages → Connect to Git.** Choose the `TemplesOfIndia` repository.
2. **Build settings:**
   - Framework preset: None. The root `build` script does more than Astro's preset would.
   - Root directory: *(leave empty, the repository root)*
   - Build command: `pnpm build`. This generates the assets, builds the site and fails the deploy if a performance budget is exceeded.
   - Build output directory: `apps/web/dist`
   - Production branch: `main`
   - Environment variables: `NODE_VERSION` = `22.23.5` and `PNPM_VERSION` = `10.28.0`, matching `.node-version` and `packageManager` in `package.json`.

   Until the R2 bucket is in use, the stand-in test model is served from Pages itself (`/assets/`, under 1 MB).
3. **Project → Custom domains → Set up a custom domain:** `temples.satyajitsahu.in`. Because the zone is in the same account, Cloudflare adds the CNAME record and certificate itself.
4. Every branch and pull request then gets its own preview URL automatically.
5. Security headers go in a `_headers` file in the site. The Content-Security-Policy must allow `https://temples-assets.satyajitsahu.in` for `connect-src` and `img-src`, plus `worker-src 'self' blob:` for the decoders.

## 3. Link from the portfolio

Add a link or project card on `satyajitsahu.in` that points to `https://temples.satyajitsahu.in`. The portfolio's own code is not in this repository.

---

## Moving to a dedicated domain later

If the project outgrows the portfolio (partners, a community name), take these steps:

1. Add the new domain to the same Pages project, and as a second custom domain on the R2 bucket.
2. Add a **Bulk Redirect** (301) from `temples.satyajitsahu.in` to the new domain, keeping the path and query string, so every shared link still opens the same temple and view.
3. Keep `temples-assets.satyajitsahu.in` connected alongside the new assets domain, so embeds on other sites keep working.

## Costs

- Pages, custom domains and Universal SSL: free.
- R2: the first 10 GB of storage each month is free, then about $0.015 per GB per month. Reads are inexpensive and mostly served from cache, and there are **no egress fees**.
