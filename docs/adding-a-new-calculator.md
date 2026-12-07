# Adding a New Calculator

Every PayRanked video calculator shares the exact same code under `/shared/`. For a typical new video, **zero changes to `/shared/` are needed** — you ship a new calculator as **data only** in 4 small steps.

---

## Step 1: Choose a topic-named slug (never a video number)

Pick a short, permanent, lowercase kebab-case slug describing **what the calculator does**, never an internal video ID:

| Good (topic-named) | Bad (rejected by CI) |
|---|---|
| `income-needed` | `payranked-video4` |
| `daycare-cost` | `video4` |
| `rent-vs-buy` | `ep05` |
| `salary-purchasing-power` | `video-6-calc` |

Confirm the formula and every constant from the video's source data repository first. Never invent a cost, tax rule, or rounding step. Add or update the versioned math note in `docs/` (`formula-<slug>.md` or a new section in `docs/formula.md`).

---

## Step 2: Create `/calculators/<topic-slug>/config.json`

Create a folder `/calculators/<topic-slug>/` and add `config.json` following the schema documented in `docs/design-notes.md`.

### Minimal example (using `simple-budget` without a city preset list)

```json
{
  "slug": "rent-vs-buy",
  "title": "Rent vs. Buy Monthly Gap",
  "eyebrow": "Housing",
  "videoTitle": "Renting vs Buying in 10 US Cities",
  "videoUrl": "",
  "commentUrl": "",
  "hookLine": "Enter your income and housing costs to see what's left each month.",
  "basis": "gross",
  "formulaVersion": "v1",
  "asOfDate": "2027-01-15",
  "shareUrl": "payranked.is-a.dev/rent-vs-buy",
  "allowCustomCity": true,
  "customCityLabel": "Or enter your own city",
  "customCityFallback": "my numbers",
  "inputs": [
    {
      "id": "income",
      "label": "Annual gross household income",
      "type": "number",
      "default": 85000,
      "min": 0,
      "max": 500000,
      "step": 1000,
      "prefix": "$",
      "suffix": "/yr"
    },
    {
      "id": "rent",
      "label": "Monthly housing cost",
      "type": "number",
      "default": 2100,
      "min": 0,
      "max": 25000,
      "step": 50,
      "prefix": "$",
      "suffix": "/mo"
    }
  ],
  "formula": {
    "model": "simple-budget",
    "params": {
      "monthsPerYear": 12,
      "incomeIsAnnual": true,
      "incomeInputId": "income",
      "costInputIds": ["rent"],
      "flatTaxRate": 0,
      "targetCostShare": 0.3,
      "incomeNeededRoundTo": 100
    }
  },
  "outputFields": [
    { "id": "rent", "label": "Housing", "colour-role": "rent" },
    { "id": "left", "label": "Left", "colour-role": "left", "negativeLabel": "Shortfall" }
  ],
  "primaryResult": {
    "id": "moneyLeft",
    "label": "left a month",
    "negativeLabel": "short a month",
    "colour-role": "left",
    "prefix": "$"
  },
  "headlineMetric": {
    "id": "incomeNeeded",
    "label": "Income needed (30% line)",
    "sublabel": "Annual pay where housing equals 30% of gross income.",
    "basisBadge": "30% of gross pay",
    "suffix": "/yr"
  },
  "resultShareTemplate": "{locationClause}, after housing ({rent}), {outcomePhrase} a month ({incomeNeeded}/yr needed for 30% gross).",
  "disclaimer": "Estimates only — general information, not financial advice.",
  "sources": [
    {
      "name": "Census ACS 1-year",
      "url": "https://www.census.gov/programs-surveys/acs"
    }
  ]
}
```

### Optional features supported out of the box (no JS changes)
- **Quick-fill presets (`cities[]`):** Add a `cities` array (`{ id, name, ...values, note? }`), set `quickFillSource` on matching inputs, and optionally set `defaultCityId` and `comparisonCityId`. Every prefilled field remains editable.
- **No quick-fill list at all:** Omit `cities[]`. The dropdown disappears automatically.
- **Custom city name (`allowCustomCity`):** Set `true` (default) to let viewers label their result and share text with any city (purely cosmetic, zero external API calls). Set `false` to hide the location block when a topic isn't city-based.
- **Scrubbable range sliders (`slider` on any `type: "number"` input):** Add `"slider": { "min": 0, "max": 6000, "step": 25 }` to pair a tactile dark-glass range slider underneath the numeric box while keeping the full typed `min`/`max` range editable.
- **Optional inputs & dimming (`optional`, `badge`, `dimWhenOff`):** Mark an input `"optional": true` so clearing it to blank silently evaluates as `default` (no validation error). Add `"badge": "Video: 0%"` for a label pill, and `"dimWhenOff": "<toggleId>"` to dim the field when a toggle (like `afterTax`) is off.
- **Interactive live city rank strip (`"showCityRanking": true`):** Plots all `config.cities[]` sorted highest to lowest money left, slots the user's live edited/custom row into exact rank order, and lets viewers tap any city bar to quick-fill it.
- **Interactive city comparison dropdown (`"allowCityCompare": true`):** Lets viewers compare their current numbers against any city in `config.cities[]` (monthly left delta, gross target delta, rent/daycare sub-diffs).
- **Expandable `"Show the math"` drawer (`"showMathBreakdown": true`):** Defaults to `true`; renders live step-by-step intermediate rows from the active formula model. Add `"videoMethodologyUrl"` to drop a `"Jump to methodology in video ↗"` link inside the drawer (alongside the topbar/footer `"Watch this video"` badge from `videoUrl`).
- **Sticky mobile result pill:** Automatically enabled on stacked viewports (`< 60rem` / `960px`) whenever the hero readout scrolls out of view.
- **Progressive tax & credits (`formula.model: "progressive-tax-budget"`):** Copy the `formula` block from `/calculators/income-needed/config.json` and supply the video's exact standard deduction, bracket steps, credit caps, and payroll rate. Optionally map `inputMap.stateTaxPct` for a default-`0%` user-entered state/local effective tax estimate.
- **Before-tax alternate share line:** Add `resultShareTemplateGross` if your config includes a tax toggle.
- **Keep share text comment-friendly (no URL inside):** Plain text only (no HTML, no markdown), targeting **<= 280 characters**. Omit `{shareUrl}` from `resultShareTemplate` so YouTube doesn't spam-filter viewer comments containing links.
- **Direct YouTube comment-section CTA (`commentUrl`):** Once you publish the video, pin a comment, click its timestamp on desktop to grab its permalink (`https://www.youtube.com/watch?v=VIDEO_ID&lc=COMMENT_ID`), and paste it into `commentUrl`. The share card automatically upgrades to show a primary **`Copy & open comments ↗`** button (copies text + opens the exact comment thread natively without popup-blocker issues) alongside a secondary **`Copy only`** button. (Falls back to `videoUrl#comments` if `videoUrl` is set without `commentUrl`.)

> **Only touch `/shared/engine.js`** if a future video requires a brand-new mathematical model that neither `progressive-tax-budget` nor `simple-budget` can express. When adding a model, keep it 100% parameterised via `config.formula.params` — never hard-code video constants in `/shared/`.

---

## Step 3: Create the thin `/calculators/<topic-slug>/index.html`

Copy `/calculators/income-needed/index.html` and change only the `<title>`, `<meta name="description">`, and `configUrl`:

```html
<script type="module">
  import { mountCalculator } from '/shared/layout.js';
  mountCalculator({
    configUrl: '/calculators/<topic-slug>/config.json',
    rootSelector: '#app',
  });
</script>
```

Keep root-absolute paths (`/shared/...`, `/calculators/<topic-slug>/config.json`) so the page loads identically at both `/<topic-slug>` (short share URL) and `/calculators/<topic-slug>/`.

---

## Step 4: Register in `calculators.json` and `_redirects`

1. Add a card entry to **`/calculators.json`** (`slug`, `title`, `eyebrow`, `summary`, `path`, `shortPath`, `basis`, `formulaVersion`, `asOfDate`, optional `highlightStat`, `highlightLabel`, `previewShares`).
2. Add two proxy-rewrite lines to **`/_redirects`** so the short topic URL works on Cloudflare Pages:
   ```
   /<topic-slug>   /calculators/<topic-slug>/index.html   200
   /<topic-slug>/  /calculators/<topic-slug>/index.html   200
   ```
   *(Use the actual confirmed domain in `config.shareUrl`.)*

---

## Step 5: Verify & commit

```bash
npm test
```

`node scripts/check.mjs` automatically validates your new slug, config schema, `sources[]` URLs, local asset links, contrast ratios, and confirms `/shared/` has zero hard-coded video data.

Add at least 2 preset checks (if `cities[]` exists) plus 1 custom manual input hand-check to `scripts/check.mjs`, commit on `main` with the `calc:` prefix, and push — Cloudflare Pages will deploy automatically.
