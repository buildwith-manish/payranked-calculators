/**
 * Generic, config-driven calculator page renderer.
 * Renders header, optional 3-way location control (preset quick-fill / custom city name / raw numbers),
 * free-form inputs, live result well with lit slab column + digit rollers, share panel, and footer.
 * ZERO video-specific data, city lists, or formulas live here.
 */
import {
  applyQuickFill,
  countCitiesBelow,
  evaluateCalculator,
  evaluateCity,
  formatPlainNumber,
  formatUsd,
  getDefaultValues,
  matchesQuickFill,
  parseNumericInput,
  roundHalfAway,
} from './engine.js';
import { DigitRoller, SlabColumn } from './slab.js';
import { buildShareText, resolveLocation, wireCopyButton } from './share.js';
import { prefersReducedMotion } from './tokens.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

const createSvgIcon = (paths, cls = '') => {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.1');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  if (cls) svg.setAttribute('class', cls);
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
};

/** Load config.json cleanly from root-absolute or relative fallback path. */
const loadConfig = async (configUrl) => {
  const candidates = [configUrl, './config.json'].filter(Boolean);
  let lastErr = null;
  for (const url of candidates) {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (res.ok) return await res.json();
      lastErr = new Error(`HTTP ${res.status} for ${url}`);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Could not load calculator configuration.');
};

const formatDisplayInput = (def, val) => {
  if (typeof val === 'string') return val;
  if (typeof val === 'number' && Number.isFinite(val)) return formatPlainNumber(val);
  return '';
};

/** Render and wire a complete calculator page from one config object. */
export const renderCalculator = (root, config) => {
  document.title = `${config.title} — PayRanked Calculators`;
  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc && config.hookLine) {
    metaDesc.setAttribute('content', config.hookLine);
  }

  const hasCities = Array.isArray(config.cities) && config.cities.length > 0;
  const allowCustomCity = config.allowCustomCity !== false;
  const showLocationBox = hasCities || allowCustomCity;

  const initialCityId = hasCities && config.defaultCityId && config.cities.some((c) => c.id === config.defaultCityId)
    ? config.defaultCityId
    : '';

  const state = {
    rawValues: getDefaultValues(config),
    location: {
      mode: initialCityId ? 'preset' : 'none', // 'preset' | 'custom' | 'none'
      cityId: initialCityId,
      customCity: '',
      edited: false,
    },
    latestEval: null,
    latestShareText: '',
  };

  // Preserve string display for number/stepper fields
  for (const def of config.inputs) {
    if (def.type === 'number' || def.type === 'stepper') {
      state.rawValues[def.id] = formatDisplayInput(def, state.rawValues[def.id]);
    }
  }

  root.innerHTML = '';
  const shell = document.createElement('div');
  shell.className = 'app-shell';

  // Skip link
  const skip = document.createElement('a');
  skip.className = 'skip-link';
  skip.href = '#calculator-main';
  skip.textContent = 'Skip to calculator';
  shell.appendChild(skip);

  // ---------- Header ----------
  const header = document.createElement('header');
  header.style.display = 'flex';
  header.style.flexDirection = 'column';
  header.style.gap = 'clamp(0.9rem, 2vw, 1.35rem)';

  const topbar = document.createElement('div');
  topbar.className = 'site-topbar';

  const brand = document.createElement('a');
  brand.className = 'brand-link';
  brand.href = '/';
  brand.setAttribute('aria-label', 'PayRanked Calculators home');
  const mark = document.createElement('span');
  mark.className = 'brand-mark';
  mark.setAttribute('aria-hidden', 'true');
  mark.innerHTML = '<span></span><span></span><span></span>';
  const wordmark = document.createElement('span');
  wordmark.textContent = 'PayRanked';
  brand.append(mark, wordmark);

  const nav = document.createElement('nav');
  nav.className = 'topbar-nav';
  nav.setAttribute('aria-label', 'Site navigation');

  const hubLink = document.createElement('a');
  hubLink.className = 'nav-pill';
  hubLink.href = '/';
  hubLink.textContent = '\u2190 All calculators';
  nav.appendChild(hubLink);

  if (typeof config.videoUrl === 'string' && /^https?:\/\//i.test(config.videoUrl.trim())) {
    const vidLink = document.createElement('a');
    vidLink.className = 'nav-pill';
    vidLink.href = config.videoUrl.trim();
    vidLink.target = '_blank';
    vidLink.rel = 'noopener noreferrer';
    vidLink.textContent = 'Watch video \u2197';
    nav.appendChild(vidLink);
  }

  topbar.append(brand, nav);

  const heroHeader = document.createElement('div');
  heroHeader.className = 'hero-header';

  if (config.eyebrow) {
    const eyebrow = document.createElement('p');
    eyebrow.className = 'eyebrow';
    eyebrow.innerHTML = '<span class="eyebrow-dot" aria-hidden="true"></span>';
    eyebrow.append(document.createTextNode(config.eyebrow));
    heroHeader.appendChild(eyebrow);
  }

  const h1 = document.createElement('h1');
  h1.className = 'page-title';
  h1.textContent = config.title;

  const hook = document.createElement('p');
  hook.className = 'hook-line';
  hook.textContent = config.hookLine;

  heroHeader.append(h1, hook);
  header.append(topbar, heroHeader);
  shell.appendChild(header);

  // ---------- Main Grid ----------
  const main = document.createElement('main');
  main.id = 'calculator-main';
  main.className = 'calc-grid';

  // --- Left: Inputs Panel ---
  const inputPanel = document.createElement('section');
  inputPanel.className = 'panel inputs-stack';
  inputPanel.setAttribute('aria-labelledby', 'inputs-heading');

  const inputsHead = document.createElement('div');
  const inputsTitle = document.createElement('h2');
  inputsTitle.id = 'inputs-heading';
  inputsTitle.className = 'panel-heading';
  inputsTitle.textContent = 'Your numbers';
  const inputsSub = document.createElement('p');
  inputsSub.className = 'panel-sub';
  inputsSub.textContent = hasCities
    ? 'Type any numbers freely, or quick-fill from the video.'
    : 'Type your own numbers below to calculate live.';
  inputsHead.append(inputsTitle, inputsSub);
  inputPanel.appendChild(inputsHead);

  // Optional 3-way Location / Preset control
  const locationRefs = {
    pills: {},
    selectEl: null,
    customWrap: null,
    customInput: null,
    clearCustomBtn: null,
    selectWrap: null,
    noteEl: null,
  };

  if (showLocationBox) {
    const locBox = document.createElement('div');
    locBox.className = 'location-box';
    locBox.setAttribute('role', 'region');
    locBox.setAttribute('aria-label', 'Optional city label or quick-fill');

    const locHead = document.createElement('div');
    locHead.className = 'location-header';
    const locTitle = document.createElement('p');
    locTitle.className = 'location-title';
    locTitle.textContent = 'City (optional)';
    locHead.appendChild(locTitle);
    locBox.appendChild(locHead);

    // 3-way mode pills: Video cities | Your city | No city
    const pillsRow = document.createElement('div');
    pillsRow.className = 'mode-pills';
    pillsRow.setAttribute('role', 'group');
    pillsRow.setAttribute('aria-label', 'Choose how to label your numbers');

    const modes = [];
    if (hasCities) modes.push({ id: 'preset', label: 'Video cities' });
    if (allowCustomCity) modes.push({ id: 'custom', label: 'Your city' });
    modes.push({ id: 'none', label: 'No city' });

    if (modes.length < 3) {
      pillsRow.style.gridTemplateColumns = `repeat(${modes.length}, minmax(0, 1fr))`;
    }

    for (const m of modes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mode-pill';
      btn.dataset.mode = m.id;
      btn.textContent = m.label;
      btn.setAttribute('aria-pressed', String(state.location.mode === m.id));
      btn.addEventListener('click', () => {
        if (m.id === 'preset' && hasCities) {
          const targetId = state.location.cityId || config.defaultCityId || config.cities[0].id;
          applyPresetCity(targetId);
          locationRefs.selectEl?.focus();
        } else if (m.id === 'custom' && allowCustomCity) {
          state.location.mode = 'custom';
          state.location.cityId = '';
          state.location.edited = true;
          if (locationRefs.selectEl) locationRefs.selectEl.value = '';
          syncLocationUi();
          recompute();
          locationRefs.customInput?.focus();
        } else {
          state.location.mode = 'none';
          state.location.cityId = '';
          state.location.customCity = '';
          state.location.edited = true;
          if (locationRefs.selectEl) locationRefs.selectEl.value = '';
          if (locationRefs.customInput) locationRefs.customInput.value = '';
          syncLocationUi();
          recompute();
        }
      });
      pillsRow.appendChild(btn);
      locationRefs.pills[m.id] = btn;
    }
    locBox.appendChild(pillsRow);

    // 1) Quick-fill dropdown (from config.cities[])
    if (hasCities) {
      const selectGroup = document.createElement('div');
      selectGroup.className = 'field-group';

      const sLabel = document.createElement('label');
      sLabel.className = 'field-label';
      sLabel.htmlFor = 'quick-fill-city';
      sLabel.textContent = config.quickFillLabel || 'Quick-fill from preset list';

      const sWrap = document.createElement('div');
      sWrap.className = 'select-wrap';

      const select = document.createElement('select');
      select.id = 'quick-fill-city';
      select.className = 'field-select';

      const blankOpt = document.createElement('option');
      blankOpt.value = '';
      blankOpt.textContent = '\u2014 Choose a city to pre-fill \u2014';
      select.appendChild(blankOpt);

      for (const city of config.cities) {
        const opt = document.createElement('option');
        opt.value = city.id;
        opt.textContent = city.name;
        select.appendChild(opt);
      }
      select.value = state.location.cityId;

      select.addEventListener('change', () => {
        if (select.value) {
          applyPresetCity(select.value);
        } else {
          state.location.cityId = '';
          state.location.mode = state.location.customCity.trim() ? 'custom' : 'none';
          state.location.edited = true;
          syncLocationUi();
          recompute();
        }
      });

      const chevron = createSvgIcon(['M6 9l6 6 6-6'], 'select-chevron');
      sWrap.append(select, chevron);
      selectGroup.append(sLabel, sWrap);
      locBox.appendChild(selectGroup);
      locationRefs.selectEl = select;
      locationRefs.selectWrap = selectGroup;
    }

    // 2) Free-text "Add your own city" (cosmetic label only — ZERO API lookup!)
    if (allowCustomCity) {
      const customGroup = document.createElement('div');
      customGroup.className = 'field-group';

      const cLabel = document.createElement('label');
      cLabel.className = 'field-label';
      cLabel.htmlFor = 'custom-city-name';
      cLabel.textContent = 'Add your own city';

      const cWell = document.createElement('div');
      cWell.className = 'input-well';

      const cInput = document.createElement('input');
      cInput.id = 'custom-city-name';
      cInput.type = 'text';
      cInput.maxLength = 60;
      cInput.autocomplete = 'address-level2';
      cInput.className = 'field-input field-input--text';
      cInput.placeholder = config.customCityLabel || 'Or enter your own city';
      cInput.setAttribute('aria-describedby', 'location-helper-note');

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'clear-inline-btn';
      clearBtn.setAttribute('aria-label', 'Clear custom city name');
      clearBtn.textContent = '\u00D7';
      clearBtn.hidden = true;

      cInput.addEventListener('input', () => {
        state.location.customCity = cInput.value;
        if (cInput.value.trim().length > 0) {
          state.location.mode = 'custom';
          state.location.cityId = '';
          state.location.edited = true;
          if (locationRefs.selectEl) locationRefs.selectEl.value = '';
        } else if (state.location.mode === 'custom') {
          state.location.mode = 'custom';
        }
        syncLocationUi();
        recompute();
      });

      clearBtn.addEventListener('click', () => {
        cInput.value = '';
        state.location.customCity = '';
        state.location.mode = 'none';
        state.location.cityId = '';
        syncLocationUi();
        recompute();
        cInput.focus();
      });

      cWell.append(cInput, clearBtn);
      customGroup.append(cLabel, cWell);
      locBox.appendChild(customGroup);
      locationRefs.customWrap = customGroup;
      locationRefs.customInput = cInput;
      locationRefs.clearCustomBtn = clearBtn;
    }

    const noteEl = document.createElement('p');
    noteEl.id = 'location-helper-note';
    noteEl.className = 'location-note';
    locBox.appendChild(noteEl);
    locationRefs.noteEl = noteEl;

    inputPanel.appendChild(locBox);
  }

  // Generic config.inputs[] fields
  const fieldsGrid = document.createElement('div');
  fieldsGrid.className = 'fields-grid';
  const fieldControls = new Map();

  for (const def of config.inputs) {
    const group = document.createElement('div');
    group.className = 'field-group';
    if (def.type === 'toggle' || def.fullWidth) {
      group.classList.add('field-group--wide');
    }

    const inputId = `calc-input-${def.id}`;
    const hintId = `calc-hint-${def.id}`;
    const errId = `calc-err-${def.id}`;

    const labelRow = document.createElement('div');
    labelRow.className = 'field-label-row';

    if (def.type === 'toggle') {
      const label = document.createElement('span');
      label.id = `${inputId}-label`;
      label.className = 'field-label';
      label.textContent = def.label;
      labelRow.appendChild(label);
    } else {
      const label = document.createElement('label');
      label.className = 'field-label';
      label.htmlFor = inputId;
      label.textContent = def.label;
      labelRow.appendChild(label);
    }

    const editedChip = document.createElement('span');
    editedChip.className = 'field-chip';
    editedChip.textContent = 'Edited';
    editedChip.hidden = true;
    labelRow.appendChild(editedChip);

    group.appendChild(labelRow);

    const errEl = document.createElement('p');
    errEl.id = errId;
    errEl.className = 'field-error';
    errEl.setAttribute('role', 'alert');
    errEl.setAttribute('aria-live', 'polite');

    const describedBy = [def.hint ? hintId : '', errId].filter(Boolean).join(' ');

    if (def.type === 'number') {
      const well = document.createElement('div');
      well.className = 'input-well';

      if (def.prefix) {
        const pre = document.createElement('span');
        pre.className = 'input-affix';
        pre.setAttribute('aria-hidden', 'true');
        pre.textContent = def.prefix;
        well.appendChild(pre);
      }

      const input = document.createElement('input');
      input.id = inputId;
      input.name = def.id;
      input.type = 'text';
      input.setAttribute('inputmode', 'decimal');
      input.setAttribute('autocomplete', 'off');
      input.setAttribute('spellcheck', 'false');
      input.className = 'field-input tnum';
      input.value = state.rawValues[def.id];
      input.setAttribute('aria-describedby', describedBy);

      input.addEventListener('input', () => {
        state.rawValues[def.id] = input.value;
        recompute();
      });

      input.addEventListener('blur', () => {
        const parsed = parseNumericInput(input.value);
        if (parsed.ok) {
          const formatted = formatPlainNumber(parsed.value);
          input.value = formatted;
          state.rawValues[def.id] = formatted;
        }
      });

      input.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          const parsed = parseNumericInput(input.value);
          if (!parsed.ok) return;
          e.preventDefault();
          const delta = (def.step || 100) * (e.key === 'ArrowUp' ? 1 : -1);
          const next = Math.max(def.min ?? -Infinity, Math.min(def.max ?? Infinity, parsed.value + delta));
          const formatted = formatPlainNumber(next);
          input.value = formatted;
          state.rawValues[def.id] = formatted;
          recompute();
        }
      });

      well.appendChild(input);

      if (def.suffix) {
        const suf = document.createElement('span');
        suf.className = 'input-affix';
        suf.setAttribute('aria-hidden', 'true');
        suf.textContent = def.suffix;
        well.appendChild(suf);
      }

      group.appendChild(well);
      fieldControls.set(def.id, { def, input, well, errEl, editedChip });
    } else if (def.type === 'stepper') {
      const well = document.createElement('div');
      well.className = 'stepper-well';

      const decBtn = document.createElement('button');
      decBtn.type = 'button';
      decBtn.className = 'stepper-btn';
      decBtn.textContent = '\u2212';
      decBtn.setAttribute('aria-label', `Decrease ${def.label}`);

      const input = document.createElement('input');
      input.id = inputId;
      input.name = def.id;
      input.type = 'text';
      input.setAttribute('inputmode', 'numeric');
      input.setAttribute('autocomplete', 'off');
      input.className = 'stepper-input tnum';
      input.value = state.rawValues[def.id];
      input.setAttribute('aria-describedby', describedBy);

      const incBtn = document.createElement('button');
      incBtn.type = 'button';
      incBtn.className = 'stepper-btn';
      incBtn.textContent = '+';
      incBtn.setAttribute('aria-label', `Increase ${def.label}`);

      const stepBy = (dir) => {
        const parsed = parseNumericInput(input.value);
        const base = parsed.ok ? roundHalfAway(parsed.value) : Number(def.default ?? 0);
        const step = Number(def.step ?? 1);
        const next = Math.max(def.min ?? 0, Math.min(def.max ?? 99, base + dir * step));
        input.value = String(next);
        state.rawValues[def.id] = String(next);
        recompute();
      };

      decBtn.addEventListener('click', () => stepBy(-1));
      incBtn.addEventListener('click', () => stepBy(1));
      input.addEventListener('input', () => {
        state.rawValues[def.id] = input.value;
        recompute();
      });
      input.addEventListener('blur', () => {
        const parsed = parseNumericInput(input.value);
        if (parsed.ok) {
          const rounded = roundHalfAway(parsed.value);
          input.value = String(rounded);
          state.rawValues[def.id] = String(rounded);
        }
      });

      well.append(decBtn, input, incBtn);
      group.appendChild(well);
      fieldControls.set(def.id, { def, input, well, decBtn, incBtn, errEl, editedChip });
    } else if (def.type === 'toggle') {
      const tGroup = document.createElement('div');
      tGroup.className = 'toggle-group';
      tGroup.setAttribute('role', 'group');
      tGroup.setAttribute('aria-labelledby', `${inputId}-label`);
      if (describedBy) tGroup.setAttribute('aria-describedby', describedBy);

      const onBtn = document.createElement('button');
      onBtn.type = 'button';
      onBtn.className = 'toggle-btn';
      onBtn.textContent = def.onLabel || 'On';

      const offBtn = document.createElement('button');
      offBtn.type = 'button';
      offBtn.className = 'toggle-btn';
      offBtn.textContent = def.offLabel || 'Off';

      const setToggle = (val) => {
        state.rawValues[def.id] = val;
        onBtn.setAttribute('aria-pressed', String(val));
        offBtn.setAttribute('aria-pressed', String(!val));
        recompute();
      };

      onBtn.setAttribute('aria-pressed', String(Boolean(state.rawValues[def.id])));
      offBtn.setAttribute('aria-pressed', String(!state.rawValues[def.id]));
      onBtn.addEventListener('click', () => setToggle(true));
      offBtn.addEventListener('click', () => setToggle(false));

      tGroup.append(onBtn, offBtn);
      group.appendChild(tGroup);
      fieldControls.set(def.id, { def, onBtn, offBtn, errEl, editedChip });
    }

    group.appendChild(errEl);

    if (def.hint) {
      const hint = document.createElement('p');
      hint.id = hintId;
      hint.className = 'field-hint';
      hint.textContent = def.hint;
      group.appendChild(hint);
    }

    fieldsGrid.appendChild(group);
  }

  inputPanel.appendChild(fieldsGrid);

  // --- Right: Result & Share Stack ---
  const resultsStack = document.createElement('div');
  resultsStack.className = 'results-stack';

  // Result card
  const resultPanel = document.createElement('section');
  resultPanel.className = 'panel';
  resultPanel.setAttribute('aria-labelledby', 'result-location-heading');

  const ctxBar = document.createElement('div');
  ctxBar.className = 'result-context-bar';

  const locHeading = document.createElement('h2');
  locHeading.id = 'result-location-heading';
  locHeading.className = 'result-location-heading';

  const ctxActions = document.createElement('div');
  ctxActions.className = 'result-context-actions';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'reset-btn';
  resetBtn.textContent = 'Reset preset';
  resetBtn.hidden = true;
  resetBtn.addEventListener('click', () => {
    if (state.location.cityId) applyPresetCity(state.location.cityId);
  });
  ctxActions.appendChild(resetBtn);
  ctxBar.append(locHeading, ctxActions);
  resultPanel.appendChild(ctxBar);

  const presetNoteBanner = document.createElement('div');
  presetNoteBanner.className = 'preset-note-banner';
  presetNoteBanner.hidden = true;
  resultPanel.appendChild(presetNoteBanner);

  // Hero focal numeral readout
  const heroReadout = document.createElement('div');
  heroReadout.className = 'hero-readout';
  heroReadout.setAttribute('aria-live', 'polite');

  const heroNumWrap = document.createElement('div');
  heroNumWrap.className = 'hero-numeral-wrap';
  const heroNumEl = document.createElement('div');
  heroNumEl.className = 'hero-numeral';
  heroNumWrap.appendChild(heroNumEl);

  const triggerSweep = () => {
    if (prefersReducedMotion()) return;
    heroReadout.classList.remove('is-sweeping');
    void heroReadout.offsetWidth;
    heroReadout.classList.add('is-sweeping');
  };

  const heroRoller = new DigitRoller(heroNumEl, {
    prefix: config.primaryResult?.prefix ?? '$',
    suffix: '',
    durationMs: 560,
    initial: 0,
    onSettle: triggerSweep,
  });

  const heroCaption = document.createElement('p');
  heroCaption.className = 'hero-caption';

  const heroChips = document.createElement('div');
  heroChips.className = 'hero-chips';

  heroReadout.append(heroNumWrap, heroCaption, heroChips);
  resultPanel.appendChild(heroReadout);

  // Stacked Lit Slab visualization
  const slabContainer = document.createElement('div');
  const slab = new SlabColumn(slabContainer, config.outputFields);
  resultPanel.appendChild(slabContainer);

  // Optional Headline Secondary Metric (e.g., Income Needed at 50% of gross pay)
  let headlineRefs = null;
  if (config.headlineMetric) {
    const hm = config.headlineMetric;
    const hmBox = document.createElement('div');
    hmBox.className = 'headline-metric';

    const copy = document.createElement('div');
    copy.className = 'headline-metric-copy';

    const top = document.createElement('div');
    top.className = 'headline-metric-top';

    const label = document.createElement('span');
    label.className = 'headline-metric-label';
    label.textContent = hm.label;
    top.appendChild(label);

    if (hm.basisBadge) {
      const badge = document.createElement('span');
      badge.className = 'basis-badge';
      badge.textContent = hm.basisBadge;
      top.appendChild(badge);
    }

    const sub = document.createElement('p');
    sub.className = 'headline-metric-sub';
    sub.textContent = hm.sublabel || '';

    copy.append(top, sub);

    const valWrap = document.createElement('div');
    valWrap.className = 'headline-metric-value-wrap';

    const valEl = document.createElement('div');
    valEl.className = 'headline-metric-value';
    const hmRoller = new DigitRoller(valEl, {
      prefix: '$',
      suffix: hm.suffix || '/yr',
      durationMs: 520,
      initial: 0,
    });

    const ratioEl = document.createElement('div');
    ratioEl.className = 'headline-metric-ratio tnum';

    valWrap.append(valEl, ratioEl);
    hmBox.append(copy, valWrap);
    resultPanel.appendChild(hmBox);
    headlineRefs = { hm, roller: hmRoller, ratioEl };
  }

  // Tax breakdown, refund note, and optional comparison line
  const metaNotes = document.createElement('div');
  metaNotes.className = 'meta-notes';

  const taxSummaryLine = document.createElement('p');
  taxSummaryLine.className = 'meta-line tnum';
  taxSummaryLine.hidden = true;

  const refundLine = document.createElement('p');
  refundLine.className = 'meta-line meta-line--refund tnum';
  refundLine.hidden = true;

  const compareLine = document.createElement('p');
  compareLine.className = 'meta-line tnum';
  compareLine.hidden = true;

  metaNotes.append(taxSummaryLine, refundLine, compareLine);
  resultPanel.appendChild(metaNotes);

  if (config.assumptionsNote) {
    const aNote = document.createElement('p');
    aNote.className = 'assumptions-line';
    aNote.textContent = config.assumptionsNote;
    resultPanel.appendChild(aNote);
  }

  resultsStack.appendChild(resultPanel);

  // --- Share Panel (Step 3) ---
  const sharePanel = document.createElement('section');
  sharePanel.className = 'panel share-panel';
  sharePanel.setAttribute('aria-labelledby', 'share-heading');

  const shareHead = document.createElement('div');
  shareHead.className = 'share-head';
  const shareTitleWrap = document.createElement('div');
  const shareTitle = document.createElement('h2');
  shareTitle.id = 'share-heading';
  shareTitle.className = 'panel-heading';
  shareTitle.textContent = 'Share your result';
  const shareSub = document.createElement('p');
  shareSub.className = 'panel-sub';
  shareSub.textContent = 'Plain text, ready to drop in the comments.';
  shareTitleWrap.append(shareTitle, shareSub);

  const shareCharsEl = document.createElement('span');
  shareCharsEl.className = 'share-chars tnum';

  shareHead.append(shareTitleWrap, shareCharsEl);

  const sharePreview = document.createElement('p');
  sharePreview.className = 'share-preview';
  sharePreview.id = 'share-result-text';
  sharePreview.setAttribute('tabindex', '0');
  sharePreview.setAttribute('aria-label', 'Shareable plain-text result summary');

  const shareActions = document.createElement('div');
  shareActions.className = 'share-actions';

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.id = 'copy-result-btn';
  copyBtn.className = 'copy-btn';
  copyBtn.dataset.copyState = 'idle';

  const iconCopy = createSvgIcon(
    ['M9 9h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V11a2 2 0 0 1 2-2z', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'],
    'icon-copy',
  );
  const iconCheck = createSvgIcon(['M20 6L9 17l-5-5'], 'icon-check');
  const copyLabel = document.createElement('span');
  copyLabel.dataset.copyLabel = 'true';
  copyLabel.textContent = 'Copy';
  copyBtn.append(iconCopy, iconCheck, copyLabel);

  const sharePrivacy = document.createElement('p');
  sharePrivacy.className = 'share-privacy';
  sharePrivacy.textContent = 'Runs in your browser only. Nothing is sent or stored.';

  const copyStatusSr = document.createElement('span');
  copyStatusSr.className = 'sr-only';
  copyStatusSr.setAttribute('role', 'status');
  copyStatusSr.setAttribute('aria-live', 'polite');

  shareActions.append(copyBtn, sharePrivacy);
  sharePanel.append(shareHead, sharePreview, shareActions, copyStatusSr);
  resultsStack.appendChild(sharePanel);

  wireCopyButton(copyBtn, () => state.latestShareText, copyStatusSr, { durationMs: 2000 });

  main.append(inputPanel, resultsStack);
  shell.appendChild(main);

  // ---------- Footer ----------
  const footer = document.createElement('footer');
  footer.className = 'site-footer';

  if (Array.isArray(config.sources) && config.sources.length > 0) {
    const srcWrap = document.createElement('div');
    const srcHead = document.createElement('h2');
    srcHead.className = 'sources-heading';
    srcHead.textContent = 'Sources';

    const srcList = document.createElement('ul');
    srcList.className = 'sources-list';
    for (const src of config.sources) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = src.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = src.name;
      li.appendChild(a);
      if (src.note) {
        li.append(document.createTextNode(` \u2014 ${src.note}`));
      }
      srcList.appendChild(li);
    }
    srcWrap.append(srcHead, srcList);
    footer.appendChild(srcWrap);
  }

  const footBottom = document.createElement('div');
  footBottom.className = 'footer-bottom';

  const footMeta = document.createElement('div');
  footMeta.className = 'footer-meta';
  const metaParts = [
    `Formula ${config.formulaVersion}`,
    `As of ${config.asOfDate}`,
    config.disclaimer || '',
  ].filter(Boolean);
  metaParts.forEach((txt, i) => {
    if (i > 0) {
      const sep = document.createElement('span');
      sep.className = 'footer-sep';
      sep.setAttribute('aria-hidden', 'true');
      sep.textContent = '\u00B7';
      footMeta.appendChild(sep);
    }
    const span = document.createElement('span');
    span.textContent = txt;
    footMeta.appendChild(span);
  });

  const footHubLink = document.createElement('a');
  footHubLink.href = '/';
  footHubLink.textContent = '\u2190 All PayRanked calculators';

  footBottom.append(footMeta, footHubLink);
  footer.appendChild(footBottom);
  shell.appendChild(footer);

  root.appendChild(shell);

  // ---------- Helpers ----------
  function syncLocationUi() {
    if (!showLocationBox) return;
    for (const [mId, btn] of Object.entries(locationRefs.pills)) {
      btn.setAttribute('aria-pressed', String(state.location.mode === mId));
    }
    if (locationRefs.selectWrap) {
      locationRefs.selectWrap.hidden = state.location.mode !== 'preset';
    }
    if (locationRefs.customWrap) {
      locationRefs.customWrap.hidden = state.location.mode !== 'custom';
    }
    if (locationRefs.clearCustomBtn) {
      locationRefs.clearCustomBtn.hidden = state.location.customCity.length === 0;
    }
    if (locationRefs.noteEl) {
      if (state.location.mode === 'preset') {
        locationRefs.noteEl.textContent = 'Pre-fills the video\u2019s city numbers. Every field below stays editable.';
      } else if (state.location.mode === 'custom') {
        locationRefs.noteEl.textContent = 'Label only \u2014 never looked up online. Enter your own numbers below.';
      } else {
        locationRefs.noteEl.textContent = 'Using raw numbers only, with no city name in your share text.';
      }
    }
  }

  function applyPresetCity(cityId) {
    if (!hasCities) return;
    const city = config.cities.find((c) => c.id === cityId);
    if (!city) return;
    const updated = applyQuickFill(config, state.rawValues, city);
    for (const def of config.inputs) {
      if (def.quickFillSource && Object.prototype.hasOwnProperty.call(city, def.quickFillSource)) {
        const formatted = formatDisplayInput(def, updated[def.id]);
        state.rawValues[def.id] = formatted;
        const ctrl = fieldControls.get(def.id);
        if (ctrl?.input) ctrl.input.value = formatted;
      }
    }
    state.location.mode = 'preset';
    state.location.cityId = city.id;
    state.location.customCity = '';
    state.location.edited = false;
    if (locationRefs.selectEl) locationRefs.selectEl.value = city.id;
    if (locationRefs.customInput) locationRefs.customInput.value = '';
    syncLocationUi();
    recompute();
  }

  function recompute() {
    const ev = evaluateCalculator(config, state.rawValues);
    state.latestEval = ev;
    const out = ev.outputs;

    // Check whether active preset still matches quick-fillable inputs
    const activePreset = state.location.mode === 'preset' && hasCities
      ? config.cities.find((c) => c.id === state.location.cityId)
      : null;

    if (activePreset) {
      state.location.edited = !matchesQuickFill(config, ev.clean, activePreset);
    }

    // Update field validation messages, stepper button limits & edited chips
    for (const def of config.inputs) {
      const ctrl = fieldControls.get(def.id);
      if (!ctrl) continue;
      const msg = ev.errors[def.id] || ev.warnings[def.id] || '';
      ctrl.errEl.textContent = msg;
      if (ctrl.well) {
        ctrl.well.dataset.invalid = ev.errors[def.id] ? 'true' : 'false';
      }
      if (ctrl.input) {
        ctrl.input.setAttribute('aria-invalid', ev.errors[def.id] ? 'true' : 'false');
      }
      if (def.type === 'stepper') {
        const currentVal = ev.clean[def.id];
        ctrl.decBtn.disabled = typeof def.min === 'number' && currentVal <= def.min;
        ctrl.incBtn.disabled = typeof def.max === 'number' && currentVal >= def.max;
      }
      if (def.quickFillSource && activePreset) {
        const isEdited = Math.abs(Number(ev.clean[def.id]) - Number(activePreset[def.quickFillSource])) > 1e-6;
        ctrl.editedChip.hidden = !isEdited;
      } else {
        ctrl.editedChip.hidden = true;
      }
    }

    // Update context heading & preset note
    const loc = resolveLocation(config, state.location);
    locHeading.textContent = loc.heading;
    resetBtn.hidden = !(activePreset && state.location.edited);

    if (activePreset && activePreset.note && !state.location.edited) {
      presetNoteBanner.hidden = false;
      presetNoteBanner.textContent = activePreset.note;
    } else {
      presetNoteBanner.hidden = true;
    }

    // Primary hero readout
    const primaryId = config.primaryResult?.id || 'moneyLeft';
    const primaryVal = roundHalfAway(Number(out[primaryId] ?? 0));
    const isNeg = primaryVal < 0;
    heroReadout.dataset.negative = isNeg ? 'true' : 'false';
    heroRoller.setTarget(primaryVal);
    heroCaption.textContent = isNeg
      ? (config.primaryResult?.negativeLabel || 'short a month')
      : (config.primaryResult?.label || 'left a month');

    // Inline deduction chips (matching video hook frame)
    heroChips.innerHTML = '';
    const deductedFields = ev.bands.filter((b) => b.role !== 'left' && b.visible);
    if (out.includeTax === false) {
      const preChip = document.createElement('span');
      preChip.className = 'hero-chip';
      preChip.textContent = 'Before tax';
      heroChips.appendChild(preChip);
    }
    for (const b of deductedFields) {
      const chip = document.createElement('span');
      chip.className = 'hero-chip';
      const sw = document.createElement('span');
      sw.className = `chip-swatch chip-swatch--${b.role}`;
      sw.setAttribute('aria-hidden', 'true');
      const txt = document.createElement('span');
      txt.append(document.createTextNode('After '));
      const colored = document.createElement('span');
      colored.className = `text-role--${b.role}`;
      colored.textContent = b.label.toLowerCase();
      txt.append(colored, document.createTextNode('.'));
      chip.append(sw, txt);
      heroChips.appendChild(chip);
    }

    // Lit Slab visualization
    slab.update(ev.bands, out);

    // Secondary headline metric (always gross-based for income-needed)
    if (headlineRefs) {
      const { hm, roller, ratioEl } = headlineRefs;
      const hmVal = Number(out[hm.id] ?? 0);
      roller.setTarget(hmVal);

      if (typeof out.neededMultiple === 'number' && Number.isFinite(out.neededMultiple) && hmVal > 0) {
        if (out.income >= hmVal) {
          ratioEl.textContent = `At or above target (${Math.round(out.costShareOfGross)}% of gross)`;
        } else {
          ratioEl.textContent = `${out.neededMultiple.toFixed(2)}\u00D7 entered income`;
        }
      } else if (hmVal === 0) {
        ratioEl.textContent = 'No housing or care costs entered';
      } else {
        ratioEl.textContent = 'Enter annual income to compare';
      }
    }

    // Annual federal + FICA summary line (only for progressive-tax models when after-tax is active)
    if (out.includeTax && typeof out.fedTaxAnnual === 'number' && typeof out.ficaAnnual === 'number') {
      taxSummaryLine.hidden = false;
      taxSummaryLine.innerHTML = '';
      const fedLabel = out.fedTaxAnnual < 0
        ? `${formatUsd(out.fedTaxAnnual)}/yr refund`
        : `${formatUsd(out.fedTaxAnnual)}/yr`;
      const parts = [
        ['Federal tax: ', fedLabel],
        ['Payroll (FICA): ', `${formatUsd(out.ficaAnnual)}/yr`],
        ['Take-home: ', `${formatUsd(out.takeHomeMonthly)}/mo`],
      ];
      parts.forEach(([k, v], i) => {
        if (i > 0) taxSummaryLine.append(document.createTextNode(' \u00B7 '));
        taxSummaryLine.append(document.createTextNode(k));
        const stEl = document.createElement('strong');
        stEl.textContent = v;
        taxSummaryLine.appendChild(stEl);
      });

      if (out.hasFedRefund) {
        refundLine.hidden = false;
        refundLine.textContent = `Negative federal tax is not an error: the child tax credit exceeds tax owed, returning an estimated ${formatUsd(Math.abs(out.fedTaxAnnual))}/yr when you file.`;
      } else {
        refundLine.hidden = true;
      }
    } else {
      taxSummaryLine.hidden = true;
      refundLine.hidden = true;
    }

    // Optional comparison line against comparisonCityId
    if (hasCities && config.comparisonCityId) {
      const taxKey = config.formula?.params?.inputMap?.includeTax || config.formula?.params?.includeTaxInputId;
      const overrides = taxKey ? { [taxKey]: out.includeTax } : undefined;
      const cmp = evaluateCity(config, config.comparisonCityId, overrides);
      if (cmp) {
        const cmpVal = cmp.result.outputs.moneyLeft;
        const diff = primaryVal - cmpVal;
        const rankInfo = countCitiesBelow(config, primaryVal, out.includeTax);
        let rankSuffix = '';
        if (rankInfo) {
          if (rankInfo.fewer === 0) {
            rankSuffix = ` Least money left vs. the ${rankInfo.total} video cities.`;
          } else if (rankInfo.fewer === rankInfo.total) {
            rankSuffix = ` More left than all ${rankInfo.total} video cities.`;
          } else {
            rankSuffix = ` More left than ${rankInfo.fewer} of the ${rankInfo.total} video cities.`;
          }
        }

        compareLine.hidden = false;
        compareLine.innerHTML = '';
        if (activePreset && !state.location.edited && activePreset.id === cmp.city.id) {
          const stronger = document.createElement('strong');
          stronger.textContent = `${cmp.city.name}`;
          compareLine.append(
            document.createTextNode('Video comparison baseline: '),
            stronger,
            document.createTextNode(` (${formatUsd(cmpVal)}/mo left).${rankSuffix}`),
          );
        } else if (diff === 0) {
          compareLine.textContent = `Matches ${cmp.city.name} (${formatUsd(cmpVal)}/mo left).${rankSuffix}`;
        } else {
          const stronger = document.createElement('strong');
          stronger.textContent = `${formatUsd(Math.abs(diff))}/mo ${diff > 0 ? 'more' : 'less'}`;
          compareLine.append(
            stronger,
            document.createTextNode(` left than ${cmp.city.name} (${formatUsd(cmpVal)}/mo).${rankSuffix}`),
          );
        }
      } else {
        compareLine.hidden = true;
      }
    } else {
      compareLine.hidden = true;
    }

    // Share text preview
    const shareText = buildShareText(config, ev, state.location);
    state.latestShareText = shareText;
    sharePreview.textContent = shareText;
    shareCharsEl.textContent = `${shareText.length} chars`;
  }

  syncLocationUi();
  recompute();
};

/** Entry point invoked by each thin calculator index.html. */
export const mountCalculator = async ({ configUrl, rootSelector = '#app' } = {}) => {
  const root = document.querySelector(rootSelector);
  if (!root) return;
  try {
    const config = await loadConfig(configUrl);
    renderCalculator(root, config);
  } catch (err) {
    root.innerHTML = `
      <div class="app-shell">
        <div class="panel status-panel" role="alert">
          <h1 class="panel-heading">Could not load this calculator</h1>
          <p class="panel-sub">${String(err?.message || err)}</p>
          <p class="panel-sub" style="margin-top:0.75rem"><a href="/">\u2190 Back to all calculators</a></p>
        </div>
      </div>
    `;
  }
};
