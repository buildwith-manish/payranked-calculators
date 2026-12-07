# Design Notes & `config.json` Schema

Architecture, visual design decisions, and the finalized per-calculator schema for **PayRanked Calculators**.

---

## 1. Folder & URL Naming Rule (Topic Slugs Only)

Every calculator lives under `/calculators/<topic-slug>/` and is rewritten from `/<topic-slug>` via `_redirects`:

- **DO** name folders by the **viewer-facing topic** in lowercase kebab-case:
  - `income-needed`
  - `daycare-cost`
  - `rent-vs-buy`
  - `salary-purchasing-power`
- **DO NOT** name folders by internal video production IDs (`payranked-video4`, `video4`, `ep04`, `v4`).

**Why:** Links stay memorable in YouTube pinned comments and spoken CTAs (`payranked.is-a.dev/income-needed`), stay valid even if videos are reordered or refreshed with newer data, and remain clear when shared outside YouTube. CI (`scripts/check.mjs`) rejects slugs matching `/video\d|ep\d|payranked-/i`.

---

## 2. Why a `calculators.json` Manifest (Not Build-Time Folder Scanning)

The root hub (`index.html` + `shared/hub.js`) reads `/calculators.json` instead of scanning `/calculators/*` at build time:

1. **Zero build step:** The repository deploys straight as static files to Cloudflare Pages (`Build output directory: /`, no bundler required).
2. **Explicit curation:** Card order, concise eyebrow/summary copy, and draft hiding are controlled intentionally in one small file.
3. **Lightweight CI validation:** `scripts/check.mjs` verifies that every manifest entry resolves to a real `/calculators/<slug>/config.json` and `index.html`, and warns if an orphaned calculator folder is missing from the manifest.

---

## 3. Visual System — Dark Theme Only

This site ships a **single dark theme (`midnight`)**, ported directly from `ios-motion-kit` (`kit/src/kit/tokens/themes.ts`) and `payranked-video4` (`src/lookdev/palette.ts`, `src/redesign/tokens.ts`, `src/redesign/rows.tsx`).

**Why dark theme only:** Viewers arrive straight from dark-navy PayRanked videos via the pinned comment or description. Staying in the exact `midnight` world preserves immediate brand recognition, keeps the lit top-left slab gradients and mint green `#3DF0A8` hero numeral crisp, and prevents maintaining a second lower-contrast colour system that was never art-directed for the series.

### Palette tokens (`shared/tokens.css` & `shared/tokens.js`)

| Role | Token | Hex | Origin |
|---|---|---|---|
| Backdrop deep | `--bg-deep` | `#050E1D` | `midnight.colors.background.deep` |
| Backdrop base | `--bg-base` | `#0A1D38` | `midnight.colors.background.base` |
| Backdrop lift (key light) | `--bg-lift` | `#143A66` | `midnight.colors.background.lift` |
| Primary ink | `--ink` | `#FFFFFF` | `midnight.colors.text.primary` |
| Secondary ink | `--ink-2` | `#E5EAEF` | `midnight.colors.text.secondary` |
| Tertiary ink | `--ink-3` | `#CFD6DE` | `midnight.colors.text.tertiary` |
| Ink on accent / bright bands | `--on-accent` | `#04130D` | `midnight.colors.onAccent` |
| Ink on coloured bands | `--on-band` | `#050E1D` | `midnight.colors.background.deep` |
| Band: Rent | `--band-rent` | `#0A84FF` | `SYSTEM_DARK.blue` |
| Band: Daycare | `--band-daycare` | `#FF6639` | `mixHex('#FF9F0A', '#FF375F', 0.55)` |
| Band: Tax | `--band-tax` | `#7675BD` | `mixHex('#5E5CE6', '#8E8E93', 0.5)` |
| Band: Left (page accent) | `--band-left` | `#3DF0A8` | `midnight.colors.accent` |
| Label: Rent text | `--text-rent` | `#6CB5FF` | `mixHex(rent, #FFFFFF, 0.4)` |
| Label: Daycare text | `--text-daycare` | `#FFA388` | `mixHex(daycare, #FFFFFF, 0.4)` |
| Label: Tax text | `--text-tax` | `#ADACD7` | `mixHex(tax, #FFFFFF, 0.4)` |
| Label: Left text | `--text-left` | `#40F0AA` | `midnight.colors.accentText` |
| Semantic negative | `--negative` | `#FFC7C7` | `midnight.colors.semantic.negative` |
| Semantic warning | `--warning` | `#FFCD73` | `midnight.colors.semantic.warning` |

**One accent rule:** Mint green (`#3DF0A8` / `#40F0AA`) is the single interactive & hero accent on the page (primary Copy button, focus halo, active toggle/result focal numeral). Blue, coral, and violet-grey appear *exclusively* as fixed semantic band indicators inside the breakdown slab and its matching inline chips.

### Lighting & Material
- **Single key light:** `angleDeg = 315°` (top-left), `elevationDeg = 55°` from `kit/src/kit/tokens/look.ts`.
  - Radial backdrop glow centered at `(11.1%, 11.1%)`.
  - Surface gradient angle `lit = (315 + 180) % 360 = 135deg`.
  - Lit slab edges use specular top highlight `inset 0 1px 0 rgba(255,255,255,0.34)`, bottom inner shade, tight contact shadow, and soft cast shadow — **light instead of heavy outlines**.
- **Anti-banding dither:** Subtle deterministic 64×64 SVG grain overlay ported from `kit/src/kit/finish/Finish.tsx` (`opacity: 0.035`, `pointer-events: none`) breaks up 8-bit banding on the deep navy radial gradient.

### Typography & Optical Tracking
- **Self-hosted OFL fonts** in `/shared/fonts/` (`Inter` for body/labels below 20 px; `Inter Display` from 20 px up, matching `kit/src/kit/type/iosType.ts`). Zero external CDN requests.
- **Weights:** 400 (body), 500 (small captions/badges), 600 (headlines/labels), 700 (hero figures & display emphasis).
- **Tabular figures everywhere:** `font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1, "case" 1;` on every number so rolling digits never jitter horizontally.
- **Optical tracking:** Ported from `TRACKING_TABLE` (`kit/src/kit/tokens/typeScale.ts`): tightens monotonically from `+0.012em` on small captions down to `-0.042em` on the hero numeral.

---

## 4. Motion Architecture

Ported from `kit/src/kit/motion/ios.ts` and `kit/src/kit/text/NumberText.tsx` (`no linear easing`, `no instant swaps`):

- **Springs only:** `iosSpring(t, response, { bounce })` solves the real analytical critically-damped (`bounce = 0`) and underdamped (`0 < bounce <= 0.4`) harmonic oscillator equations inside `requestAnimationFrame`.
  - Slab band heights spring with `smooth` (`response: 0.55s, bounce: 0`) on initial load (staggered `0.07s` per band) and re-spring smoothly on every input change.
  - Hero numeral settles with `settle` (`response: 0.55s, bounce: 0.12`) plus a subtle diagonal specular light sweep across the glyphs.
- **Tabular digit roller:** Every hero figure and major stat animates using a vertical odometer column roller driven by `iosEase = cubicBezier(0.32, 0.72, 0, 1)` where higher decimal places carry mechanically during the final tenth of the place below (`columnPosition` from `NumberText.tsx`).
- **Reduced motion:** When `@media (prefers-reduced-motion: reduce)` is active, animations resolve immediately to their final values with zero spring overshoot or rolling blur.

---

## 5. Responsive Design Strategy

Designed with fluid CSS Grid, Flexbox, and relative units (`rem`, `%`, `clamp()`), **never** fixed desktop widths or separate mobile templates:

- **Breakpoints & behaviour:**
  - `1440px` (desktop): Spacious centered container (`max-width: 72rem`), two-column calculator grid (`minmax(0, 25rem)` inputs + `minmax(0, 1fr)` result well & share panel). Inside the result well, the vertical lit slab column stands alongside direct-labelled breakdown rows.
  - `1024px` (tablet landscape): Two-column fluid layout adapts proportionally with comfortable padding (`clamp(1rem, 3vw, 2.5rem)`).
  - `768px` (tablet portrait): Clean single-column vertical flow with balanced two-column input sub-grid where helpful; slab column sits beside breakdown rows with full breathing room.
  - `375px` (phone): Single column; the slab visualization **reflows** into a crisp full-width horizontal stacked bar on top with vertical stacked breakdown cards underneath — keeping every band label, dollar figure, and percentage readable at full size with zero overlap, zero clipping, and zero horizontal overflow (`scrollWidth <= clientWidth`).
- **Touch & keyboard ergonomics:**
  - Every interactive control (buttons, stepper `−`/`+`, select, text inputs, toggle switch, copy button) meets a **minimum 44×44 px (`2.75rem`) tap target**.
  - Numeric inputs use `type="text" inputmode="decimal"` (with smart numeric parsing) so mobile browsers display a numeric keypad while **never blocking typing** (e.g., clearing a field, typing commas or decimals, or momentarily entering an out-of-range number).
  - Real `<label for="...">` elements, `aria-describedby` links to hints and inline validation messages, `aria-live="polite"` on result summaries and copy status, visible focus rings (`2px solid var(--text-left)`).

---

## 6. Three-Way City Input (No External APIs)

When a calculator sets `cities[]` and/or `allowCustomCity: true`, `shared/layout.js` renders a **Location / Preset (optional)** control supporting three workflows:

1. **Quick-fill from video's real cities (`cities[]`):** Selecting a city pre-fills all inputs that define a `quickFillSource` key. Every field **remains freely editable**; editing any field reveals an `"Edited"` chip and a `"Reset"` action to re-apply that preset.
2. **Add your own city (`allowCustomCity: true`):** A free-text input (placeholder from `customCityLabel`). Strictly **cosmetic label only — never looked up against any API or database**. Personalizes the on-screen heading (`"Your Nashville numbers"`) and share text (`"In Nashville, ..."`). Math always comes strictly from the numbers in the fields.
3. **Fully custom (no city name):** Clearing the city field or tapping `"No city (raw numbers)"` leaves only the user's raw numbers. On-screen heading becomes `"Your custom numbers"`, and share text falls back to `customCityFallback` (default `"my numbers"` → `"With my numbers, ..."`).

Future calculators with *neither* `cities[]` nor `allowCustomCity: true` omit the location block automatically with zero edits to `/shared/`.

---

## 7. Custom Domain & Routing (`_redirects` vs `CNAME`)

Cloudflare Pages binds custom domains in the dashboard (DNS `CNAME` record pointing to `<project>.pages.dev`) and ignores GitHub Pages' `CNAME` file. Instead, we include a root `_redirects` file with proxy rewrites (`200`):

```
/income-needed   /calculators/income-needed/index.html   200
/income-needed/  /calculators/income-needed/index.html   200
```

This lets both `/income-needed` (short shareable URL) and `/calculators/income-needed/` work cleanly under one domain without duplicate HTML files.

---

## 8. Finalized `config.json` Schema

Every file at `/calculators/<topic-slug>/config.json` conforms to this schema (validated in `scripts/check.mjs`):

| Field | Type | Required | Description |
|---|---|---|---|
| `slug` | `string` | Yes | Topic-named URL slug matching the folder name (`^[a-z0-9]+(?:-[a-z0-9]+)*$`). Never a video number. |
| `title` | `string` | Yes | Short page title for `<title>` and H1. |
| `eyebrow` | `string` | No | Compact uppercase eyebrow above the hook line (e.g. `"Childcare & Housing"`). |
| `videoTitle` | `string` | Yes | Exact companion video title. |
| `videoUrl` | `string` | Yes | Full `https://` YouTube URL once published, or `""` before upload (link hidden when empty). |
| `hookLine` | `string` | Yes | One- to two-sentence hook echoing the video's framing. |
| `basis` | `"gross" \| "after-tax"` | Yes | Pay basis of the headline metric (`"gross"` for `income-needed`: 50% of gross pay). |
| `formulaVersion` | `string` | Yes | Version tag matching `docs/formula.md` (e.g. `"v1"`). |
| `asOfDate` | `string` | Yes | ISO date `YYYY-MM-DD` reflecting the data vintage / verification date. |
| `shareUrl` | `string` | Yes | Short display URL injected into `{shareUrl}` in the share template (updated once custom domain is live in Step 7). |
| `allowCustomCity` | `boolean` | No | Default `true`. Shows the cosmetic free-text city input when `true`. |
| `customCityLabel` | `string` | No | Placeholder / prompt text for the custom city input (e.g. `"Or enter your own city"`). |
| `customCityFallback` | `string` | No | Generic phrase used in share text when no city is selected or typed (default `"my numbers"`). |
| `quickFillLabel` | `string` | No | Label for the optional quick-fill dropdown when `cities[]` is present. |
| `defaultCityId` | `string` | No | Optional `id` from `cities[]` to pre-select on initial load. |
| `inputs` | `InputDef[]` | Yes | Generic array of free-form inputs rendered by `layout.js`. |
| `cities` | `CityDef[]` | No | Optional quick-fill preset objects (`{ id, name, ...values, note? }`). Never locks editing. |
| `formula` | `FormulaDef` | Yes | `{ model: "progressive-tax-budget" \| "simple-budget", params: { ... } }` — every constant lives here, never in `shared/engine.js`. |
| `outputFields` | `OutputFieldDef[]` | Yes | Ordered slab bands: `{ id, label, "colour-role": "rent" \| "daycare" \| "tax" \| "left", prefix?, suffix?, hideWhenZero?, negativeLabel? }`. |
| `primaryResult` | `object` | Yes | Focal hero display config: `{ id, label, negativeLabel, "colour-role", prefix?, suffix?, subline? }`. |
| `headlineMetric` | `object` | No | Secondary headline stat card (e.g. `incomeNeeded` at 50% gross): `{ id, label, sublabel, basisBadge, suffix? }`. |
| `comparisonCityId` | `string` | No | Optional `id` from `cities[]` to compare the user's live result against (only evaluated if `cities[]` exists). |
| `resultShareTemplate` | `string` | Yes | Plain-text template with `{placeholders}` (under ~280 chars). |
| `resultShareTemplateGross` | `string` | No | Optional alternate plain-text template used when a before-tax / gross basis toggle is selected. |
| `assumptionsNote` | `string` | No | Concise honest scope note displayed under the result. |
| `disclaimer` | `string` | No | Short footer disclaimer (e.g. `"Estimates only — general information, not tax advice."`). |
| `sources` | `SourceDef[]` | Yes | Array of `{ name: string, url: string, note?: string }`. |

### `InputDef` object

```json
{
  "id": "rent",
  "label": "Monthly rent",
  "type": "number",
  "default": 2168,
  "min": 0,
  "max": 25000,
  "step": 50,
  "prefix": "$",
  "suffix": "/mo",
  "hint": "Your monthly rent or housing payment.",
  "quickFillSource": "rent"
}
```

Supported `type` values:
- `"number"` — free-form numeric text input with `inputmode="decimal"`, optional `prefix`/`suffix`, live comma formatting on blur, inline min/max warning without blocking typing.
- `"stepper"` — accessible `−` / editable value / `+` integer control (minimum 44×44 px buttons), `min`/`max`/`step`.
- `"toggle"` — segmented two-state switch (`onLabel`, `offLabel`, boolean `default`).

### Share template placeholders (`shared/share.js`)

- `{city}` — selected quick-fill city name, trimmed custom typed city name, or `customCityFallback` (`"my numbers"`).
- `{locationClause}` — `"In <city>"` when a city name is present; `"With <customCityFallback>"` when blank.
- `{outcomePhrase}` — `"we'd have $316 left"` when `moneyLeft >= 0`; `"we'd be $129 short"` when `moneyLeft < 0`.
- `{left}` — formatted primary money-left dollar amount (`"$316"` or `"-$129"`).
- `{leftAbs}` — absolute formatted dollar amount (`"$316"` or `"$129"`).
- `{tax}` — formatted monthly tax amount (`"$794"`, or `"$0 (net refund $X)"` if negative).
- `{shareUrl}` — `config.shareUrl`.
- Any input ID (e.g. `{rent}`, `{daycare}`, `{income}`, `{kids}`) formatted cleanly as currency when `prefix === "$"`.
- Any computed output ID (e.g. `{incomeNeeded}`, `{takeHomeMonthly}`, `{grossMonthly}`, `{fedTaxAnnual}`, `{ficaAnnual}`) formatted cleanly as currency.

### `calculators.json` manifest entry schema

```json
{
  "siteName": "PayRanked Calculators",
  "siteTagline": "Free, no-login calculators built straight from the numbers in each PayRanked video.",
  "siteDomain": "payranked.is-a.dev",
  "calculators": [
    {
      "slug": "income-needed",
      "title": "Income Needed & Money Left",
      "eyebrow": "Childcare & Housing",
      "summary": "Enter any city or your own numbers to see what's left each month after rent, daycare, and federal taxes — plus the gross income needed to keep them at half your pay.",
      "path": "/calculators/income-needed/",
      "shortPath": "/income-needed",
      "basis": "gross",
      "formulaVersion": "v1",
      "asOfDate": "2026-12-05",
      "accentRole": "left",
      "highlightStat": "$159,400",
      "highlightLabel": "DC gross income for 50% line"
    }
  ]
}
```
