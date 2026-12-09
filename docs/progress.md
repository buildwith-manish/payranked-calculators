# Progress & QA Log — PayRanked Calculators

**Last updated:** 2026-12-07
**Branch:** `main` (no force-push)
**Domain status:** **Awaiting Step 7** — Cloudflare Pages connection & custom domain confirmation from owner.

---

## Step Status

| Step | Summary | Status |
|---|---|---|
| Step 0 | Verified source formula & data from `payranked-video4` + `kit`; updated `docs/formula.md` (v1, as-of `2026-12-05`, fixed daycare hex `#FF6659` → `#FF6639`, documented `taxMonthly` & full 10-city table) | Done |
| Step 1 | One-domain topic-folder structure (`/` hub, `/shared/`, `/calculators/income-needed/`, `_redirects`, `_headers`, self-hosted OFL Inter / Inter Display `.woff2` fonts) | Done |
| Step 2 | Free-form editable inputs + **3-way city input** (optional video quick-fill, cosmetic `"Add your own city"` label with zero API lookup, raw numbers with no city name) + non-blocking inline range validation | Done |
| Step 3 | Shareable plain-text result panel (`shared/share.js`, `resultShareTemplate` + `resultShareTemplateGross`, `navigator.clipboard.writeText` + `execCommand` fallback, ~2 s `"Copied!"` state) | Done |
| Step 4 | Finalized `config.json` schema (including `allowCustomCity`, `customCityLabel`, `customCityFallback`, `"colour-role"`) documented in `docs/design-notes.md` before building | Done |
| Step 5 | Shared midnight dark-theme template (`tokens.css`, `tokens.js`, `slab.js` with real `iosSpring` & tabular odometer `DigitRoller`, `layout.js`, `hub.js`) | Done |
| Step 6 | Hub page (`index.html` + `calculators.json`) + `/calculators/income-needed/` (`config.json` + thin `index.html`) | Done |
| Step 7 | Cloudflare Pages deploy & custom domain wiring | **Pending owner action** (no Cloudflare API token in environment — see instructions below) |
| Step 8 | QA checks (CI check, contrast, formula checks, click & touch clipboard checks, custom-city check, responsive stills at 375/768/1024/1440 px) | Done |
| Step 9 | `docs/adding-a-new-calculator.md` written | Done |
| Upgrades (1, 3, 4) | Sticky mobile result bar (`< 60rem`), scrubbable range sliders, interactive 10-city live rank strip, `"Compare with"` city delta card, expandable `"Show the math"` drawer, optional user-entered `0%`-default state/local tax `%`, `"Watch this video"` / methodology timestamp wiring, non-breaking visual share URL | Done |

---

## Step 6 / 8 — Formula Verification Results

All **10 video cities** match `payranked-video4/data/final_table.json` and `data/income_needed.json` with **$0 deviation** (`node scripts/check.mjs`: **233 passed, 0 failed**). Key 3 verification cases:

### 1. Washington (known video city — preset `washington`, after-tax, 2 kids)
- **Inputs:** income `$93,019/yr`, rent `$2,168/mo`, daycare `$4,474/mo`, kids `2`
- **Federal tax:** computed `$2,402/yr` vs expected `$2,402/yr` — **exact match**
- **Payroll (FICA):** computed `$7,116/yr` vs expected `$7,116/yr` — **exact match**
- **Take-home pay:** computed `$6,958/mo` vs expected `$6,958/mo` — **exact match**
- **Tax band (`grossMonthly − takeHomeMonthly`):** `$7,752 − $6,958 = $794/mo` (matches video hook frame & script `p2-11`)
- **Money left (after tax):** computed **`$316/mo`** vs expected **`$316/mo`** — **exact match**
- **Money left (before tax toggle):** computed **`$1,110/mo`** vs expected **`$1,110/mo`** — **exact match**
- **Income needed (50% gross):** `round((2168 + 4474) × 24, −2) = round(159,408, −2)` → computed **`$159,400/yr`** vs expected **`$159,400/yr`** — **exact match**

### 2. Houston (known video city — preset `houston`, negative federal tax refund case, 2 kids)
- **Inputs:** income `$57,365/yr`, rent `$1,550/mo`, daycare `$1,784/mo`, kids `2`
- **Federal tax:** computed **`−$1,876/yr`** (CTC refund) vs expected **`−$1,876/yr`** — **exact match** (refund note displayed)
- **Payroll (FICA):** computed `$4,388/yr` vs expected `$4,388/yr` — **exact match**
- **Take-home pay:** computed `$4,571/mo` vs expected `$4,571/mo` — **exact match**
- **Tax band:** `$4,780 − $4,571 = $209/mo`
- **Money left (after tax):** computed **`$1,237/mo`** vs expected **`$1,237/mo`** — **exact match**
- **Money left (before tax toggle):** computed **`$1,446/mo`** vs expected **`$1,446/mo`** — **exact match**
- **Income needed (50% gross):** `round((1550 + 1784) × 24, −2) = round(80,016, −2)` → computed **`$80,000/yr`** vs expected **`$80,000/yr`** — **exact match**

### 3. Custom manual non-listed input set — "Nashville" (custom city label, no lookup)
- **Inputs typed freely:** custom city `"Nashville"`, income `$95,000/yr`, rent `$1,850/mo`, daycare `$2,200/mo`, kids `2`, after-tax
- **Hand calculation:**
  - `taxable = 95,000 − 32,200 = 62,800`
  - `fedBefore = 0.10 × 62,800 + 0.02 × (62,800 − 24,800) = 6,280 + 760 = 7,040.00`
  - `nonRefundable = min(7,040, 4,400) = 4,400`; `refundable = 0` → `fedTax = $2,640/yr`
  - `fica = round(95,000 × 0.0765) = round(7,267.5) = $7,268/yr`
  - `grossMonthly = round(95,000 / 12) = $7,917/mo`
  - `takeHomeMonthly = round((95,000 − 2,640 − 7,268) / 12) = round(85,092 / 12) = $7,091/mo`
  - `taxMonthly = 7,917 − 7,091 = $826/mo`
  - `moneyLeft = 7,091 − 1,850 − 2,200 = $3,041/mo`
  - `incomeNeeded = round((1,850 + 2,200) × 24, −2) = round(97,200, −2) = $97,200/yr`
- **Computed vs expected:** `$3,041/mo` left vs `$3,041/mo`, `$97,200/yr` needed vs `$97,200/yr` — **exact match**.
- **On-screen heading:** `"Your Nashville numbers"` ✓
- **Share text (132 chars, link-free so YouTube won't spam-filter replies):**
  `In Nashville, after rent ($1,850), daycare ($2,200) and tax ($826), we'd have $3,041 left a month ($97,200/yr needed for 50% gross).` ✓
- **Bonus checks:**
  - DC all-renter honesty check (`$86,366` → **`−$129/mo`** short, `fedTax $1,604`, `fica $6,607`, green sliver collapsed) — **exact match**.
  - `"No city"` fallback mode → heading `"Your custom numbers"`, share text starts with `"With my numbers, ..."` (168 chars) — **exact match**.
  - `kids = 0` leaves daycare unchanged (`$4,474`) and removes `$4,400` CTC (`fedTax $6,802`) — **exact match**.
  - Out-of-range typing (`600000` in income) does **not** block typing and displays plain inline warning clamping preview to `$435,000`.
  - **Optional user-entered state/local tax (`stateTaxPct`, default `0%`):**
    - At default `0%`, all 10 cities remain exact `$0` matches against the video data.
    - At `5%` on Nashville (`$95,000 / $1,850 / $2,200 / 2 kids`): `stateTaxAnnual = $4,750/yr`, `takeHomeMonthly = $6,695/mo`, `tax = $1,222/mo`, `moneyLeft = $2,645/mo` (`$1,850 + $2,200 + $1,222 + $2,645 = $7,917` gross), `incomeNeeded` stays `$97,200/yr` (50% gross unchanged). Share text appends `incl. 5% state` (183 chars).
    - Clearing the optional box to `""` cleanly evaluates to `0%` with no validation error; switching to before-tax mode dims the field and excludes it (`$3,867/mo`).

---

## Step 8 — QA Summary

- **Static-site CI check (`node scripts/check.mjs`):** **233 passed, 0 failed** (wired to `.github/workflows/ci.yml`, runs in < 0.2 s, no Chromium needed in CI).
- **Headless Chromium console / network check:** **0 console errors, 0 page errors, 0 HTTP ≥ 400 responses, 0 external network requests** (all 6 loaded font faces served locally from `/shared/fonts/`).
- **WCAG 2.1 contrast check:**
  - All backdrop text pairs (`ink`, `ink2`, `ink3`, `rentText`, `daycareText`, `taxText`, `leftText`, `negative`, `warning`) pass **≥ 4.5:1** on `deep` (`#050E1D`), `base` (`#0A1D38`), and `lift` (`#143A66`) — lowest pair is `taxText` on `lift` at **5.29:1**.
  - All 4 slab band fills pass **≥ 3.0:1** graphic contrast on `deep` and `base` (**4.05:1** to **13.09:1**).
  - Text drawn directly **on** every band colour passes **≥ 4.5:1**: `#050E1D` on rent `#0A84FF` (**5.30:1**), daycare `#FF6639` (**6.63:1**), tax `#7675BD` (**4.65:1**), and `#04130D` on left `#3DF0A8` (**12.89:1**).
  - Copy CTA button (`#04130D` on `#3DF0A8` → `#2CD492`): **12.89:1** to **9.91:1**.
- **Copy-to-clipboard check (headless Chromium with granted permissions):**
  - Mouse click on Washington: copied exact 165-char string, showed `"Copied!"`, reset to `"Copy"` after ~2 s.
  - Mouse click on Houston: copied exact 162-char string.
  - Mouse click on custom city Nashville: copied exact 165-char string.
  - Touch tap (`locator.tap()`) at `375px` mobile emulation: showed `"Copied!"` and copied exact expected string.
- **Responsive check (no overlap, no cut-off slab labels, no horizontal scroll, all tap targets ≥ 44 px, `inputmode="decimal"` on number inputs):**
  - `375px` (phone): `scrollWidth = 375/375`, slab reflows to **horizontal stacked bar** (`flex-direction: row`) above vertical breakdown cards, sticky bottom result pill (`calc-375-sticky.jpg`) hides when hero is in view and flips arrow (`↓`/`↑`) — `docs/stills/calc-375.jpg`, `docs/stills/calc-375-sticky.jpg`, `docs/stills/hub-375.jpg`.
  - `768px` (tablet portrait): `scrollWidth = 768/768`, 2-column numeric input grid + **vertical lit slab column** (`flex-direction: column`) beside rows — `docs/stills/calc-768.jpg`.
  - `1024px` (tablet landscape): `scrollWidth = 1024/1024`, 2-column fluid calculator grid + vertical slab column — `docs/stills/calc-1024.jpg`.
  - `1440px` (desktop): `scrollWidth = 1440/1440`, spacious 2-column grid + vertical slab column — `docs/stills/calc-1440.jpg`, `docs/stills/calc-custom-city-1440.jpg`, `docs/stills/hub-1440.jpg`.

---

## What Could Not Be Verified Automatically

Please confirm these manually on real devices once Cloudflare Pages is live:

1. **Motion feel:** Headless screenshots verify settled geometry and no errors, but the subjective weight and smoothness of the `iosSpring` band growth (`response: 0.55s`), `DigitRoller` odometer carry, and hero settle light sweep can only be judged live at 60/120 Hz.
2. **Real-device clipboard permissions:** Headless Chromium ran with pre-granted `clipboard-read` / `clipboard-write` permissions on `127.0.0.1`. Verify tapping **Copy** on **iOS Safari**, **Android Chrome**, and **in-app browsers** (especially YouTube's in-app WebView on iOS/Android, where `navigator.clipboard` can fall back to `execCommand('copy')`).
3. **Mobile virtual keyboard:** `inputmode="decimal"` is set on numeric inputs and `inputmode="numeric"` on the stepper, but actual decimal-pad presentation and viewport scroll behavior require testing on a physical phone.
4. **Cross-browser rendering:** Verified in headless Chromium only; Safari/WebKit and Firefox rendering (backdrop gradient, font hinting, `select` styling, `user-select: all` on the share box) have not been tested directly.
5. **Cloudflare Pages `_redirects` rewrite (`/income-needed`):** Local `python3 -m http.server` serves `/calculators/income-needed/` directly; verify `https://<your-site>.pages.dev/income-needed` serves HTTP 200 once connected to Cloudflare Pages.

---

## Step 7 — Exact Next Step (Cloudflare Pages & Domain Setup)

No Cloudflare API token or Wrangler session exists in this sandbox, so deployment could not be triggered automatically.

1. **Deploy to Cloudflare Pages (free tier, commercial use allowed):**
   - Open [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
   - Select repository **`buildwith-manish/payranked-calculators`**, production branch **`main`**.
   - Framework preset: **None** · Build command: *(blank)* · Build output directory: **`/`**.
   - Deploy and note the generated URL (e.g. `https://payranked-calculators.pages.dev`).
   - Confirm both `/` and `/income-needed` (via `_redirects`) load with HTTP 200.
2. **Attach your custom domain (pick one):**
   - **Option (a) — Free `payranked.is-a.dev` subdomain (submit PR by hand — no AI-generated PR text):**
     - Fork `is-a-dev/register` and add `domains/payranked.json` (replace `<your-project>.pages.dev` with the real Cloudflare Pages URL):
       ```json
       {
         "owner": {
           "username": "buildwith-manish"
         },
         "records": {
           "CNAME": "<your-project>.pages.dev"
         }
       }
       ```
     - Per `is-a.dev`'s Cloudflare Pages guide (`docs.is-a.dev/guides/cloudflare-pages/`), because `is-a.dev` is on the Public Suffix List, add the custom domain to Cloudflare Pages using the Cloudflare API (or `is-a.dev`'s GUI tool) rather than the standard dashboard button. *(Also review `is-a.dev`'s current terms if the site serves a monetized commercial channel.)*
   - **Option (b) — Your own purchased domain (e.g. `payranked.com` or `calc.payranked.com`):**
     - In Cloudflare Pages → project → **Custom domains** → **Set up a custom domain**.
     - Add a DNS **`CNAME`** record pointing `@` (if using Cloudflare DNS CNAME flattening) or `calc` to `<your-project>.pages.dev` (Proxied / orange cloud enabled).
3. **Once your domain is live, reply with the confirmed domain** and we will finish Step 7:
   - Update `siteDomain` in `calculators.json`
   - Update `shareUrl` in `calculators/income-needed/config.json` (and `_redirects` notes)
   - Update `videoUrl` and `commentUrl` (`https://www.youtube.com/watch?v=VIDEO_ID&lc=COMMENT_ID`) once the YouTube video is published to activate **`Watch this video`** and **`Copy & open comments ↗`**
   - Re-run `npm test` and push the final Step 7 commit.

## Deployment (Cloudflare Workers Builds)
- Project `payranked-calculators` (Cloudflare Workers & Pages) is connected to this repo, production branch `main`. Build command: none. Deploy command: `npx wrangler deploy`. Root directory: `/`.
- A push to `main` should create a build in the project's Deployments tab within a minute. If it does not, check that the Cloudflare Workers & Pages GitHub app has access to this repo (GitHub account Settings, Applications).

- Deploy check: the Cloudflare repo connection was re-created on 2026-12-10; this commit tests that a push to main starts a build.
