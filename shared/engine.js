/**
 * Generic, pure calculation engine for PayRanked calculators.
 * ZERO video-specific numbers, city lists, or tax constants live here.
 * Every parameter is loaded strictly from the calculator's config.json.
 */

/** Round half away from zero to match spreadsheet ROUND() on both positive and negative numbers. */
export const roundHalfAway = (n) => {
  if (!Number.isFinite(n) || n === 0) return 0;
  return Math.sign(n) * Math.round(Math.abs(n));
};

/** Round to the nearest increment (e.g. step = 100 rounds 12348 -> 12300). */
export const roundToStep = (n, step) => {
  if (!Number.isFinite(n)) return 0;
  if (!step || step <= 0) return roundHalfAway(n);
  return roundHalfAway(n / step) * step;
};

/** Format whole USD value with typographic minus sign for display. */
export const formatUsd = (n, { asciiMinus = false, decimals = 0 } = {}) => {
  const safe = Number.isFinite(n) ? n : 0;
  const isNeg = safe < 0;
  const abs = decimals > 0 ? Math.abs(safe) : Math.abs(roundHalfAway(safe));
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const sign = isNeg && abs !== 0 ? (asciiMinus ? '-' : '\u2212') : '';
  return `${sign}$${formatted}`;
};

/** Format signed USD value (+$X / −$X / $0). */
export const formatSignedUsd = (n, { asciiMinus = false } = {}) => {
  const safe = roundHalfAway(Number.isFinite(n) ? n : 0);
  if (safe > 0) return `+${formatUsd(safe, { asciiMinus })}`;
  return formatUsd(safe, { asciiMinus });
};

/** Format a raw number input with commas for readable resting display. */
export const formatPlainNumber = (n) => {
  if (!Number.isFinite(n)) return '';
  if (Math.abs(n - Math.round(n)) < 1e-9) {
    return Math.round(n).toLocaleString('en-US');
  }
  return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
};

/**
 * Parse a free-form user string into a number without ever throwing or blocking typing.
 * Allows leading/trailing whitespace, commas, currency symbols, optional decimal point, and minus sign.
 */
export const parseNumericInput = (raw) => {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? { ok: true, empty: false, value: raw } : { ok: false, empty: false, value: NaN };
  }
  const str = String(raw ?? '').trim();
  if (str === '') return { ok: false, empty: true, value: NaN };
  const cleaned = str.replace(/[,$\s]/g, '').replace(/\u2212/g, '-');
  if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) {
    return { ok: false, empty: false, value: NaN };
  }
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return { ok: false, empty: false, value: NaN };
  return { ok: true, empty: false, value };
};

const formatBound = (def, value) => {
  if (def.prefix === '$') return formatUsd(value, { asciiMinus: true });
  return `${def.prefix ?? ''}${formatPlainNumber(value)}${def.suffix ?? ''}`;
};

/**
 * Validate raw input values against config.inputs[] definitions.
 * Returns sanitized (clamped) numeric values for safe calculation plus plain inline messages.
 * Never mutates the caller's raw string values, so typing is never blocked.
 */
export const validateInputs = (config, rawValues) => {
  const clean = {};
  const errors = {};
  const warnings = {};

  for (const def of config.inputs ?? []) {
    const raw = rawValues?.[def.id];

    if (def.type === 'toggle') {
      clean[def.id] = typeof raw === 'boolean' ? raw : Boolean(def.default);
      continue;
    }

    const parsed = parseNumericInput(raw);
    if (parsed.empty) {
      if (def.optional) {
        clean[def.id] = typeof def.emptyFallback === 'number' ? def.emptyFallback : Number(def.default ?? 0);
        continue;
      }
      errors[def.id] = `Enter a value between ${formatBound(def, def.min)} and ${formatBound(def, def.max)}.`;
      clean[def.id] = typeof def.emptyFallback === 'number' ? def.emptyFallback : Math.max(0, def.min ?? 0);
      continue;
    }

    if (!parsed.ok) {
      errors[def.id] = `Enter numbers only (for example, ${formatBound(def, def.default)}).`;
      clean[def.id] = def.default;
      continue;
    }

    let val = def.type === 'stepper' ? roundHalfAway(parsed.value) : parsed.value;
    if (def.type === 'stepper' && Math.abs(parsed.value - val) > 1e-6) {
      warnings[def.id] = `Whole numbers only; using ${val}.`;
    }

    if (typeof def.min === 'number' && val < def.min) {
      errors[def.id] = def.minMessage || `Minimum is ${formatBound(def, def.min)}. Preview uses ${formatBound(def, def.min)}.`;
      val = def.min;
    } else if (typeof def.max === 'number' && val > def.max) {
      errors[def.id] = def.maxMessage || `Maximum is ${formatBound(def, def.max)}. Preview uses ${formatBound(def, def.max)}.`;
      val = def.max;
    }

    clean[def.id] = val;
  }

  return { clean, errors, warnings, isValid: Object.keys(errors).length === 0 };
};

/** Build initial raw input map from config defaults (plus defaultCityId if present). */
export const getDefaultValues = (config) => {
  const values = {};
  for (const def of config.inputs ?? []) {
    values[def.id] = def.default;
  }
  if (config.defaultCityId && Array.isArray(config.cities)) {
    const city = config.cities.find((c) => c.id === config.defaultCityId);
    if (city) {
      return applyQuickFill(config, values, city);
    }
  }
  return values;
};

/** Pre-fill any inputs declaring `quickFillSource` from a preset row, leaving all fields editable. */
export const applyQuickFill = (config, currentValues, preset) => {
  const next = { ...currentValues };
  if (!preset) return next;
  for (const def of config.inputs ?? []) {
    if (def.quickFillSource && Object.prototype.hasOwnProperty.call(preset, def.quickFillSource)) {
      const v = preset[def.quickFillSource];
      if (v !== undefined && v !== null) {
        next[def.id] = v;
      }
    }
  }
  return next;
};

/** Return true if every quick-fillable input still matches the given preset row. */
export const matchesQuickFill = (config, cleanValues, preset) => {
  if (!preset) return false;
  for (const def of config.inputs ?? []) {
    if (def.quickFillSource && Object.prototype.hasOwnProperty.call(preset, def.quickFillSource)) {
      const current = Number(cleanValues?.[def.id]);
      const expected = Number(preset[def.quickFillSource]);
      if (!Number.isFinite(current) || Math.abs(current - expected) > 1e-6) return false;
    }
  }
  return true;
};

/**
 * Pure formula models — every numeric parameter comes strictly from `config.formula.params`.
 */
const MODELS = {
  /**
   * Progressive tax + refundable/non-refundable child credit + flat payroll rate + monthly budget breakdown
   * + target gross-pay cost-share income needed.
   */
  'progressive-tax-budget': (clean, params) => {
    const map = params.inputMap;
    const monthsPerYear = params.monthsPerYear;
    const income = Number(clean[map.income] ?? 0);
    const rent = Number(clean[map.rent] ?? 0);
    const daycare = Number(clean[map.daycare] ?? 0);
    const kids = Math.max(0, Number(clean[map.kids] ?? 0));
    const includeTax = map.includeTax ? Boolean(clean[map.includeTax]) : true;
    const stateTaxPctRaw = map.stateTaxPct ? Math.max(0, Number(clean[map.stateTaxPct] ?? 0)) : 0;
    const stateTaxPct = Math.round(stateTaxPctRaw * 100) / 100;

    const taxableIncome = Math.max(income - params.standardDeduction, 0);

    let fedBeforeCredits = 0;
    const bracketBreakdown = [];
    let cumulativeRate = 0;
    for (let i = 0; i < params.brackets.length; i += 1) {
      const b = params.brackets[i];
      const next = params.brackets[i + 1];
      cumulativeRate += b.step;
      if (taxableIncome > b.over) {
        fedBeforeCredits += (taxableIncome - b.over) * b.step;
        const sliceTop = next ? Math.min(taxableIncome, next.over) : taxableIncome;
        const slice = Math.max(sliceTop - b.over, 0);
        if (slice > 0) {
          bracketBreakdown.push({
            from: b.over,
            to: sliceTop,
            ratePct: Math.round(cumulativeRate * 10000) / 100,
            slice: Math.round(slice * 100) / 100,
            tax: Math.round(slice * cumulativeRate * 100) / 100,
          });
        }
      }
    }

    const childCreditMax = params.ctcPerChild * kids;
    const refundableCap = params.actcPerChild * kids;
    const nonRefundableCredit = Math.min(fedBeforeCredits, childCreditMax);
    const earnedPhaseIn = Math.max(params.actcPhaseInRate * (income - params.actcPhaseInThreshold), 0);
    const refundableCredit = Math.min(childCreditMax - nonRefundableCredit, refundableCap, earnedPhaseIn);

    const fedTaxAnnual = roundHalfAway(fedBeforeCredits - nonRefundableCredit - refundableCredit);
    const ficaAnnual = roundHalfAway(income * params.payrollRate);
    const stateTaxAnnual = stateTaxPct > 0 ? roundHalfAway(income * (stateTaxPct / 100)) : 0;
    const totalTaxAnnual = fedTaxAnnual + ficaAnnual + stateTaxAnnual;

    const grossMonthly = roundHalfAway(income / monthsPerYear);
    const takeHomeMonthly = roundHalfAway((income - fedTaxAnnual - ficaAnnual - stateTaxAnnual) / monthsPerYear);
    const taxMonthlyAfterTax = grossMonthly - takeHomeMonthly;
    const taxMonthly = includeTax ? taxMonthlyAfterTax : 0;

    const rentRounded = roundHalfAway(rent);
    const daycareRounded = roundHalfAway(daycare);
    const combinedCostsMonthly = rentRounded + daycareRounded;

    const moneyLeftBeforeTax = grossMonthly - combinedCostsMonthly;
    const moneyLeftAfterTax = takeHomeMonthly - combinedCostsMonthly;
    const moneyLeft = includeTax ? moneyLeftAfterTax : moneyLeftBeforeTax;

    const targetMultiplier = monthsPerYear / params.targetCostShare;
    const incomeNeededExact = (rent + daycare) * targetMultiplier;
    const incomeNeeded = roundToStep(incomeNeededExact, params.incomeNeededRoundTo);

    const neededMultiple = income > 0 ? incomeNeeded / income : null;
    const costShareOfGross = grossMonthly > 0 ? (combinedCostsMonthly / grossMonthly) * 100 : null;
    const daycarePctOfRent = rent > 0 ? (daycare / rent) * 100 : null;

    return {
      basisMode: includeTax ? 'after-tax' : 'gross',
      includeTax,
      income,
      kids,
      rent: rentRounded,
      daycare: daycareRounded,
      tax: taxMonthly,
      taxMonthlyAfterTax,
      left: moneyLeft,
      moneyLeft,
      moneyLeftAfterTax,
      moneyLeftBeforeTax,
      grossMonthly,
      takeHomeMonthly,
      standardDeduction: params.standardDeduction,
      taxableIncome: roundHalfAway(taxableIncome),
      bracketBreakdown,
      fedBeforeCredits: Math.round(fedBeforeCredits * 100) / 100,
      ctcPerChild: params.ctcPerChild,
      actcPerChild: params.actcPerChild,
      actcPhaseInThreshold: params.actcPhaseInThreshold,
      actcPhaseInRate: params.actcPhaseInRate,
      childCreditMax,
      refundableCap,
      earnedPhaseIn: Math.round(earnedPhaseIn * 100) / 100,
      nonRefundableCredit: Math.round(nonRefundableCredit * 100) / 100,
      refundableCredit: Math.round(refundableCredit * 100) / 100,
      fedTaxAnnual,
      payrollRatePct: Math.round(params.payrollRate * 10000) / 100,
      ficaAnnual,
      stateTaxPct,
      stateTaxAnnual,
      hasStateTax: includeTax && stateTaxPct > 0,
      totalTaxAnnual,
      hasFedRefund: fedTaxAnnual < 0,
      hasNetTaxRefund: includeTax && taxMonthly < 0,
      combinedCostsMonthly,
      monthsPerYear,
      targetCostShare: params.targetCostShare,
      incomeNeededRoundTo: params.incomeNeededRoundTo,
      incomeNeededExact: roundHalfAway(incomeNeededExact),
      incomeNeeded,
      neededMultiple,
      costShareOfGross,
      daycarePctOfRent,
      columnTotal: grossMonthly,
      slabVisible: {
        tax: includeTax,
      },
      extraMeta: {
        targetCostSharePct: Math.round(params.targetCostShare * 100),
      },
    };
  },

  /**
   * General monthly budget subtraction model for future configs without progressive tax brackets.
   */
  'simple-budget': (clean, params) => {
    const monthsPerYear = params.monthsPerYear;
    const annualIncome = params.incomeIsAnnual
      ? Number(clean[params.incomeInputId] ?? 0)
      : Number(clean[params.incomeInputId] ?? 0) * monthsPerYear;
    const grossMonthly = roundHalfAway(annualIncome / monthsPerYear);
    const flatTaxRate = Number(params.flatTaxRate ?? 0);
    const includeTax = params.includeTaxInputId ? Boolean(clean[params.includeTaxInputId]) : flatTaxRate > 0;
    const tax = includeTax ? roundHalfAway(grossMonthly * flatTaxRate) : 0;

    const outputs = {
      basisMode: includeTax ? 'after-tax' : 'gross',
      includeTax,
      grossMonthly,
      takeHomeMonthly: grossMonthly - tax,
      tax,
      columnTotal: grossMonthly,
      slabVisible: { tax: includeTax && flatTaxRate > 0 },
    };

    let sumCosts = 0;
    for (const costId of params.costInputIds ?? []) {
      const val = roundHalfAway(Number(clean[costId] ?? 0));
      outputs[costId] = val;
      sumCosts += val;
    }

    const left = grossMonthly - tax - sumCosts;
    outputs.left = left;
    outputs.moneyLeft = left;
    outputs.combinedCostsMonthly = sumCosts;

    if (params.targetCostShare > 0) {
      const exact = sumCosts * (monthsPerYear / params.targetCostShare);
      outputs.incomeNeededExact = roundHalfAway(exact);
      outputs.incomeNeeded = roundToStep(exact, params.incomeNeededRoundTo ?? 100);
      outputs.neededMultiple = annualIncome > 0 ? outputs.incomeNeeded / annualIncome : null;
    }

    return outputs;
  },
};

/** Evaluate a calculator config against raw user input values. */
export const evaluateCalculator = (config, rawValues) => {
  const modelName = config?.formula?.model;
  const fn = MODELS[modelName];
  if (!fn) {
    throw new Error(`Unknown formula model "${modelName}". Supported: ${Object.keys(MODELS).join(', ')}`);
  }
  const validation = validateInputs(config, rawValues);
  const outputs = fn(validation.clean, config.formula.params);

  // Build ordered band specs from config.outputFields[]
  const bands = [];
  for (const field of config.outputFields ?? []) {
    const role = field['colour-role'] || field.colourRole || 'left';
    const isVisible = outputs.slabVisible?.[field.id] !== false;
    const rawValue = Number(outputs[field.id] ?? 0);
    bands.push({
      id: field.id,
      label: field.label,
      role,
      value: rawValue,
      visible: isVisible,
      negativeLabel: field.negativeLabel || null,
      refundLabel: field.refundLabel || null,
      detail: field.detail || null,
    });
  }

  return {
    ...validation,
    outputs,
    bands,
  };
};

/** Evaluate a specific preset city from config.cities[] using default non-city inputs (or optional overrides). */
export const evaluateCity = (config, cityId, baseOverrides = undefined) => {
  if (!Array.isArray(config?.cities)) return null;
  const city = config.cities.find((c) => c.id === cityId);
  if (!city) return null;
  const defaults = {};
  for (const def of config.inputs ?? []) {
    defaults[def.id] = def.default;
  }
  const merged = applyQuickFill(config, { ...defaults, ...(baseOverrides ?? {}) }, city);
  return {
    city,
    result: evaluateCalculator(config, merged),
  };
};

/** Return all preset cities evaluated at their video baseline (respecting tax basis), sorted highest moneyLeft first. */
export const rankCities = (config, includeTax) => {
  if (!Array.isArray(config?.cities) || config.cities.length === 0) return [];
  const taxInputId = config.formula?.params?.inputMap?.includeTax || config.formula?.params?.includeTaxInputId;
  const overrides = taxInputId ? { [taxInputId]: includeTax } : undefined;
  const rows = [];
  for (const city of config.cities) {
    const ev = evaluateCity(config, city.id, overrides);
    if (ev) {
      rows.push({
        id: city.id,
        name: city.name,
        moneyLeft: ev.result.outputs.moneyLeft,
        incomeNeeded: ev.result.outputs.incomeNeeded ?? null,
        outputs: ev.result.outputs,
        city,
      });
    }
  }
  rows.sort((a, b) => (b.moneyLeft - a.moneyLeft) || a.name.localeCompare(b.name));
  return rows;
};

/** Compute ranking position among config.cities[] (how many preset cities have LESS primary money left). */
export const countCitiesBelow = (config, primaryValue, includeTax) => {
  const rows = rankCities(config, includeTax);
  if (rows.length === 0) return null;
  let fewer = 0;
  for (const row of rows) {
    if (row.moneyLeft < primaryValue) fewer += 1;
  }
  return { fewer, total: rows.length };
};

/** Format a percentage number concisely (e.g. 5 -> "5", 5.5 -> "5.5", 7.65 -> "7.65"). */
export const formatRatePct = (n) => {
  if (!Number.isFinite(n)) return '0';
  return Number(n.toFixed(2)).toString();
};

/** Read a field's `colour-role` safely (supports both hyphenated schema key and camelCase). */
export const getColourRole = (field) => field?.['colour-role'] || field?.colourRole || 'left';
