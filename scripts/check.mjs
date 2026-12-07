/**
 * Lightweight static-site CI check for PayRanked Calculators.
 * Runs in pure Node.js (zero Chromium or network requests required).
 * Checks: manifest/slug rules, config.json schema, static asset links,
 * zero video-specific hard-coding in /shared/, WCAG 2.1 contrast (backdrop + bands),
 * formula accuracy (all 10 video cities + custom manual inputs + edge cases),
 * and share-text generation (preset, custom city, no-city fallback, <= 280 chars).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { BAND_ROLES, PALETTE, contrastRatio } from '../shared/tokens.js';
import { evaluateCalculator, evaluateCity, getColourRole, rankCities } from '../shared/engine.js';
import { buildShareText, resolveLocation } from '../shared/share.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
let passCount = 0;

const ok = (label) => {
  passCount += 1;
  console.log(`  PASS  ${label}`);
};

const fail = (label, detail = '') => {
  failures.push(detail ? `${label}: ${detail}` : label);
  console.error(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
};

const assert = (cond, label, detail = '') => {
  if (cond) ok(label);
  else fail(label, detail);
};

const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

console.log('\n=== 1. Manifest, Topic Slugs & Folder Structure ===');
const manifest = readJson('calculators.json');
assert(Array.isArray(manifest.calculators) && manifest.calculators.length >= 1, 'calculators.json lists at least one calculator');

const slugRe = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const forbiddenSlugRe = /(?:^|-)video\d|(?:^|-)ep\d|^payranked-/i;
const redirects = fs.readFileSync(path.join(ROOT, '_redirects'), 'utf8');

const manifestSlugs = new Set();
for (const entry of manifest.calculators) {
  manifestSlugs.add(entry.slug);
  assert(slugRe.test(entry.slug), `slug "${entry.slug}" is valid lowercase kebab-case`);
  assert(!forbiddenSlugRe.test(entry.slug), `slug "${entry.slug}" is topic-named (not an internal video number)`);
  assert(fs.existsSync(path.join(ROOT, 'calculators', entry.slug, 'config.json')), `calculators/${entry.slug}/config.json exists`);
  assert(fs.existsSync(path.join(ROOT, 'calculators', entry.slug, 'index.html')), `calculators/${entry.slug}/index.html exists`);
  assert(redirects.includes(`/${entry.slug}`), `_redirects includes short-URL rule for /${entry.slug}`);
}

const calcDirs = fs.readdirSync(path.join(ROOT, 'calculators'), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);
for (const dir of calcDirs) {
  assert(manifestSlugs.has(dir), `folder calculators/${dir}/ is registered in calculators.json`);
}

console.log('\n=== 2. Config Schema Validation ===');
const allowedRoles = new Set(['rent', 'daycare', 'tax', 'left']);
const allowedInputTypes = new Set(['number', 'stepper', 'toggle']);
const configs = {};

for (const entry of manifest.calculators) {
  const cfg = readJson(`calculators/${entry.slug}/config.json`);
  configs[entry.slug] = cfg;

  const reqStrings = ['slug', 'title', 'videoTitle', 'hookLine', 'basis', 'formulaVersion', 'asOfDate', 'shareUrl', 'resultShareTemplate'];
  for (const key of reqStrings) {
    assert(typeof cfg[key] === 'string' && cfg[key].length > 0, `${entry.slug}: has non-empty "${key}"`);
  }
  assert(cfg.slug === entry.slug, `${entry.slug}: config.slug matches folder & manifest`);
  assert(typeof cfg.videoUrl === 'string', `${entry.slug}: videoUrl is a string`);
  if (cfg.commentUrl !== undefined) {
    assert(typeof cfg.commentUrl === 'string', `${entry.slug}: commentUrl is a string`);
    if (cfg.commentUrl.trim().length > 0) {
      assert(/^https:\/\//.test(cfg.commentUrl.trim()), `${entry.slug}: commentUrl starts with https://`);
    }
  }
  if (cfg.videoMethodologyUrl !== undefined) {
    assert(typeof cfg.videoMethodologyUrl === 'string', `${entry.slug}: videoMethodologyUrl is a string`);
  }
  for (const flag of ['showCityRanking', 'showMathBreakdown', 'allowCityCompare']) {
    if (cfg[flag] !== undefined) {
      assert(typeof cfg[flag] === 'boolean', `${entry.slug}: ${flag} is boolean`);
    }
  }
  assert(cfg.basis === 'gross' || cfg.basis === 'after-tax', `${entry.slug}: basis is "gross" or "after-tax"`);
  assert(/^\d{4}-\d{2}-\d{2}$/.test(cfg.asOfDate), `${entry.slug}: asOfDate is YYYY-MM-DD`);
  assert(typeof cfg.allowCustomCity === 'boolean', `${entry.slug}: allowCustomCity is boolean`);
  if (cfg.allowCustomCity) {
    assert(typeof cfg.customCityLabel === 'string' && cfg.customCityLabel.length > 0, `${entry.slug}: customCityLabel present`);
  }
  assert(Array.isArray(cfg.inputs) && cfg.inputs.length > 0, `${entry.slug}: inputs[] non-empty`);
  for (const inp of cfg.inputs) {
    assert(allowedInputTypes.has(inp.type), `${entry.slug}: input "${inp.id}" type "${inp.type}" valid`);
    assert(typeof inp.label === 'string' && inp.label.length > 0, `${entry.slug}: input "${inp.id}" has label`);
    if (inp.type !== 'toggle') {
      assert(typeof inp.min === 'number' && typeof inp.max === 'number' && inp.min <= inp.max, `${entry.slug}: input "${inp.id}" has valid min/max`);
    }
    if (inp.slider !== undefined) {
      assert(
        typeof inp.slider === 'object' && inp.slider !== null &&
        typeof inp.slider.min === 'number' && typeof inp.slider.max === 'number' &&
        inp.slider.min < inp.slider.max && inp.slider.step > 0,
        `${entry.slug}: input "${inp.id}" slider config valid`,
      );
    }
    if (inp.quickFillSource && Array.isArray(cfg.cities)) {
      const missing = cfg.cities.filter((c) => typeof c[inp.quickFillSource] !== 'number');
      assert(missing.length === 0, `${entry.slug}: all cities have numeric "${inp.quickFillSource}"`, missing.map((m) => m.id).join(', '));
    }
  }
  assert(Array.isArray(cfg.outputFields) && cfg.outputFields.length > 0, `${entry.slug}: outputFields[] non-empty`);
  for (const f of cfg.outputFields) {
    assert(allowedRoles.has(getColourRole(f)), `${entry.slug}: outputField "${f.id}" colour-role valid`);
  }
  if (cfg.comparisonCityId) {
    assert(Array.isArray(cfg.cities) && cfg.cities.some((c) => c.id === cfg.comparisonCityId), `${entry.slug}: comparisonCityId exists in cities[]`);
  }
  assert(Array.isArray(cfg.sources) && cfg.sources.length > 0, `${entry.slug}: sources[] non-empty`);
  for (const s of cfg.sources) {
    assert(typeof s.name === 'string' && /^https:\/\//.test(s.url), `${entry.slug}: source "${s.name}" has https URL`);
  }
}

console.log('\n=== 3. Local Static Asset Link Check ===');
const checkRefsInFile = (relPath, regex) => {
  const txt = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  const seen = new Set();
  let m;
  while ((m = regex.exec(txt)) !== null) {
    const ref = m[1];
    if (!ref.startsWith('/shared/') && !ref.startsWith('/calculators/') && ref !== '/calculators.json') continue;
    if (seen.has(ref)) continue;
    seen.add(ref);
    const target = path.join(ROOT, ref.replace(/^\//, ''));
    assert(fs.existsSync(target), `${relPath} -> ${ref} exists`);
  }
};
checkRefsInFile('index.html', /(?:href|src|['"])(\/(?:shared|calculators)[^'"]*)/g);
checkRefsInFile('shared/tokens.css', /url\(["']?(\/shared\/[^"')]+)["']?\)/g);
for (const entry of manifest.calculators) {
  checkRefsInFile(`calculators/${entry.slug}/index.html`, /(?:href|src|['"])(\/(?:shared|calculators)[^'"]*)/g);
}

console.log('\n=== 4. Zero Hard-Coded Video Data in /shared/ ===');
const forbiddenSharedTokens = [
  '93019', '159400', '32200', '24800', '100800', '211400', '0.0765',
  '4474', '2168', 'Washington', 'Houston', 'Philadelphia', 'payranked-video4',
];
const sharedJsFiles = fs.readdirSync(path.join(ROOT, 'shared')).filter((f) => f.endsWith('.js'));
for (const file of sharedJsFiles) {
  const code = fs.readFileSync(path.join(ROOT, 'shared', file), 'utf8');
  for (const tok of forbiddenSharedTokens) {
    assert(!code.includes(tok), `shared/${file} does not hard-code "${tok}"`);
  }
}

console.log('\n=== 5. WCAG 2.1 Contrast Checks (Backdrop + Every Band Colour) ===');
const checkContrast = (label, fg, bg, min) => {
  const ratio = Math.round(contrastRatio(fg, bg) * 100) / 100;
  assert(ratio >= min, `${label}: ${ratio}:1 (min ${min}:1) [${fg} on ${bg}]`);
};

for (const [bgName, bgHex] of [['deep', PALETTE.deep], ['base', PALETTE.base], ['lift', PALETTE.lift]]) {
  checkContrast(`ink on ${bgName}`, PALETTE.ink, bgHex, 4.5);
  checkContrast(`ink2 on ${bgName}`, PALETTE.ink2, bgHex, 4.5);
  checkContrast(`ink3 on ${bgName}`, PALETTE.ink3, bgHex, 4.5);
  checkContrast(`rentText on ${bgName}`, PALETTE.rentText, bgHex, 4.5);
  checkContrast(`daycareText on ${bgName}`, PALETTE.daycareText, bgHex, 4.5);
  checkContrast(`taxText on ${bgName}`, PALETTE.taxText, bgHex, 4.5);
  checkContrast(`leftText on ${bgName}`, PALETTE.leftText, bgHex, 4.5);
  checkContrast(`negative on ${bgName}`, PALETTE.negative, bgHex, 4.5);
  checkContrast(`warning on ${bgName}`, PALETTE.warning, bgHex, 4.5);
}

for (const role of ['rent', 'daycare', 'tax', 'left']) {
  const b = BAND_ROLES[role];
  checkContrast(`${role} band graphic on deep`, b.fill, PALETTE.deep, 3.0);
  checkContrast(`${role} band graphic on base`, b.fill, PALETTE.base, 3.0);
  checkContrast(`text directly ON ${role} band`, b.onFill, b.fill, 4.5);
}
checkContrast('CTA button text on accent fill', PALETTE.onAccent, PALETTE.left, 4.5);
checkContrast('CTA button text on accent bottom stop', PALETTE.onAccent, '#2CD492', 4.5);

console.log('\n=== 6. Formula Verification (income-needed v1) ===');
const incCfg = configs['income-needed'];
const expectedCities = [
  { id: 'washington',   fed:  2402, fica: 7116, th: 6958, leftPost:  316, leftPre: 1110, need: 159400 },
  { id: 'new-york',     fed:    40, fica: 5610, th: 5640, leftPost:  875, leftPre: 1346, need: 114400 },
  { id: 'los-angeles',  fed:   697, fica: 6029, th: 6007, leftPost: 1393, leftPre: 1953, need: 110700 },
  { id: 'phoenix',      fed:   224, fica: 5727, th: 5743, leftPost: 1474, leftPre: 1970, need: 102500 },
  { id: 'chicago',      fed:  -861, fica: 5036, th: 5138, leftPost: 1148, leftPre: 1495, need:  95800 },
  { id: 'miami',        fed:  -262, fica: 5417, th: 5472, leftPost: 1522, leftPre: 1951, need:  94800 },
  { id: 'philadelphia', fed:  -856, fica: 5039, th: 5140, leftPost: 1194, leftPre: 1543, need:  94700 },
  { id: 'atlanta',      fed:   191, fica: 5706, th: 5725, leftPost: 1965, leftPre: 2456, need:  90200 },
  { id: 'dallas',       fed:  -216, fica: 5447, th: 5497, leftPost: 1882, leftPre: 2318, need:  86800 },
  { id: 'houston',      fed: -1876, fica: 4388, th: 4571, leftPost: 1237, leftPre: 1446, need:  80000 },
];

for (const exp of expectedCities) {
  const ev = evaluateCity(incCfg, exp.id);
  const o = ev.result.outputs;
  const exact =
    o.fedTaxAnnual === exp.fed &&
    o.ficaAnnual === exp.fica &&
    o.takeHomeMonthly === exp.th &&
    o.moneyLeftAfterTax === exp.leftPost &&
    o.moneyLeftBeforeTax === exp.leftPre &&
    o.incomeNeeded === exp.need &&
    o.rent + o.daycare + o.tax + o.moneyLeftAfterTax === o.grossMonthly;
  assert(
    exact,
    `city "${exp.id}" exact match (left=$${o.moneyLeftAfterTax}, need=$${o.incomeNeeded}, sum=gross $${o.grossMonthly})`,
    JSON.stringify({ got: { fed: o.fedTaxAnnual, fica: o.ficaAnnual, th: o.takeHomeMonthly, leftPost: o.moneyLeftAfterTax, leftPre: o.moneyLeftBeforeTax, need: o.incomeNeeded }, exp }),
  );
}

// Custom non-listed input set (Nashville): income $95,000, rent $1,850, daycare $2,200, kids 2, afterTax true
// Hand-check:
//   taxable = 95000 - 32200 = 62800
//   fedBefore = 0.10*62800 + 0.02*(62800 - 24800) = 6280 + 760 = 7040
//   nonRef = min(7040, 4400) = 4400; ref = 0 -> fedTax = 2640
//   fica = round(95000 * 0.0765) = round(7267.5) = 7268
//   grossMonthly = round(95000 / 12) = 7917
//   takeHomeMonthly = round((95000 - 2640 - 7268) / 12) = round(85092 / 12) = 7091
//   taxMonthly = 7917 - 7091 = 826
//   moneyLeft = 7091 - 1850 - 2200 = 3041
//   incomeNeeded = round((1850 + 2200) * 24 / 100) * 100 = round(972) * 100 = 97200
const customEval = evaluateCalculator(incCfg, { income: '95,000', rent: '1850', daycare: '2200', kids: '2', afterTax: true });
assert(
  customEval.isValid &&
  customEval.outputs.fedTaxAnnual === 2640 &&
  customEval.outputs.ficaAnnual === 7268 &&
  customEval.outputs.takeHomeMonthly === 7091 &&
  customEval.outputs.tax === 826 &&
  customEval.outputs.moneyLeft === 3041 &&
  customEval.outputs.incomeNeeded === 97200,
  'custom manual set (Nashville $95k/$1,850/$2,200/2 kids) matches hand-check ($3,041 left, $97,200 needed)',
  JSON.stringify(customEval.outputs),
);

// DC all-renter honesty-moment cross-check ($86,366 -> -$129 left/mo)
const dcAllRenter = evaluateCalculator(incCfg, { income: 86366, rent: 2168, daycare: 4474, kids: 2, afterTax: true });
assert(
  dcAllRenter.outputs.fedTaxAnnual === 1604 &&
  dcAllRenter.outputs.ficaAnnual === 6607 &&
  dcAllRenter.outputs.takeHomeMonthly === 6513 &&
  dcAllRenter.outputs.moneyLeft === -129,
  'DC all-renter honesty check ($86,366 -> -$129/mo) matches script-v3.md',
);

// Kids stepper does NOT alter daycare cost
const kids0 = evaluateCalculator(incCfg, { income: 93019, rent: 2168, daycare: 4474, kids: 0, afterTax: true });
assert(kids0.outputs.daycare === 4474 && kids0.outputs.fedTaxAnnual === 6802, 'kids=0 leaves daycare unchanged and removes $4,400 CTC');

// Gross basis hides tax band & leaves incomeNeeded unchanged
const dcGross = evaluateCalculator(incCfg, { income: 93019, rent: 2168, daycare: 4474, kids: 2, afterTax: false });
assert(dcGross.outputs.moneyLeft === 1110 && dcGross.outputs.incomeNeeded === 159400 && dcGross.outputs.tax === 0, 'before-tax toggle gives $1,110 left and keeps $159,400 gross income needed');

// Bracket breakdown sums accurately to fedBeforeCredits (Washington & Nashville)
const nashBracketSum = Math.round(customEval.outputs.bracketBreakdown.reduce((acc, b) => acc + b.tax, 0) * 100) / 100;
assert(
  nashBracketSum === customEval.outputs.fedBeforeCredits && customEval.outputs.bracketBreakdown.length === 2,
  `Nashville bracket breakdown sums exactly to fedBeforeCredits ($${nashBracketSum} === $${customEval.outputs.fedBeforeCredits})`,
);

// Optional state & local tax % (default 0% leaves video numbers identical; 5% layers onto take-home cleanly)
// Hand-check for Nashville $95k with 5% effective state tax:
//   stateTaxAnnual = round(95000 * 0.05) = 4750
//   takeHomeMonthly = round((95000 - 2640 - 7268 - 4750) / 12) = round(80342 / 12) = 6695
//   taxMonthly = 7917 - 6695 = 1222
//   moneyLeft = 6695 - 1850 - 2200 = 2645
//   incomeNeeded stays 97200 (gross target unchanged!)
const nashState5 = evaluateCalculator(incCfg, { income: '95000', rent: '1850', daycare: '2200', kids: '2', afterTax: true, stateTaxPct: '5' });
assert(
  nashState5.isValid &&
  nashState5.outputs.stateTaxAnnual === 4750 &&
  nashState5.outputs.takeHomeMonthly === 6695 &&
  nashState5.outputs.tax === 1222 &&
  nashState5.outputs.moneyLeft === 2645 &&
  nashState5.outputs.incomeNeeded === 97200 &&
  nashState5.outputs.rent + nashState5.outputs.daycare + nashState5.outputs.tax + nashState5.outputs.moneyLeft === nashState5.outputs.grossMonthly,
  'optional stateTaxPct=5% matches hand-check ($2,645 left, $1,222 tax, gross target $97,200 unchanged, sum=gross)',
  JSON.stringify({ state: nashState5.outputs.stateTaxAnnual, th: nashState5.outputs.takeHomeMonthly, tax: nashState5.outputs.tax, left: nashState5.outputs.moneyLeft }),
);

// State tax ignored in before-tax (gross) mode
const nashStateGross = evaluateCalculator(incCfg, { income: '95000', rent: '1850', daycare: '2200', kids: '2', afterTax: false, stateTaxPct: '5' });
assert(
  nashStateGross.outputs.tax === 0 && nashStateGross.outputs.moneyLeft === 3867 && !nashStateGross.outputs.hasStateTax,
  'stateTaxPct=5% is excluded in before-tax (gross) mode ($3,867 left)',
);

// Live city ranking helper returns all 10 cities sorted descending (Atlanta -> Washington)
const rankedAfter = rankCities(incCfg, true);
assert(
  rankedAfter.length === 10 &&
  rankedAfter[0].id === 'atlanta' && rankedAfter[0].moneyLeft === 1965 &&
  rankedAfter[9].id === 'washington' && rankedAfter[9].moneyLeft === 316,
  'rankCities(after-tax) orders 10 cities descending from Atlanta ($1,965) to Washington ($316)',
);

// Out-of-range & bad input validation never throws or produces NaN
const badEval = evaluateCalculator(incCfg, { income: '600000', rent: '-50', daycare: '', kids: 'abc', afterTax: true, stateTaxPct: '25' });
assert(!badEval.isValid && Object.keys(badEval.errors).length === 5 && Number.isFinite(badEval.outputs.moneyLeft), 'out-of-range/invalid inputs return inline messages with finite preview');

console.log('\n=== 7. Share Text & 3-Way City Input Checks ===');
const dcEv = evaluateCity(incCfg, 'washington').result;
const shareCases = [
  {
    name: 'Preset Washington (after-tax)',
    text: buildShareText(incCfg, dcEv, { mode: 'preset', cityId: 'washington' }),
    expectSub: ['In Washington,', 'rent ($2,168)', 'daycare ($4,474)', 'tax ($794)', '$316 left', '$159,400/yr'],
  },
  {
    name: 'Preset Washington (before-tax)',
    text: buildShareText(incCfg, dcGross, { mode: 'preset', cityId: 'washington' }),
    expectSub: ['In Washington, before tax,', '$1,110 left', '$159,400/yr'],
  },
  {
    name: 'Custom city Nashville',
    text: buildShareText(incCfg, customEval, { mode: 'custom', customCity: 'Nashville' }),
    expectSub: ['In Nashville,', 'rent ($1,850)', 'daycare ($2,200)', 'tax ($826)', '$3,041 left', '$97,200/yr'],
  },
  {
    name: 'No city / raw numbers fallback',
    text: buildShareText(incCfg, customEval, { mode: 'none', customCity: '' }),
    expectSub: ['With my numbers,', '$3,041 left', '$97,200/yr'],
  },
  {
    name: 'Deficit wording (DC -$129)',
    text: buildShareText(incCfg, dcAllRenter, { mode: 'preset', cityId: 'washington', edited: true }),
    expectSub: ['In Washington,', "we'd be $129 short a month"],
  },
  {
    name: 'Optional state tax 5% wording (Nashville)',
    text: buildShareText(incCfg, nashState5, { mode: 'custom', customCity: 'Nashville' }),
    expectSub: ['In Nashville,', 'tax ($1,222, incl. 5% state)', '$2,645 left', '$97,200/yr'],
  },
];

for (const sc of shareCases) {
  const noHtml = !/<[^>]+>/.test(sc.text);
  const noPlaceholders = !/\{[^}]+\}/.test(sc.text);
  const noLink = !/(?:https?:\/\/|is-a\.dev|pages\.dev|\.com\/)/i.test(sc.text);
  const shortEnough = sc.text.length <= 280;
  const hasSubs = sc.expectSub.every((s) => sc.text.includes(s));
  assert(
    noHtml && noPlaceholders && noLink && shortEnough && hasSubs,
    `${sc.name} (${sc.text.length} chars, no link): ${sc.text}`,
    `noHtml=${noHtml} noPlaceholders=${noPlaceholders} noLink=${noLink} len=${sc.text.length} hasSubs=${hasSubs}`,
  );
}

const locCustom = resolveLocation(incCfg, { mode: 'custom', customCity: '  Nashville  ' });
assert(locCustom.heading === 'Your Nashville numbers', 'custom city on-screen heading renders "Your Nashville numbers"');
const locBlank = resolveLocation(incCfg, { mode: 'none', customCity: '' });
assert(locBlank.heading === 'Your custom numbers' && locBlank.cityToken === 'my numbers', 'blank city falls back cleanly to "my numbers"');

console.log(`\nSummary: ${passCount} passed, ${failures.length} failed.\n`);
if (failures.length > 0) {
  process.exit(1);
}
