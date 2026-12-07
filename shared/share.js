/**
 * Shareable plain-text result generator and copy-to-clipboard helper.
 * Pulls wording strictly from `config.resultShareTemplate` (and optional `resultShareTemplateGross`).
 * Plain, comment-friendly output — no HTML, no markdown, no network calls, no stored data.
 */
import { formatRatePct, formatUsd, roundHalfAway } from './engine.js';

/**
 * Resolve the active display city name and mode from location state.
 * Modes:
 *  - 'preset': user selected a city from config.cities[]
 *  - 'custom': user typed a free-text custom city name (cosmetic label only)
 *  - 'none':   raw numbers with no city name
 */
export const resolveLocation = (config, locationState = {}) => {
  const fallback = (config.customCityFallback || 'my numbers').trim();
  const mode = locationState.mode || 'none';

  if (mode === 'preset' && locationState.cityId && Array.isArray(config.cities)) {
    const found = config.cities.find((c) => c.id === locationState.cityId);
    if (found) {
      return {
        mode: 'preset',
        hasCityName: true,
        cityName: found.name,
        edited: Boolean(locationState.edited),
        heading: locationState.edited ? `Your ${found.name} numbers` : `${found.name} baseline`,
        locationClause: `In ${found.name}`,
        cityToken: found.name,
      };
    }
  }

  const customTrimmed = String(locationState.customCity || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 60);

  if (customTrimmed.length > 0) {
    return {
      mode: 'custom',
      hasCityName: true,
      cityName: customTrimmed,
      edited: true,
      heading: `Your ${customTrimmed} numbers`,
      locationClause: `In ${customTrimmed}`,
      cityToken: customTrimmed,
    };
  }

  return {
    mode: 'none',
    hasCityName: false,
    cityName: '',
    edited: true,
    heading: 'Your custom numbers',
    locationClause: `With ${fallback}`,
    cityToken: fallback,
  };
};

/**
 * Build the plain-text share string from config template + live evaluated result + location state.
 */
export const buildShareText = (config, evaluation, locationState = {}) => {
  const loc = resolveLocation(config, locationState);
  const outputs = evaluation.outputs;
  const clean = evaluation.clean;

  const primaryId = config.primaryResult?.id || 'moneyLeft';
  const primaryVal = roundHalfAway(Number(outputs[primaryId] ?? 0));
  const absPrimary = Math.abs(primaryVal);
  const absPrimaryFmt = formatUsd(absPrimary, { asciiMinus: true });

  const outcomePhrase = primaryVal < 0
    ? `we'd be ${absPrimaryFmt} short`
    : `we'd have ${absPrimaryFmt} left`;

  const leftPhrase = primaryVal < 0
    ? `${absPrimaryFmt} short`
    : `${absPrimaryFmt} left`;

  const taxVal = roundHalfAway(Number(outputs.tax ?? 0));
  const taxBase = taxVal < 0
    ? `${formatUsd(Math.abs(taxVal), { asciiMinus: true })} net refund`
    : formatUsd(taxVal, { asciiMinus: true });
  const hasState = Boolean(outputs.includeTax && Number(outputs.stateTaxPct) > 0);
  const taxFormatted = hasState
    ? `${taxBase}, incl. ${formatRatePct(outputs.stateTaxPct)}% state`
    : taxBase;

  const tokens = {
    city: loc.cityToken,
    locationClause: loc.locationClause,
    outcomePhrase,
    leftPhrase,
    left: formatUsd(primaryVal, { asciiMinus: true }),
    leftAbs: absPrimaryFmt,
    tax: taxFormatted,
    shareUrl: config.shareUrl || '',
    basis: outputs.basisMode || config.basis || 'gross',
  };

  // Populate currency-aware placeholders for every config input
  for (const def of config.inputs ?? []) {
    const val = clean[def.id];
    if (typeof val === 'number') {
      if (def.prefix === '$') {
        tokens[def.id] = formatUsd(val, { asciiMinus: true });
      } else if (def.suffix === '%') {
        tokens[def.id] = `${formatRatePct(val)}%`;
      } else {
        tokens[def.id] = `${Math.round(val).toLocaleString('en-US')}`;
      }
    } else if (typeof val === 'boolean') {
      tokens[def.id] = val ? (def.onLabel || 'yes') : (def.offLabel || 'no');
    }
  }

  // Populate formatted placeholders for computed numeric outputs
  for (const [key, val] of Object.entries(outputs)) {
    if (typeof val === 'number' && !Object.prototype.hasOwnProperty.call(tokens, key)) {
      if (key.endsWith('Multiple')) {
        tokens[key] = `${val.toFixed(2)}x`;
      } else if (key.endsWith('Pct') || key.endsWith('OfRent') || key.endsWith('OfGross')) {
        tokens[key] = `${Math.round(val)}%`;
      } else {
        tokens[key] = formatUsd(val, { asciiMinus: true });
      }
    }
  }

  const useGrossTemplate =
    outputs.includeTax === false && typeof config.resultShareTemplateGross === 'string' && config.resultShareTemplateGross.length > 0;
  const template = useGrossTemplate ? config.resultShareTemplateGross : config.resultShareTemplate;

  return String(template || '')
    .replace(/\{([a-zA-Z0-9_-]+)\}/g, (match, key) => (
      Object.prototype.hasOwnProperty.call(tokens, key) ? tokens[key] : match
    ))
    .replace(/\s{2,}/g, ' ')
    .trim();
};

/**
 * Copy plain text to the clipboard using Clipboard API with execCommand('copy') fallback.
 * Returns { ok: boolean, method: 'clipboard' | 'execCommand' | 'none' }.
 */
export const copyToClipboard = async (text) => {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return { ok: true, method: 'clipboard' };
    } catch {
      // Fall through to execCommand fallback (e.g. non-secure context or restricted permissions)
    }
  }

  if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    const prevFocus = document.activeElement;
    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    document.body.removeChild(textarea);
    if (prevFocus && typeof prevFocus.focus === 'function') {
      prevFocus.focus({ preventScroll: true });
    }
    if (copied) return { ok: true, method: 'execCommand' };
  }

  return { ok: false, method: 'none' };
};

/**
 * Attach accessible click & touch-tap copy behavior with a ~2 s "Copied!" confirmation state.
 */
export const wireCopyButton = (button, getText, statusEl, { durationMs = 2000 } = {}) => {
  let resetTimer = null;
  const labelEl = button.querySelector('[data-copy-label]') || button;
  const defaultLabel = labelEl.textContent;

  const setState = (state, srMessage) => {
    button.dataset.copyState = state;
    if (state === 'copied') {
      labelEl.textContent = 'Copied!';
    } else if (state === 'error') {
      labelEl.textContent = 'Copy manually';
    } else {
      labelEl.textContent = defaultLabel;
    }
    if (statusEl) {
      statusEl.textContent = srMessage;
    }
  };

  const handleCopy = async () => {
    const text = getText();
    const res = await copyToClipboard(text);
    if (resetTimer) window.clearTimeout(resetTimer);

    if (res.ok) {
      setState('copied', 'Result copied to clipboard. Ready to paste into a comment.');
    } else {
      setState('error', 'Clipboard access was blocked. Select the text box above to copy manually.');
    }

    resetTimer = window.setTimeout(() => {
      setState('idle', '');
      resetTimer = null;
    }, durationMs);
  };

  // Standard click fires reliably for mouse click, keyboard Enter/Space, AND touch tap
  // (combined with CSS `touch-action: manipulation` for zero tap delay and no double-fire).
  button.addEventListener('click', handleCopy);

  return () => {
    button.removeEventListener('click', handleCopy);
    if (resetTimer) window.clearTimeout(resetTimer);
  };
};

/**
 * Attach copy-on-click behavior to a native `<a target="_blank" rel="noopener noreferrer">`
 * that opens a YouTube comment permalink (`?v=...&lc=...`).
 * Intentionally does NOT preventDefault so mobile Universal Links / App Links open natively
 * without triggering Safari/Chrome popup blockers.
 */
export const wireCopyAndOpenLink = (anchor, getText, statusEl, { durationMs = 2600 } = {}) => {
  let resetTimer = null;
  const labelEl = anchor.querySelector('[data-copy-label]') || anchor;
  const defaultLabel = labelEl.textContent;

  const setState = (state, srMessage) => {
    anchor.dataset.copyState = state;
    if (state === 'copied') {
      labelEl.textContent = 'Copied! Paste in comments';
    } else if (state === 'error') {
      labelEl.textContent = 'Opened — copy text above';
    } else {
      labelEl.textContent = defaultLabel;
    }
    if (statusEl) {
      statusEl.textContent = srMessage;
    }
  };

  const handleClick = () => {
    const text = getText();
    if (resetTimer) window.clearTimeout(resetTimer);

    // Fire clipboard copy immediately inside the synchronous user gesture while target="_blank" opens natively.
    Promise.resolve(copyToClipboard(text)).then((res) => {
      if (res.ok) {
        setState('copied', 'Comment copied to clipboard. Opening comments — paste to post.');
      } else {
        setState('error', 'Opening comments. Select the text box above to copy manually.');
      }
      resetTimer = window.setTimeout(() => {
        setState('idle', '');
        resetTimer = null;
      }, durationMs);
    });
  };

  anchor.addEventListener('click', handleClick);

  return () => {
    anchor.removeEventListener('click', handleClick);
    if (resetTimer) window.clearTimeout(resetTimer);
  };
};
