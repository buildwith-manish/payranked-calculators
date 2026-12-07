# Formula — PayRanked Video 4 "income needed" calculator

**Version:** v1
**As-of:** 2026-12-05 (ACS 2025 1-year rents/income · NDCP 2022 daycare inflated to 2025 · 2026 federal tax rules)
**Status:** Verified against `payranked-video4` source data (`data/final_table.json`, `data/income_needed.json`). Every one of the 10 cities below matches the source to the dollar (see *Verification*).

This document is the single source of truth for the calculation. The shared code (`/shared/engine.js`) contains **no** video-4 numbers — it only implements the formula described here, parameterised by each calculator's `config.json`.

---

## 1. What the calculator answers

Two linked questions, both from the video's script (`scripts/lines.csv`, scene `income-needed`, line `p3-11`; scene `calculator`, line `p3-12`):

1. **Income needed** — *"what you'd need to earn so rent plus daycare is half your paycheck."* This is **50 % of GROSS pay**, **not** after-tax. Confirmed explicitly:
   - Script `p3-11` reads the list Washington $159,400 … Houston $80,000, which equals `24 × (rent + daycare)` for each city.
   - Source note `docs/video4-data-source-notes.md` (Assumptions sheet `A28`): *"The 50 % line (income needed so rent + daycare = half of gross pay) is an assumption from the video, not a rule."*
2. **Money left after tax** — *"type your own income, rent, and daycare, and see what's actually left."* After federal income tax, payroll tax, rent and daycare.

Both are computed live as the user changes city / income / kids / basis.

---

## 2. Inputs (per city, from the source `Cities` sheet of `PayRanked_Daycare_Calculator.xlsx`)

| Field | Meaning | Source |
|---|---|---|
| `rent` (monthly) | Median gross rent | Census ACS 2025 1-year, metro area |
| `daycare` (monthly, **center** care) | Infant + preschooler, center-based | DOL National Database of Childcare Prices (NDCP), county median weekly price, 2022 (Philadelphia: 2020), inflated to 2025 with BLS day-care CPI `CUUR0000SEEB03` |
| `income` (annual) | Household income used | Census PUMS 2024 median of **renter households with a child under 6**, scaled to 2025 with the metro's own ACS income growth (not the all-renter median) |
| `kids` (stepper, default **2**) | Children claimed for the federal child tax credit | Model assumption: an infant + a preschooler (the video's family) |

> **Daycare does not change with the kids stepper.** The study's daycare figure is the cost of an infant *plus* a preschooler in center care. The stepper only changes how many children you claim for the federal child tax credit (the only place "number of children" enters the documented formula). This is a faithful extension of the source model, not an invented rule.

---

## 3. The tax model (federal income + payroll only)

Household: **married filing jointly, 2026 rules, two children**. Excludes the EITC, all state/local income tax, health insurance, food and transport. Parameters are taken verbatim from the `Assumptions and sources` sheet of the source spreadsheet.

### 3.1 Standard deduction (MFJ, 2026)
```
standardDeduction = 32200
```
Source: IRS (2026 inflation adjustments), Rev. Proc. 2025-32.

### 3.2 Taxable income
```
taxable = max(income − 32200, 0)
```

### 3.3 Federal tax before credits (progressive, MFJ 2026 brackets)
Brackets are *taxable income above the lower bound*; applied as summed marginal-rate steps (the spreadsheet's `SUMPRODUCT` form, mathematically identical to a layered bracket computation):

| Lower bound ($) | Marginal rate | Rate step used |
|---|---|---|
| 0 | 10 % | 0.10 |
| 24,800 | 12 % | 0.02 |
| 100,800 | 22 % | 0.10 |
| 211,400 | 24 % | 0.02 |

(Above 403,550 the 32 % bracket applies; it is out of range for every family here, so it is not needed.)
```
fedBefore = 0.10·taxable
          + 0.02·max(0, taxable − 24800)
          + 0.10·max(0, taxable − 100800)
          + 0.02·max(0, taxable − 211400)
```
Source: IRS Rev. Proc. 2025-32.

### 3.4 Child Tax Credit (refundable + non-refundable)
```
childTotal   = 2200 × kids          # CTC per child, 2026 (IRS)
actcTotal    = 1700 × kids          # refundable portion per child (ACTC), 2026 (CBPP / Kiplinger)
nonRefundable = min(fedBefore, childTotal)
refundable    = min(childTotal − nonRefundable,
                    actcTotal,
                    max(0.15 × (income − 2500), 0))   # 15% of earned income above $2,500
fedTax = round(fedBefore − nonRefundable − refundable)   # negative = refund
```
Sources: IRS child tax credit 2026 ($2,200/child); ACTC $1,700/child; earned-income phase-in 15 % above $2,500.

### 3.5 Payroll tax (employee share, FICA)
```
fica = round(income × 0.0765)      # 6.2% Social Security + 1.45% Medicare
```
No Social-Security wage-base cap is applied in the source model (it is a simplification; documented here so it is not "invented" later).
Source: statutory 6.2 % + 1.45 %.

### 3.6 Take-home and money left (monthly)
```
grossMonthly = round(income / 12)
takeHomeMonthly = round((income − fedTax − fica) / 12)
taxMonthly = grossMonthly − takeHomeMonthly
moneyLeftAfterTax = takeHomeMonthly − rent − daycare
```

> **Note on `taxMonthly`:** `grossMonthly − takeHomeMonthly` matches the video's on-screen hook frame (`−$794` for Washington) and narration (`p2-11`: *"Before tax, this family shows $1,110 left. Taxes alone take $794 of that."*), and guarantees the four displayed rounded monthly bands always sum exactly to `grossMonthly` (`rent + daycare + taxMonthly + moneyLeftAfterTax = grossMonthly`, differing from `round((fedTax + fica)/12)` by at most $1 from rounding). Annual `fedTax` and `fica` remain shown verbatim in the tax breakdown line.

### 3.7 Basis toggle (gross vs after-tax)
- **After-tax (default):** the slab shows the tax band; `moneyLeft = moneyLeftAfterTax` (above).
- **Gross (before tax):** the tax band is hidden; `moneyLeft = grossMonthly − rent − daycare`. This is the video's "before tax" framing (e.g. Washington $1,110). 

Only the *display* of the tax band and the money-left figure change; the income-needed headline never changes (it is always gross-based — see §4).

> **Upper bracket scope:** Per the `Assumptions and sources` sheet (row 15), the four brackets cover **taxable income below $403,550** (annual gross income up to ~$435,750 with the $32,200 standard deduction). The calculator config sets `income` max to `$435,000` so every validated input stays strictly within the documented source brackets.

---

## 4. The headline: income needed for the 50 % line

> Rent + daycare = **half of GROSS pay**.

```
incomeNeeded = round( 24 × (rent + daycare), −2 )     # = 2 × (rent+daycare) × 12, rounded to nearest $100
```

This is **gross-based** — it does not subtract tax. Confirmed by the script and the source note (§1). Example, Washington: (2168 + 4474) × 24 = 159,408 → $159,400.

---

## 5. The slab (result visual)

A single column whose full height is **monthly gross income** (`income / 12`), partitioned into stacked bands whose heights are proportional to each component:

| Band | Colour role | Value (monthly) |
|---|---|---|
| Rent | `rent` (blue `#0A84FF`) | `rent` |
| Daycare | `daycare` (coral `#FF6639`, from `mixHex('#FF9F0A', '#FF375F', 0.55)`) | `daycare` |
| Tax | `tax` (violet-grey `#7675BD`, from `mixHex('#5E5CE6', '#8E8E93', 0.5)`) | `grossMonthly − takeHomeMonthly` |
| Left | `left` (green `#3DF0A8`) | `moneyLeft` (after-tax or gross per §3.7) |

*(Note: an earlier draft of this table wrote `#FF6659` for daycare; verified directly against `payranked-video4/src/lookdev/palette.ts` `makePalette(midnight)`, `10 + (95 − 10) × 0.55 = 56.75 → 57 = 0x39`, so `#FF6639` is exact.)*

Bands animate in with a spring on load and re-animate smoothly on every input change; numbers roll digit-by-digit. If `moneyLeft` is negative the green sliver collapses and the card shows "short by $X". If a refundable child tax credit exceeds payroll tax (`taxMonthly < 0`), the tax band collapses and displays the net monthly refund.

---

## 6. City cost sources (provenance)

- **Rent:** Census ACS 2025 1-year, median gross rent, metro area.
- **Daycare:** DOL National Database of Childcare Prices (NDCP), county median weekly price for an infant + a preschooler, center-based, 2022 (Philadelphia: 2020), adjusted to 2025 with BLS day-care CPI series `CUUR0000SEEB03`. These are *estimates* — NDCP partly standardises and in some cities estimates between survey years. Counties used: New York = Bronx/Kings/New York/Queens/Richmond, Los Angeles = Los Angeles, Chicago = Cook, Dallas = Dallas, Houston = Harris, Washington = District of Columbia, Philadelphia = Philadelphia, Atlanta = Fulton, Miami = Miami-Dade, Phoenix = Maricopa.
- **Income:** Census PUMS 2024 median household income of renters with a child under 6, scaled to 2025 with each metro's own ACS income growth.

---

## 7. Household / scope assumptions

- Married filing jointly, **two children** (an infant and a preschooler), 2026 federal rules.
- **No** state/local income tax, **no** EITC, **no** health insurance, food or transport are modelled.
- "Every money-left figure is after tax … No state tax, no health insurance. This is an order, not a budget." (script `p1-08`). Treat every number as a *ranking*, not a personal budget.
- General information, **not tax advice** (script `p3-09`).

---

## 8. Verification

The formula above was implemented independently and checked against `payranked-video4/data/final_table.json` (10 cities) and `data/income_needed.json`.

- **Income needed:** all 10 cities match `income_needed_50pct` to the dollar (nearest-$100 rounding): Washington 159,400 · New York 114,400 · Los Angeles 110,700 · Phoenix 102,500 · Chicago 95,800 · Miami 94,800 · Philadelphia 94,700 · Atlanta 90,200 · Dallas 86,800 · Houston 80,000.
- **Full tax chain** (federal tax, FICA, take-home, money-left) matches `final_table.json` for **all 10 cities**, including the negative-federal-tax (refund) cases — Houston −1,876, Chicago −861, Philadelphia −856, Miami −262, Dallas −216. Max absolute deviation: **$0**.

Sample hand-check (Washington): income 93,019 → taxable 60,819 → fedBefore 6,802.28 → non-refundable 4,400 → refundable 0 → fedTax 2,402; fica = round(93,019 × 0.0765) = 7,116; take-home = round((93,019 − 2,402 − 7,116)/12) = 6,958; money left = 6,958 − 2,168 − 4,474 = **316** ✓. Income needed = (2,168 + 4,474) × 24 = 159,408 → **159,400** ✓.

### Full 10-city source reference (`Cities` sheet & `data/final_table.json`)

| City | Income / yr | Rent / mo | Daycare / mo (center) | Fed tax / yr | FICA / yr | Take-home / mo | Tax band / mo | Left (after tax) | Left (before tax) | Income needed (50% gross) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Washington | $93,019 | $2,168 | $4,474 | $2,402 | $7,116 | $6,958 | $794 | $316 | $1,110 | $159,400 |
| New York | $73,335 | $1,932 | $2,833 | $40 | $5,610 | $5,640 | $471 | $875 | $1,346 | $114,400 |
| Los Angeles | $78,809 | $2,170 | $2,444 | $697 | $6,029 | $6,007 | $560 | $1,393 | $1,953 | $110,700 |
| Phoenix | $74,865 | $1,836 | $2,433 | $224 | $5,727 | $5,743 | $496 | $1,474 | $1,970 | $102,500 |
| Chicago | $65,825 | $1,620 | $2,370 | −$861 | $5,036 | $5,138 | $347 | $1,148 | $1,495 | $95,800 |
| Miami | $70,815 | $2,151 | $1,799 | −$262 | $5,417 | $5,472 | $429 | $1,522 | $1,951 | $94,800 |
| Philadelphia | $65,867 | $1,638 | $2,308 | −$856 | $5,039 | $5,140 | $349 | $1,194 | $1,543 | $94,700 |
| Atlanta | $74,592 | $1,813 | $1,947 | $191 | $5,706 | $5,725 | $491 | $1,965 | $2,456 | $90,200 |
| Dallas | $71,198 | $1,744 | $1,871 | −$216 | $5,447 | $5,497 | $436 | $1,882 | $2,318 | $86,800 |
| Houston | $57,365 | $1,550 | $1,784 | −$1,876 | $4,388 | $4,571 | $209 | $1,237 | $1,446 | $80,000 |

### Exact script promise (`scripts/lines.csv`, scene `calculator`, line `p3-12`)

> *"Drop your city in the comments, and tell me what the calculator gave you. I put the numbers from this video into a free calculator. Pick your city or type your own income, rent, and daycare, and see what's actually left. Link's in the description and pinned."*

---

## 9. Sources (linked in the calculator footer)

- Census ACS 2025 1-year — https://www.census.gov/programs-surveys/acs
- Census PUMS (microdata) — https://www.census.gov/programs-surveys/acs/microdata.html
- DOL National Database of Childcare Prices (NDCP) — https://www.dol.gov/agencies/wb/topics/ndcp
- BLS Consumer Price Index, day-care CPI `CUUR0000SEEB03` — https://www.bls.gov/cpi/
- IRS Rev. Proc. 2025-32 (2026 inflation adjustments) — https://www.irs.gov/pub/irs-drop/rev-proc-2025-32.pdf
- IRS Child Tax Credit — https://www.irs.gov/credits-deductions/child-tax-credit
