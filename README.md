# PayRanked Calculators

A small family of **static, backend-free calculators** for the PayRanked video series. One shared template, driven by per-video `config.json` files — add a new video as data only.

- `index.html` — hub page; one card per calculator in `/calculators/`.
- `/shared/` — the reusable engine, slab component, layout renderer and design tokens (ported from the `ios-motion-kit` / Video 4 redesign look). **No video-4 numbers live here.**
- `/calculators/<slug>/` — one folder per video, each with a `config.json` (its variables, cities, formula version, sources) and a thin `index.html`.
- `/docs/` — `formula.md` (the exact verified formula, v1), `design-notes.md`, `progress.md`, `adding-a-new-calculator.md`.

## Live
Hosted on GitHub Pages from the repo root — see `docs/progress.md` for the current URL.

## Develop
It's a static site: open `index.html` (or `calculators/payranked-video4/index.html`) directly, or serve the folder (`python3 -m http.server`). No build step.

## Repo rules
- `main` only, no force-push.
- Commits are prefixed `calc:`.
- No backend, no database, no browser-storage dependency.
