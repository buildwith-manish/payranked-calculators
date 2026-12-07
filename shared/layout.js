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
  formatRatePct,
  formatSignedUsd,
  formatUsd,
  getDefaultValues,
  matchesQuickFill,
  parseNumericInput,
  rankCities,
  roundHalfAway,
} from './engine.js';
import { DigitRoller, SlabColumn } from './slab.js';
import { buildShareText, resolveLocation, wireCopyAndOpenLink, wireCopyButton } from './share.js';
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

const formatCompactBound = (def, value) => {
  if (def.prefix === '$') {
    if (value >= 1000 && value % 1000 === 0) return `$${value / 1000}k`;
    if (value >= 1000) return `$${(value / 1000).toFixed(1)}k`;
    return `$${value}`;
  }
  if (def.suffix === '%') return `${formatRatePct(value)}%`;
  return `${def.prefix ?? ''}${formatPlainNumber(value)}${def.suffix ?? ''}`;
};

const isSafeHttpUrl = (val) => typeof val === 'string' && /^https?:\/\//i.test(val.trim());

const createPlayIcon = (cls = '') => {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  if (cls) svg.setAttribute('class', cls);
  const poly = document.createElementNS(SVG_NS, 'polygon');
  poly.setAttribute('points', '7,5 19,12 7,19');
  svg.appendChild(poly);
  return svg;
};

const updateSliderVisual = (slider, numericVal) => {
  const min = Number(slider.min);
  const max = Number(slider.max);
  const clamped = Math.max(min, Math.min(max, Number.isFinite(numericVal) ? numericVal : min));
  slider.value = String(clamped);
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0;
  slider.style.setProperty('--pct', `${pct.toFixed(2)}%`);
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

  const initialCompareId = hasCities
    ? (config.comparisonCityId && config.cities.some((c) => c.id === config.comparisonCityId)
      ? config.comparisonCityId
      : config.cities[0].id)
    : '';

  const state = {
    rawValues: getDefaultValues(config),
    location: {
      mode: initialCityId ? 'preset' : 'none', // 'preset' | 'custom' | 'none'
      cityId: initialCityId,
      customCity: '',
      edited: false,
    },
    compareCityId: initialCompareId,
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

  if (isSafeHttpUrl(config.videoUrl)) {
    const vidLink = document.createElement('a');
    vidLink.className = 'nav-pill nav-pill--video';
    vidLink.href = config.videoUrl.trim();
    vidLink.target = '_blank';
    vidLink.rel = 'noopener noreferrer';
    vidLink.append(createPlayIcon('nav-pill-icon'), document.createTextNode('Watch this video'));
    if (config.videoTitle) {
      vidLink.title = config.videoTitle;
    }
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

    const labelChips = document.createElement('span');
    labelChips.className = 'field-label-chips';

    if (def.badge) {
      const badge = document.createElement('span');
      badge.className = 'field-badge';
      badge.textContent = def.badge;
      labelChips.appendChild(badge);
    }

    const editedChip = document.createElement('span');
    editedChip.className = 'field-chip';
    editedChip.textContent = 'Edited';
    editedChip.hidden = true;
    labelChips.appendChild(editedChip);

    labelRow.appendChild(labelChips);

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

      let slider = null;
      if (def.slider && typeof def.slider === 'object') {
        const sMin = Number.isFinite(def.slider.min) ? def.slider.min : (def.min ?? 0);
        const sMax = Number.isFinite(def.slider.max) ? def.slider.max : (def.max ?? 100);
        const sStep = Number.isFinite(def.slider.step) ? def.slider.step : (def.step ?? 1);

        const sliderWrap = document.createElement('div');
        sliderWrap.className = 'field-slider-wrap';

        slider = document.createElement('input');
        slider.type = 'range';
        slider.id = `${inputId}-slider`;
        slider.className = 'field-slider';
        slider.min = String(sMin);
        slider.max = String(sMax);
        slider.step = String(sStep);
        slider.setAttribute('aria-label', `Adjust ${def.label}`);

        const initParsed = parseNumericInput(state.rawValues[def.id]);
        updateSliderVisual(slider, initParsed.ok ? initParsed.value : Number(def.default ?? sMin));

        slider.addEventListener('input', () => {
          const val = Number(slider.value);
          const formatted = formatPlainNumber(val);
          input.value = formatted;
          state.rawValues[def.id] = formatted;
          updateSliderVisual(slider, val);
          recompute();
        });

        const bounds = document.createElement('div');
        bounds.className = 'field-slider-bounds tnum';
        bounds.setAttribute('aria-hidden', 'true');
        const minSpan = document.createElement('span');
        minSpan.textContent = formatCompactBound(def, sMin);
        const maxSpan = document.createElement('span');
        maxSpan.textContent = sMax < (def.max ?? sMax)
          ? `${formatCompactBound(def, sMax)}+`
          : formatCompactBound(def, sMax);
        bounds.append(minSpan, maxSpan);

        sliderWrap.append(slider, bounds);
        group.appendChild(sliderWrap);
      }

      const dimNoteEl = def.dimWhenOff ? document.createElement('p') : null;
      if (dimNoteEl) {
        dimNoteEl.className = 'field-dim-note';
        dimNoteEl.textContent = def.dimNote || 'Not applied in current mode.';
        dimNoteEl.hidden = true;
        group.appendChild(dimNoteEl);
      }

      fieldControls.set(def.id, { def, group, input, well, slider, dimNoteEl, errEl, editedChip });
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
  resetBtn.textContent = 'Reset baseline';
  resetBtn.hidden = true;
  resetBtn.addEventListener('click', () => {
    if (state.location.cityId) applyPresetCity(state.location.cityId, { resetExtras: true });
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

  // Interactive city-vs-city comparison / relocation delta card (opt-in via config.allowCityCompare)
  let compareCardRefs = null;
  if (hasCities && config.allowCityCompare) {
    const cCard = document.createElement('div');
    cCard.className = 'compare-card';
    cCard.setAttribute('role', 'region');
    cCard.setAttribute('aria-label', 'Compare with a video city');

    const cHead = document.createElement('div');
    cHead.className = 'compare-head';

    const cLabel = document.createElement('label');
    cLabel.className = 'compare-label';
    cLabel.htmlFor = 'compare-city-select';
    cLabel.textContent = 'Compare with';

    const cSelectWrap = document.createElement('div');
    cSelectWrap.className = 'select-wrap compare-select-wrap';

    const cSelect = document.createElement('select');
    cSelect.id = 'compare-city-select';
    cSelect.className = 'field-select compare-select';
    for (const city of config.cities) {
      const opt = document.createElement('option');
      opt.value = city.id;
      opt.textContent = city.name;
      cSelect.appendChild(opt);
    }
    cSelect.value = state.compareCityId;
    cSelect.addEventListener('change', () => {
      state.compareCityId = cSelect.value;
      recompute();
    });

    cSelectWrap.append(cSelect, createSvgIcon(['M6 9l6 6 6-6'], 'select-chevron'));
    cHead.append(cLabel, cSelectWrap);

    const cBody = document.createElement('div');
    cBody.className = 'compare-body tnum';

    cCard.append(cHead, cBody);
    metaNotes.append(taxSummaryLine, refundLine, cCard);
    compareCardRefs = { card: cCard, select: cSelect, body: cBody };
  } else {
    metaNotes.append(taxSummaryLine, refundLine, compareLine);
  }
  resultPanel.appendChild(metaNotes);

  // Expandable "Show the math" live breakdown drawer (opt-in / default on for known models)
  let mathRefs = null;
  if (config.showMathBreakdown !== false) {
    const drawer = document.createElement('details');
    drawer.id = 'math-drawer';
    drawer.className = 'math-drawer';

    const summary = document.createElement('summary');
    summary.className = 'math-summary';

    const sumLeft = document.createElement('span');
    sumLeft.className = 'math-summary-title';
    sumLeft.append(document.createTextNode('Show the math'));
    if (config.formulaVersion) {
      const ver = document.createElement('span');
      ver.className = 'math-ver-badge';
      ver.textContent = config.formulaVersion;
      sumLeft.appendChild(ver);
    }

    const sumChevron = createSvgIcon(['M6 9l6 6 6-6'], 'math-chevron');
    summary.append(sumLeft, sumChevron);

    const body = document.createElement('div');
    body.className = 'math-body';

    const stepList = document.createElement('div');
    stepList.className = 'math-step-list tnum';
    body.appendChild(stepList);

    const foot = document.createElement('div');
    foot.className = 'math-foot';
    const roundNote = document.createElement('span');
    roundNote.textContent = 'Whole-dollar figures use round half away from zero to match the spreadsheet model.';
    foot.appendChild(roundNote);

    const methodUrl = isSafeHttpUrl(config.videoMethodologyUrl)
      ? config.videoMethodologyUrl.trim()
      : (isSafeHttpUrl(config.videoUrl) ? config.videoUrl.trim() : '');
    if (methodUrl) {
      const mLink = document.createElement('a');
      mLink.className = 'math-video-link';
      mLink.href = methodUrl;
      mLink.target = '_blank';
      mLink.rel = 'noopener noreferrer';
      mLink.textContent = isSafeHttpUrl(config.videoMethodologyUrl)
        ? 'Jump to methodology in video \u2197'
        : 'Watch video \u2197';
      foot.appendChild(mLink);
    }

    body.appendChild(foot);
    drawer.append(summary, body);
    resultPanel.appendChild(drawer);
    mathRefs = { drawer, stepList };
  }

  if (config.assumptionsNote) {
    const aNote = document.createElement('p');
    aNote.className = 'assumptions-line';
    aNote.textContent = config.assumptionsNote;
    resultPanel.appendChild(aNote);
  }

  resultsStack.appendChild(resultPanel);

  // --- Optional Live City Ranking Strip (Section 3, opt-in via config.showCityRanking) ---
  let rankRefs = null;
  if (hasCities && config.showCityRanking) {
    const rankPanel = document.createElement('section');
    rankPanel.className = 'panel rank-panel';
    rankPanel.setAttribute('aria-labelledby', 'rank-heading');

    const rankHead = document.createElement('div');
    rankHead.className = 'rank-head';

    const rankTitleWrap = document.createElement('div');
    const rankTitle = document.createElement('h2');
    rankTitle.id = 'rank-heading';
    rankTitle.className = 'panel-heading';
    rankTitle.textContent = `How you stack up (${config.cities.length} video cities)`;

    const rankSub = document.createElement('p');
    rankSub.className = 'panel-sub';
    rankSub.textContent = 'Most money left to least. Tap any city to quick-fill its numbers.';
    rankTitleWrap.append(rankTitle, rankSub);

    const rankBadge = document.createElement('span');
    rankBadge.className = 'basis-badge rank-basis-badge';

    rankHead.append(rankTitleWrap, rankBadge);

    const rankNote = document.createElement('p');
    rankNote.className = 'rank-baseline-note';
    rankNote.hidden = true;

    const rankList = document.createElement('div');
    rankList.className = 'rank-list';
    rankList.setAttribute('role', 'list');

    rankPanel.append(rankHead, rankNote, rankList);
    resultsStack.appendChild(rankPanel);
    rankRefs = { panel: rankPanel, badge: rankBadge, note: rankNote, list: rankList };
  }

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
  const resolvedCommentUrl = isSafeHttpUrl(config.commentUrl)
    ? config.commentUrl.trim()
    : (isSafeHttpUrl(config.videoUrl)
      ? (config.videoUrl.trim().includes('#') ? config.videoUrl.trim() : `${config.videoUrl.trim()}#comments`)
      : '');
  const hasCommentLink = Boolean(resolvedCommentUrl);
  const templateIncludesLink = /\{shareUrl\}|https?:\/\//i.test(String(config.resultShareTemplate || ''));

  const shareSub = document.createElement('p');
  shareSub.className = 'panel-sub';
  if (hasCommentLink) {
    shareSub.textContent = templateIncludesLink
      ? 'Tap once to copy and jump straight to the comment section — then paste.'
      : 'Plain text with no link inside (so YouTube won\u2019t filter your reply). Tap to copy and jump straight to the comments.';
  } else {
    shareSub.textContent = templateIncludesLink
      ? 'Plain text, ready to drop in the comments.'
      : 'Plain text with no link inside — ready to paste into the YouTube comments.';
  }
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

  const shareButtons = document.createElement('div');
  shareButtons.className = 'share-btn-row';

  const copyStatusSr = document.createElement('span');
  copyStatusSr.className = 'sr-only';
  copyStatusSr.setAttribute('role', 'status');
  copyStatusSr.setAttribute('aria-live', 'polite');

  if (hasCommentLink) {
    const commentLink = document.createElement('a');
    commentLink.id = 'comment-share-btn';
    commentLink.className = 'copy-btn comment-link-btn';
    commentLink.href = resolvedCommentUrl;
    commentLink.target = '_blank';
    commentLink.rel = 'noopener noreferrer';
    commentLink.dataset.copyState = 'idle';

    const iconMsg = createSvgIcon(
      ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'],
      'icon-copy',
    );
    const iconDone = createSvgIcon(['M20 6L9 17l-5-5'], 'icon-check');
    const cLabel = document.createElement('span');
    cLabel.dataset.copyLabel = 'true';
    cLabel.textContent = config.commentButtonLabel || 'Copy & open comments';
    const iconExt = createSvgIcon(['M7 17L17 7', 'M7 7h10v10'], 'icon-ext');
    commentLink.append(iconMsg, iconDone, cLabel, iconExt);

    wireCopyAndOpenLink(commentLink, () => state.latestShareText, copyStatusSr, { durationMs: 2600 });
    shareButtons.appendChild(commentLink);
  }

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.id = 'copy-result-btn';
  copyBtn.className = hasCommentLink ? 'copy-btn copy-btn--secondary' : 'copy-btn';
  copyBtn.dataset.copyState = 'idle';

  const iconCopy = createSvgIcon(
    ['M9 9h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V11a2 2 0 0 1 2-2z', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'],
    'icon-copy',
  );
  const iconCheck = createSvgIcon(['M20 6L9 17l-5-5'], 'icon-check');
  const copyLabel = document.createElement('span');
  copyLabel.dataset.copyLabel = 'true';
  copyLabel.textContent = hasCommentLink ? 'Copy only' : 'Copy comment';
  copyBtn.append(iconCopy, iconCheck, copyLabel);

  shareButtons.appendChild(copyBtn);

  const sharePrivacy = document.createElement('p');
  sharePrivacy.className = 'share-privacy';
  sharePrivacy.textContent = hasCommentLink
    ? 'Opens the video\u2019s comment section — YouTube doesn\u2019t allow auto-typing, so just tap Paste. Nothing is stored.'
    : 'Runs in your browser only. Nothing is sent or stored.';

  shareActions.append(shareButtons, sharePrivacy);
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

  const footLinks = document.createElement('div');
  footLinks.className = 'footer-links';

  if (isSafeHttpUrl(config.videoUrl)) {
    const footVidLink = document.createElement('a');
    footVidLink.href = config.videoUrl.trim();
    footVidLink.target = '_blank';
    footVidLink.rel = 'noopener noreferrer';
    footVidLink.textContent = config.videoTitle ? `Watch video: ${config.videoTitle} \u2197` : 'Watch source video \u2197';
    footLinks.appendChild(footVidLink);
  }

  const footHubLink = document.createElement('a');
  footHubLink.href = '/';
  footHubLink.textContent = '\u2190 All PayRanked calculators';
  footLinks.appendChild(footHubLink);

  footBottom.append(footMeta, footLinks);
  footer.appendChild(footBottom);
  shell.appendChild(footer);

  // ---------- Sticky Compact Result Bar (narrow/stacked viewports < 60rem) ----------
  const stickyBar = document.createElement('aside');
  stickyBar.id = 'sticky-result-bar';
  stickyBar.className = 'sticky-result-bar';
  stickyBar.dataset.visible = 'false';
  stickyBar.dataset.negative = 'false';
  stickyBar.setAttribute('aria-label', 'Live result summary');
  stickyBar.setAttribute('aria-hidden', 'true');

  const stickyCopy = document.createElement('div');
  stickyCopy.className = 'sticky-result-copy';

  const stickyLoc = document.createElement('span');
  stickyLoc.className = 'sticky-result-loc';

  const stickyVal = document.createElement('span');
  stickyVal.className = 'sticky-result-val tnum';

  stickyCopy.append(stickyLoc, stickyVal);

  const stickyJump = document.createElement('button');
  stickyJump.type = 'button';
  stickyJump.className = 'sticky-jump-btn';
  stickyJump.textContent = 'See slab \u2193';
  stickyJump.addEventListener('click', () => {
    resultPanel.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  });

  stickyBar.append(stickyCopy, stickyJump);
  shell.appendChild(stickyBar);

  root.appendChild(shell);

  // Wire IntersectionObserver so sticky pill appears ONLY when hero readout leaves viewport on narrow screens
  let heroInView = true;
  const stackedMedia = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(max-width: 59.99rem)')
    : null;

  const syncStickyVisibility = () => {
    const isStacked = stackedMedia ? stackedMedia.matches : false;
    const show = isStacked && !heroInView;
    stickyBar.dataset.visible = show ? 'true' : 'false';
    stickyBar.setAttribute('aria-hidden', show ? 'false' : 'true');
    stickyJump.tabIndex = show ? 0 : -1;
    if (show) {
      const rect = heroReadout.getBoundingClientRect();
      stickyJump.textContent = rect.top < 0 ? 'See slab \u2191' : 'See slab \u2193';
    }
  };

  if (typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        heroInView = entry.isIntersecting;
        syncStickyVisibility();
      },
      { threshold: 0.12 },
    );
    io.observe(heroReadout);
  }
  if (stackedMedia && typeof stackedMedia.addEventListener === 'function') {
    stackedMedia.addEventListener('change', syncStickyVisibility);
  }
  window.addEventListener('scroll', () => {
    if (stickyBar.dataset.visible === 'true') {
      const rect = heroReadout.getBoundingClientRect();
      stickyJump.textContent = rect.top < 0 ? 'See slab \u2191' : 'See slab \u2193';
    }
  }, { passive: true });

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

  function applyPresetCity(cityId, { resetExtras = false } = {}) {
    if (!hasCities) return;
    const city = config.cities.find((c) => c.id === cityId);
    if (!city) return;
    const updated = applyQuickFill(config, state.rawValues, city);
    for (const def of config.inputs) {
      const ctrl = fieldControls.get(def.id);
      if (def.quickFillSource && Object.prototype.hasOwnProperty.call(city, def.quickFillSource)) {
        const formatted = formatDisplayInput(def, updated[def.id]);
        state.rawValues[def.id] = formatted;
        if (ctrl?.input) ctrl.input.value = formatted;
        if (ctrl?.slider) updateSliderVisual(ctrl.slider, Number(updated[def.id]));
      } else if (resetExtras && def.type !== 'toggle') {
        const formatted = formatDisplayInput(def, def.default);
        state.rawValues[def.id] = formatted;
        if (ctrl?.input) ctrl.input.value = formatted;
        if (ctrl?.slider) updateSliderVisual(ctrl.slider, Number(def.default));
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

  function renderMathDrawer(ev) {
    if (!mathRefs) return;
    const { stepList } = mathRefs;
    const out = ev.outputs;
    stepList.innerHTML = '';

    const addRow = (label, detail, value, cls = '') => {
      const row = document.createElement('div');
      row.className = cls ? `math-row ${cls}` : 'math-row';
      const left = document.createElement('div');
      left.className = 'math-row-label';
      const strong = document.createElement('span');
      strong.className = 'math-row-name';
      strong.textContent = label;
      left.appendChild(strong);
      if (detail) {
        const sub = document.createElement('span');
        sub.className = 'math-row-detail';
        sub.textContent = detail;
        left.appendChild(sub);
      }
      const right = document.createElement('span');
      right.className = 'math-row-val';
      right.textContent = value;
      row.append(left, right);
      stepList.appendChild(row);
    };

    const addDivider = (title) => {
      const h = document.createElement('div');
      h.className = 'math-section-label';
      h.textContent = title;
      stepList.appendChild(h);
    };

    const months = out.monthsPerYear || 12;

    if (config.formula?.model === 'progressive-tax-budget') {
      if (out.includeTax) {
        addDivider('1 · Federal income tax (annual)');
        addRow('Annual gross income', '', formatUsd(out.income));
        addRow('Standard deduction', 'Subtracted before brackets', `\u2212${formatUsd(out.standardDeduction)}`, 'math-row--muted');
        addRow('Taxable income', 'max(gross \u2212 deduction, $0)', formatUsd(out.taxableIncome));

        if (Array.isArray(out.bracketBreakdown) && out.bracketBreakdown.length > 0) {
          for (const b of out.bracketBreakdown) {
            addRow(
              `${formatRatePct(b.ratePct)}% bracket`,
              `${formatUsd(b.from)} to ${formatUsd(b.to)} (${formatUsd(b.slice)})`,
              formatUsd(b.tax, { decimals: 2 }),
              'math-row--muted',
            );
          }
        } else {
          addRow('Federal brackets', 'Taxable income is $0', '$0.00', 'math-row--muted');
        }
        addRow('Tax before credits', '', formatUsd(out.fedBeforeCredits, { decimals: 2 }));

        if (out.kids > 0) {
          const kidWord = out.kids === 1 ? 'child' : 'children';
          addRow(
            'Non-refundable child credit',
            `${out.kids} ${kidWord} \u00D7 ${formatUsd(out.ctcPerChild)} max (${formatUsd(out.childCreditMax)})`,
            `\u2212${formatUsd(out.nonRefundableCredit, { decimals: 2 })}`,
            'math-row--muted',
          );
          if (out.refundableCredit > 0) {
            addRow(
              'Refundable credit (ACTC)',
              `Up to ${formatUsd(out.refundableCap)} (${formatRatePct(out.actcPhaseInRate * 100)}% over ${formatUsd(out.actcPhaseInThreshold)})`,
              `\u2212${formatUsd(out.refundableCredit, { decimals: 2 })}`,
              'math-row--muted',
            );
          }
        } else {
          addRow('Child tax credit', '0 qualifying children entered', '$0.00', 'math-row--muted');
        }

        addRow(
          'Est. federal income tax',
          out.fedTaxAnnual < 0 ? 'Rounded — net credit refund' : 'Rounded to nearest dollar',
          `${formatUsd(out.fedTaxAnnual)}/yr`,
          'math-row--sub',
        );

        addDivider('2 · Payroll & optional state tax');
        addRow(
          'Payroll tax (FICA)',
          `${formatRatePct(out.payrollRatePct)}% \u00D7 ${formatUsd(out.income)}`,
          `${formatUsd(out.ficaAnnual)}/yr`,
        );
        if (out.hasStateTax) {
          addRow(
            'State & local tax (your est.)',
            `${formatRatePct(out.stateTaxPct)}% \u00D7 ${formatUsd(out.income)} (not in video)`,
            `${formatUsd(out.stateTaxAnnual)}/yr`,
          );
        } else {
          addRow('State & local tax', 'Excluded in video baseline', '$0/yr', 'math-row--muted');
        }

        addDivider('3 · Monthly breakdown');
        addRow('Monthly gross pay', `${formatUsd(out.income)} \u00F7 ${months}`, `${formatUsd(out.grossMonthly)}/mo`);
        const netAnnual = out.income - out.totalTaxAnnual;
        addRow('Monthly take-home', `${formatUsd(netAnnual)} \u00F7 ${months}`, `${formatUsd(out.takeHomeMonthly)}/mo`);
        addRow(
          'Monthly tax band',
          `${formatUsd(out.grossMonthly)} gross \u2212 ${formatUsd(out.takeHomeMonthly)} take-home`,
          `${formatUsd(out.tax)}/mo`,
          'math-row--muted',
        );
      } else {
        addDivider('1 · Monthly breakdown (before tax)');
        addRow('Monthly gross pay', `${formatUsd(out.income)} \u00F7 ${months}`, `${formatUsd(out.grossMonthly)}/mo`);
        addRow('Taxes', 'Toggle is set to before tax (gross)', '$0/mo', 'math-row--muted');
      }

      addRow('Monthly costs deducted', `${formatUsd(out.rent)} rent + ${formatUsd(out.daycare)} daycare`, `\u2212${formatUsd(out.combinedCostsMonthly)}/mo`);
      addRow(
        out.moneyLeft < 0 ? 'Monthly shortfall' : 'Money left a month',
        out.includeTax ? 'Take-home \u2212 rent \u2212 daycare' : 'Gross monthly \u2212 rent \u2212 daycare',
        `${formatUsd(out.moneyLeft)}/mo`,
        `math-row--total ${out.moneyLeft < 0 ? 'math-row--neg' : 'math-row--pos'}`,
      );

      const targetPct = Math.round((out.targetCostShare || 0.5) * 100);
      const mult = Math.round(months / (out.targetCostShare || 0.5));
      addDivider(`${out.includeTax ? '4' : '2'} · Income needed (${targetPct}% of gross pay)`);
      addRow(
        'Exact annual gross',
        `(${formatUsd(out.rent)} + ${formatUsd(out.daycare)}) \u00D7 ${mult}`,
        `${formatUsd(out.incomeNeededExact)}/yr`,
        'math-row--muted',
      );
      addRow(
        'Headline target',
        `Rounded to nearest ${formatUsd(out.incomeNeededRoundTo || 100)} (always gross)`,
        `${formatUsd(out.incomeNeeded)}/yr`,
        'math-row--total',
      );
    } else {
      // Generic simple-budget math rows
      addRow('Monthly gross pay', '', `${formatUsd(out.grossMonthly)}/mo`);
      if (out.includeTax && out.tax) {
        addRow('Estimated monthly tax', '', `\u2212${formatUsd(out.tax)}/mo`);
      }
      addRow('Combined monthly costs', '', `\u2212${formatUsd(out.combinedCostsMonthly)}/mo`);
      addRow(
        out.moneyLeft < 0 ? 'Monthly shortfall' : 'Money left a month',
        '',
        `${formatUsd(out.moneyLeft)}/mo`,
        `math-row--total ${out.moneyLeft < 0 ? 'math-row--neg' : 'math-row--pos'}`,
      );
      if (typeof out.incomeNeeded === 'number') {
        addRow('Income needed (gross target)', '', `${formatUsd(out.incomeNeeded)}/yr`, 'math-row--sub');
      }
    }
  }

  function renderRankStrip(ev, loc, activePreset, isExactBaseline) {
    if (!rankRefs) return;
    const out = ev.outputs;
    const primaryVal = roundHalfAway(Number(out[config.primaryResult?.id || 'moneyLeft'] ?? 0));

    rankRefs.badge.textContent = out.includeTax ? 'After federal tax' : 'Before tax (gross)';

    // Flag apples-to-apples context if optional non-city parameters differ from baseline defaults
    const diffNotes = [];
    for (const def of config.inputs) {
      if (def.type === 'toggle' || def.quickFillSource) continue;
      const cur = Number(ev.clean[def.id]);
      const dft = Number(def.default);
      if (Number.isFinite(cur) && Number.isFinite(dft) && Math.abs(cur - dft) > 1e-6) {
        if (def.id === 'stateTaxPct' && !out.includeTax) continue;
        if (def.suffix === '%') {
          diffNotes.push(`${formatRatePct(dft)}% ${def.label.toLowerCase()}`);
        } else {
          diffNotes.push(`${dft} ${def.id}`);
        }
      }
    }
    if (diffNotes.length > 0) {
      rankRefs.note.hidden = false;
      rankRefs.note.textContent = `Video city bars stay at their published defaults (${diffNotes.join(', ')}) so you can compare against the episode directly.`;
    } else {
      rankRefs.note.hidden = true;
    }

    const cityRows = rankCities(config, out.includeTax).map((r) => ({
      type: 'city',
      id: r.id,
      name: r.name,
      moneyLeft: r.moneyLeft,
      isSelectedBaseline: Boolean(isExactBaseline && activePreset && r.id === activePreset.id),
    }));

    const items = [...cityRows];
    if (!isExactBaseline) {
      const userLabel = loc.hasCityName ? `You \u00B7 ${loc.cityName}` : 'Your numbers';
      items.push({
        type: 'user',
        id: '__user__',
        name: userLabel,
        moneyLeft: primaryVal,
        isSelectedBaseline: false,
      });
      items.sort((a, b) => {
        if (b.moneyLeft !== a.moneyLeft) return b.moneyLeft - a.moneyLeft;
        if (a.type === 'user') return -1;
        if (b.type === 'user') return 1;
        return a.name.localeCompare(b.name);
      });
    }

    const maxAbs = Math.max(1, ...items.map((it) => Math.abs(it.moneyLeft)));

    rankRefs.list.innerHTML = '';
    items.forEach((it, idx) => {
      const isUser = it.type === 'user';
      const isNeg = it.moneyLeft < 0;
      const el = document.createElement(isUser ? 'div' : 'button');
      el.setAttribute('role', 'listitem');

      if (!isUser) {
        el.type = 'button';
        el.className = `rank-row${it.isSelectedBaseline ? ' rank-row--selected' : ''}`;
        el.dataset.cityId = it.id;
        el.setAttribute('aria-pressed', String(it.isSelectedBaseline));
        el.setAttribute('aria-label', `Quick-fill ${it.name}: ${formatUsd(it.moneyLeft)} per month left`);
        el.addEventListener('click', () => applyPresetCity(it.id));
      } else {
        el.className = `rank-row rank-row--user${isNeg ? ' rank-row--neg' : ''}`;
        el.setAttribute('aria-current', 'true');
      }

      const num = document.createElement('span');
      num.className = 'rank-pos tnum';
      num.textContent = `${idx + 1}`;

      const nameWrap = document.createElement('span');
      nameWrap.className = 'rank-name-wrap';
      const nameSpan = document.createElement('span');
      nameSpan.className = 'rank-name';
      nameSpan.textContent = it.name;
      nameWrap.appendChild(nameSpan);

      if (it.isSelectedBaseline) {
        const pill = document.createElement('span');
        pill.className = 'rank-pill';
        pill.textContent = 'Active';
        nameWrap.appendChild(pill);
      } else if (isUser) {
        const pill = document.createElement('span');
        pill.className = `rank-pill${isNeg ? ' rank-pill--neg' : ' rank-pill--live'}`;
        pill.textContent = 'Live';
        nameWrap.appendChild(pill);
      }

      const track = document.createElement('span');
      track.className = 'rank-bar-track';
      track.setAttribute('aria-hidden', 'true');

      const fill = document.createElement('span');
      fill.className = `rank-bar-fill${isUser || it.isSelectedBaseline ? ' rank-bar-fill--accent' : ''}${isNeg ? ' rank-bar-fill--neg' : ''}`;
      const widthPct = it.moneyLeft === 0 ? 0 : Math.max(4, (Math.abs(it.moneyLeft) / maxAbs) * 100);
      fill.style.width = `${widthPct.toFixed(1)}%`;
      track.appendChild(fill);

      const val = document.createElement('span');
      val.className = `rank-val tnum${isNeg ? ' rank-val--neg' : ''}`;
      val.textContent = `${formatUsd(it.moneyLeft)}/mo`;

      el.append(num, nameWrap, track, val);
      rankRefs.list.appendChild(el);
    });
  }

  function renderSharePreviewText(text) {
    const urlToken = (config.shareUrl || '').trim();
    if (urlToken && text.includes(urlToken)) {
      const idx = text.lastIndexOf(urlToken);
      const before = text.slice(0, idx);
      const after = text.slice(idx + urlToken.length);
      sharePreview.innerHTML = '';
      if (before) sharePreview.append(document.createTextNode(before));
      const span = document.createElement('span');
      span.className = 'share-url-token';
      span.textContent = urlToken;
      sharePreview.appendChild(span);
      if (after) sharePreview.append(document.createTextNode(after));
    } else {
      sharePreview.textContent = text;
    }
  }

  function recompute() {
    const ev = evaluateCalculator(config, state.rawValues);
    state.latestEval = ev;
    const out = ev.outputs;

    // Check whether active preset still matches quick-fillable inputs AND non-toggle baseline defaults
    const activePreset = state.location.mode === 'preset' && hasCities
      ? config.cities.find((c) => c.id === state.location.cityId)
      : null;

    let extrasEdited = false;
    for (const def of config.inputs) {
      if (def.type === 'toggle' || def.quickFillSource) continue;
      const cur = Number(ev.clean[def.id]);
      const dft = Number(def.default);
      if (Number.isFinite(cur) && Number.isFinite(dft) && Math.abs(cur - dft) > 1e-6) {
        if (def.dimWhenOff && !ev.clean[def.dimWhenOff]) continue;
        extrasEdited = true;
      }
    }

    if (activePreset) {
      state.location.edited = !matchesQuickFill(config, ev.clean, activePreset) || extrasEdited;
    }
    const isExactBaseline = Boolean(activePreset && !state.location.edited);

    // Update field validation messages, sliders, dim state, stepper limits & edited chips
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
      if (ctrl.slider) {
        updateSliderVisual(ctrl.slider, Number(ev.clean[def.id]));
      }
      if (def.dimWhenOff && ctrl.group) {
        const dimmed = !ev.clean[def.dimWhenOff];
        ctrl.group.classList.toggle('field-group--dimmed', dimmed);
        if (ctrl.dimNoteEl) ctrl.dimNoteEl.hidden = !dimmed;
      }
      if (def.type === 'stepper') {
        const currentVal = ev.clean[def.id];
        ctrl.decBtn.disabled = typeof def.min === 'number' && currentVal <= def.min;
        ctrl.incBtn.disabled = typeof def.max === 'number' && currentVal >= def.max;
      }
      if (def.quickFillSource && activePreset) {
        const isEdited = Math.abs(Number(ev.clean[def.id]) - Number(activePreset[def.quickFillSource])) > 1e-6;
        ctrl.editedChip.hidden = !isEdited;
      } else if (!def.quickFillSource && def.type !== 'toggle') {
        const isEdited = Math.abs(Number(ev.clean[def.id]) - Number(def.default)) > 1e-6;
        ctrl.editedChip.hidden = !(isEdited && !(def.dimWhenOff && !ev.clean[def.dimWhenOff]));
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

    // Sync sticky compact mobile result bar
    stickyBar.dataset.negative = isNeg ? 'true' : 'false';
    stickyLoc.textContent = loc.hasCityName ? loc.cityName : 'Your numbers';
    stickyVal.textContent = isNeg
      ? `${formatUsd(Math.abs(primaryVal))}/mo short`
      : `${formatUsd(primaryVal)}/mo left`;
    syncStickyVisibility();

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

    // Annual federal + FICA (+ optional state) summary line
    if (out.includeTax && typeof out.fedTaxAnnual === 'number' && typeof out.ficaAnnual === 'number') {
      taxSummaryLine.hidden = false;
      taxSummaryLine.innerHTML = '';
      const fedLabel = out.fedTaxAnnual < 0
        ? `${formatUsd(out.fedTaxAnnual)}/yr refund`
        : `${formatUsd(out.fedTaxAnnual)}/yr`;
      const parts = [
        ['Federal tax: ', fedLabel],
        ['Payroll (FICA): ', `${formatUsd(out.ficaAnnual)}/yr`],
      ];
      if (out.hasStateTax) {
        parts.push([`State est. (${formatRatePct(out.stateTaxPct)}%): `, `${formatUsd(out.stateTaxAnnual)}/yr`]);
      }
      parts.push(['Take-home: ', `${formatUsd(out.takeHomeMonthly)}/mo`]);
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

    // Comparison vs chosen city (interactive delta card or legacy static line)
    if (hasCities && (compareCardRefs || config.comparisonCityId)) {
      const targetCmpId = compareCardRefs ? state.compareCityId : config.comparisonCityId;
      const taxKey = config.formula?.params?.inputMap?.includeTax || config.formula?.params?.includeTaxInputId;
      const overrides = taxKey ? { [taxKey]: out.includeTax } : undefined;
      const cmp = evaluateCity(config, targetCmpId, overrides);
      const rankInfo = countCitiesBelow(config, primaryVal, out.includeTax);
      let rankSuffix = '';
      if (rankInfo) {
        if (rankInfo.fewer === 0) {
          rankSuffix = `Least money left vs. the ${rankInfo.total} video cities.`;
        } else if (rankInfo.fewer === rankInfo.total) {
          rankSuffix = `More left than all ${rankInfo.total} video cities.`;
        } else {
          rankSuffix = `More left than ${rankInfo.fewer} of the ${rankInfo.total} video cities.`;
        }
      }

      if (compareCardRefs && cmp) {
        const cmpOut = cmp.result.outputs;
        const cmpVal = cmpOut.moneyLeft;
        const diffLeft = primaryVal - cmpVal;
        const body = compareCardRefs.body;
        body.innerHTML = '';

        if (isExactBaseline && activePreset.id === cmp.city.id) {
          const same = document.createElement('p');
          same.className = 'compare-same';
          const bName = document.createElement('strong');
          bName.textContent = cmp.city.name;
          same.append(
            document.createTextNode('Viewing '),
            bName,
            document.createTextNode(` baseline (${formatUsd(cmpVal)}/mo left). ${rankSuffix} Pick another city above to see the gap.`),
          );
          body.appendChild(same);
        } else {
          const grid = document.createElement('div');
          grid.className = 'compare-deltas';

          // Chip 1: monthly money left delta
          const chipLeft = document.createElement('div');
          chipLeft.className = `compare-delta-chip${diffLeft > 0 ? ' is-better' : diffLeft < 0 ? ' is-tighter' : ''}`;
          const cLVal = document.createElement('span');
          cLVal.className = 'compare-delta-val';
          cLVal.textContent = diffLeft === 0 ? 'Same ($0/mo)' : `${formatSignedUsd(diffLeft)}/mo`;
          const cLLbl = document.createElement('span');
          cLLbl.className = 'compare-delta-lbl';
          cLLbl.textContent = diffLeft === 0
            ? `matches ${cmp.city.name} (${formatUsd(cmpVal)}/mo)`
            : `${diffLeft > 0 ? 'more' : 'less'} left than ${cmp.city.name} (${formatUsd(cmpVal)}/mo)`;
          chipLeft.append(cLVal, cLLbl);
          grid.appendChild(chipLeft);

          // Chip 2: income needed gross target delta
          if (typeof out.incomeNeeded === 'number' && typeof cmpOut.incomeNeeded === 'number') {
            const diffNeed = out.incomeNeeded - cmpOut.incomeNeeded;
            const chipNeed = document.createElement('div');
            chipNeed.className = `compare-delta-chip${diffNeed < 0 ? ' is-better' : diffNeed > 0 ? ' is-tighter' : ''}`;
            const cNVal = document.createElement('span');
            cNVal.className = 'compare-delta-val';
            cNVal.textContent = diffNeed === 0 ? 'Same target' : `${formatSignedUsd(diffNeed)}/yr`;
            const cNLbl = document.createElement('span');
            cNLbl.className = 'compare-delta-lbl';
            cNLbl.textContent = diffNeed === 0
              ? `both at ${formatUsd(cmpOut.incomeNeeded)}/yr`
              : `${diffNeed < 0 ? 'lower' : 'higher'} gross target vs ${formatUsd(cmpOut.incomeNeeded)}`;
            chipNeed.append(cNVal, cNLbl);
            grid.appendChild(chipNeed);
          }

          body.appendChild(grid);

          // Sub-diffs (cost line deltas + rank summary)
          const subParts = [];
          if (typeof out.rent === 'number' && typeof cmpOut.rent === 'number' && out.rent !== cmpOut.rent) {
            subParts.push(`${formatSignedUsd(out.rent - cmpOut.rent)}/mo rent`);
          }
          if (typeof out.daycare === 'number' && typeof cmpOut.daycare === 'number' && out.daycare !== cmpOut.daycare) {
            subParts.push(`${formatSignedUsd(out.daycare - cmpOut.daycare)}/mo daycare`);
          }
          if (rankSuffix) subParts.push(rankSuffix);
          if (subParts.length > 0) {
            const subLine = document.createElement('p');
            subLine.className = 'compare-subdiffs';
            subLine.textContent = subParts.join(' \u00B7 ');
            body.appendChild(subLine);
          }
        }
      } else if (cmp) {
        const cmpVal = cmp.result.outputs.moneyLeft;
        const diff = primaryVal - cmpVal;
        compareLine.hidden = false;
        compareLine.innerHTML = '';
        if (isExactBaseline && activePreset.id === cmp.city.id) {
          const stronger = document.createElement('strong');
          stronger.textContent = `${cmp.city.name}`;
          compareLine.append(
            document.createTextNode('Video comparison baseline: '),
            stronger,
            document.createTextNode(` (${formatUsd(cmpVal)}/mo left). ${rankSuffix}`),
          );
        } else if (diff === 0) {
          compareLine.textContent = `Matches ${cmp.city.name} (${formatUsd(cmpVal)}/mo left). ${rankSuffix}`;
        } else {
          const stronger = document.createElement('strong');
          stronger.textContent = `${formatUsd(Math.abs(diff))}/mo ${diff > 0 ? 'more' : 'less'}`;
          compareLine.append(
            stronger,
            document.createTextNode(` left than ${cmp.city.name} (${formatUsd(cmpVal)}/mo). ${rankSuffix}`),
          );
        }
      } else if (!compareCardRefs) {
        compareLine.hidden = true;
      }
    } else if (!compareCardRefs) {
      compareLine.hidden = true;
    }

    // Live "Show the math" breakdown drawer
    renderMathDrawer(ev);

    // Live city rank strip
    renderRankStrip(ev, loc, activePreset, isExactBaseline);

    // Share text preview (plain text clipboard + non-breaking visual URL span)
    const shareText = buildShareText(config, ev, state.location);
    state.latestShareText = shareText;
    renderSharePreviewText(shareText);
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
