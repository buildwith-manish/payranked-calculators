# PayRanked Calculators

A reusable family of **static, backend-free calculators** for the PayRanked video series — hosted under **one domain** with **topic-named folders**. One shared template renders every calculator from a per-video `config.json`, so future videos ship as data only.

## Structure

- `index.html` + `calculators.json` — hub page listing one card per calculator by its topic slug.
- `shared/` — reusable tokens, self-hosted Inter / Inter Display fonts (OFL, ported from `ios-motion-kit`), calculation engine, lit slab-column visual with tabular digit roller, share-text helper, and page layout renderer. **Zero video-specific numbers live here.**
- `calculators/<topic-slug>/` — one folder per topic (e.g. `income-needed`, `daycare-cost`, `rent-vs-buy` — never an internal video number like `video4`), containing `config.json` and a thin `index.html`.
- `docs/` — `formula.md` (verified v1 math), `design-notes.md` (schema & decisions), `adding-a-new-calculator.md` (how to add a future video), `progress.md` (status & QA log), and `stills/` (responsive QA screenshots).
- `_redirects` & `_headers` — Cloudflare Pages routing (maps `/<topic-slug>` to `/calculators/<topic-slug>/index.html`) and cache/security headers.
- `scripts/check.mjs` — lightweight static-site CI check (schema, links, formula, share text, contrast, zero hard-coding).

## Hosting & Domain

Designed for **Cloudflare Pages** (free tier allows commercial use; see `docs/progress.md` for deployment status and custom-domain setup steps).

## Local development & checks

Serve the repo root with any static server (needed so ES modules and `fetch()` load `config.json`):

```bash
python3 -m http.server 8080
# Hub:        http://localhost:8080/
# Calculator: http://localhost:8080/calculators/income-needed/
```

Run the static-site verification suite (no browser required):

```bash
npm test
```

## Repo rules

- Work on `main` only; no force-push.
- Prefix commits with `calc:`.
- No backend, no database, no server-side storage, no external cost-of-living APIs.
- Name every calculator folder by its **topic**, never by an internal video number.
