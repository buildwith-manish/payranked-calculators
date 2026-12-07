/**
 * Shared lit slab-column visual and ported tabular digit-column roller.
 * Motion uses analytical iOS springs (`iosSpring`) and iOS cubic-bezier easing (`iosEase`)
 * ported from ios-motion-kit — zero linear easing, zero instant value swaps (unless
 * the user prefers reduced motion).
 */
import {
  SPRINGS,
  clamp01,
  columnPosition,
  iosEase,
  iosSpring,
  prefersReducedMotion,
} from './tokens.js';
import { formatRatePct, formatUsd, roundHalfAway } from './engine.js';

/**
 * Mechanical odometer digit roller ported from kit/src/kit/text/NumberText.tsx.
 * Animates a dollar integer smoothly column by column with tabular width stability.
 */
export class DigitRoller {
  constructor(el, { prefix = '$', suffix = '', durationMs = 520, initial = 0, onSettle = null } = {}) {
    this.el = el;
    this.prefix = prefix;
    this.suffix = suffix;
    this.durationMs = durationMs;
    this.onSettle = onSettle;
    this.current = initial;
    this.from = initial;
    this.target = initial;
    this.startTime = null;
    this.rafId = null;
    this.initialized = false;
    this.el.classList.add('roller', 'tnum');
    this.renderValue(initial, initial);
  }

  formatText(value) {
    const rounded = roundHalfAway(value);
    const sign = rounded < 0 ? '\u2212' : '';
    const abs = Math.abs(rounded).toLocaleString('en-US');
    return `${sign}${this.prefix}${abs}${this.suffix}`;
  }

  setTarget(nextValue, { immediate = false, durationMs = null } = {}) {
    const clean = roundHalfAway(Number.isFinite(nextValue) ? nextValue : 0);
    const prevTarget = this.target;
    this.target = clean;
    this.el.setAttribute('aria-label', this.formatText(clean));
    this.el.dataset.value = this.formatText(clean);

    if (immediate || prefersReducedMotion()) {
      this.cancel();
      this.current = clean;
      this.from = clean;
      this.initialized = true;
      this.renderSettled(clean);
      return;
    }

    if (this.initialized && clean === prevTarget && this.rafId === null) {
      this.renderSettled(clean);
      return;
    }

    this.from = this.initialized ? this.current : 0;
    this.initialized = true;
    this.activeDuration = durationMs ?? this.durationMs;
    this.startTime = performance.now();
    this.cancel();

    const tick = (now) => {
      const elapsed = now - this.startTime;
      const t = this.activeDuration <= 0 ? 1 : clamp01(elapsed / this.activeDuration);
      const eased = iosEase(t);
      const val = this.from + (this.target - this.from) * eased;
      this.current = val;

      if (t >= 1) {
        this.current = this.target;
        this.rafId = null;
        this.renderSettled(this.target);
        if (typeof this.onSettle === 'function') this.onSettle();
        return;
      }

      this.renderValue(val, this.target);
      this.rafId = window.requestAnimationFrame(tick);
    };

    this.rafId = window.requestAnimationFrame(tick);
  }

  cancel() {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  renderSettled(value) {
    const text = this.formatText(value);
    this.el.textContent = text;
    this.el.setAttribute('aria-label', text);
    this.el.dataset.value = text;
  }

  renderValue(value, target) {
    const absVal = Math.abs(value);
    const displaySign = value < -0.5 || (Math.abs(value) < 0.5 && target < 0) ? '\u2212' : '';
    const intForDigits = Math.max(1, Math.floor(Math.max(absVal, Math.abs(target))));
    const numDigits = String(intForDigits).length;

    const frag = document.createDocumentFragment();
    if (displaySign) {
      const s = document.createElement('span');
      s.className = 'roller-static';
      s.setAttribute('aria-hidden', 'true');
      s.textContent = displaySign;
      frag.appendChild(s);
    }
    if (this.prefix) {
      const p = document.createElement('span');
      p.className = 'roller-static';
      p.setAttribute('aria-hidden', 'true');
      p.textContent = this.prefix;
      frag.appendChild(p);
    }

    for (let i = numDigits - 1; i >= 0; i--) {
      const isLowest = i === 0;
      const cont = columnPosition(absVal, i, isLowest);
      const base = Math.floor(cont);
      const frac = cont - base;
      const d0 = ((base % 10) + 10) % 10;
      const d1 = (d0 + 1) % 10;
      const isLeadingZero = i > 0 && base === 0 && absVal < Math.pow(10, i) * 0.9;

      // Hide leading empty digits and their trailing comma cleanly
      if (isLeadingZero) continue;

      const col = document.createElement('span');
      col.className = 'roller-col';
      col.setAttribute('aria-hidden', 'true');

      const c0 = document.createElement('span');
      c0.className = 'roller-cell';
      c0.style.top = '0';
      c0.style.transform = `translateY(${(-frac * 100).toFixed(2)}%)`;
      c0.textContent = i > 0 && base === 0 ? '' : String(d0);

      const c1 = document.createElement('span');
      c1.className = 'roller-cell';
      c1.style.top = '100%';
      c1.style.transform = `translateY(${(-frac * 100).toFixed(2)}%)`;
      c1.textContent = String(d1);

      col.appendChild(c0);
      col.appendChild(c1);
      frag.appendChild(col);

      if (i > 0 && i % 3 === 0) {
        const sep = document.createElement('span');
        sep.className = 'roller-static';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = ',';
        frag.appendChild(sep);
      }
    }

    if (this.suffix) {
      const sx = document.createElement('span');
      sx.className = 'roller-static';
      sx.setAttribute('aria-hidden', 'true');
      sx.textContent = this.suffix;
      frag.appendChild(sx);
    }

    this.el.replaceChildren(frag);
  }
}

/**
 * Shared stacked lit slab column + direct-labelled rows.
 * Reflows via CSS from a tall vertical stacked column (>= 560px) to a full-width
 * horizontal stacked bar above stacked rows (< 560px).
 */
export class SlabColumn {
  constructor(container, outputFields) {
    this.container = container;
    this.fields = outputFields;
    this.bandEls = new Map();
    this.bandPctEls = new Map();
    this.rowEls = new Map();
    this.rowRollers = new Map();
    this.animState = new Map();
    this.rafId = null;
    this.hasMounted = false;
    this.latestBands = [];
    this.latestMeta = null;

    this.buildDom();
    this.observeResize();
  }

  buildDom() {
    this.container.innerHTML = '';
    this.container.className = 'slab-section';

    const head = document.createElement('div');
    head.className = 'slab-section-head';

    const title = document.createElement('h3');
    title.className = 'slab-section-title';
    title.textContent = 'Where the month goes';

    this.totalEl = document.createElement('p');
    this.totalEl.className = 'slab-total-label tnum';
    head.append(title, this.totalEl);

    const stage = document.createElement('div');
    stage.className = 'slab-stage';

    const colWrap = document.createElement('div');
    colWrap.className = 'slab-column-wrap';

    this.trackEl = document.createElement('div');
    this.trackEl.className = 'slab-track';
    this.trackEl.setAttribute('role', 'img');
    this.trackEl.setAttribute('aria-label', 'Monthly budget slab breakdown');

    this.halfMarkEl = document.createElement('div');
    this.halfMarkEl.className = 'slab-half-mark';
    this.halfMarkEl.setAttribute('aria-hidden', 'true');
    this.trackEl.appendChild(this.halfMarkEl);

    this.emptyEl = document.createElement('div');
    this.emptyEl.className = 'slab-empty-msg';
    this.emptyEl.hidden = true;
    this.emptyEl.textContent = 'Enter income above $0';
    this.trackEl.appendChild(this.emptyEl);

    this.rowsEl = document.createElement('div');
    this.rowsEl.className = 'slab-rows';

    for (const field of this.fields) {
      const role = field['colour-role'] || field.colourRole || 'left';

      // Stacked lit slab band
      const band = document.createElement('div');
      band.className = `slab-band slab-band--${role}`;
      band.dataset.bandId = field.id;
      band.dataset.role = role;
      band.style.setProperty('--share', '0');

      const pct = document.createElement('span');
      pct.className = 'slab-band-pct tnum';
      pct.hidden = true;
      band.appendChild(pct);

      this.trackEl.appendChild(band);
      this.bandEls.set(field.id, band);
      this.bandPctEls.set(field.id, pct);

      // Direct-labelled breakdown row
      const row = document.createElement('div');
      row.className = `slab-row slab-row--${role}`;
      row.dataset.rowId = field.id;

      const bar = document.createElement('span');
      bar.className = `slab-row-bar slab-row-bar--${role}`;
      bar.setAttribute('aria-hidden', 'true');

      const meta = document.createElement('div');
      meta.className = 'slab-row-meta';
      const nameEl = document.createElement('span');
      nameEl.className = 'slab-row-name';
      nameEl.textContent = field.label;
      const subEl = document.createElement('span');
      subEl.className = 'slab-row-sub';
      meta.append(nameEl, subEl);

      const vals = document.createElement('div');
      vals.className = 'slab-row-values';
      const amountEl = document.createElement('span');
      amountEl.className = `slab-row-amount slab-row-amount--${role} tnum`;
      const shareEl = document.createElement('span');
      shareEl.className = 'slab-row-share tnum';
      vals.append(amountEl, shareEl);

      row.append(bar, meta, vals);
      this.rowsEl.appendChild(row);
      this.rowEls.set(field.id, { row, nameEl, subEl, amountEl, shareEl, field, role });

      const roller = new DigitRoller(amountEl, {
        prefix: '$',
        suffix: '/mo',
        durationMs: 420,
        initial: 0,
      });
      this.rowRollers.set(field.id, roller);
      this.animState.set(field.id, { current: 0, from: 0, target: 0, startTime: 0, opacity: 0 });
    }

    // Flexible empty-space absorber so bands spring smoothly from 0% -> 100% without over-expanding
    this.spacerEl = document.createElement('div');
    this.spacerEl.setAttribute('aria-hidden', 'true');
    this.spacerEl.style.pointerEvents = 'none';
    this.spacerEl.style.flex = '1 1 0%';
    this.trackEl.appendChild(this.spacerEl);

    this.halfCaptionEl = document.createElement('div');
    this.halfCaptionEl.className = 'slab-half-caption tnum';
    this.halfCaptionEl.textContent = 'Dashed line = 50%';

    colWrap.append(this.trackEl, this.halfCaptionEl);
    stage.append(colWrap, this.rowsEl);

    this.overflowEl = document.createElement('div');
    this.overflowEl.className = 'slab-overflow-alert';
    this.overflowEl.hidden = true;

    this.container.append(head, stage, this.overflowEl);
  }

  observeResize() {
    if (typeof ResizeObserver === 'undefined') return;
    this.resizeObserver = new ResizeObserver(() => {
      this.syncInlinePctVisibility();
    });
    this.resizeObserver.observe(this.trackEl);
  }

  update(bands, outputs) {
    this.latestBands = bands;
    this.latestMeta = outputs;

    const gross = Math.max(0, Number(outputs.columnTotal ?? outputs.grossMonthly ?? 0));
    const targetPct = outputs.extraMeta?.targetCostSharePct ?? 50;

    this.totalEl.textContent = gross > 0
      ? `Monthly gross: ${formatUsd(gross)}`
      : 'Monthly gross: $0';

    // Determine positive band sum for proportional bar heights/widths
    const positiveEntries = bands.map((b) => ({
      band: b,
      posVal: b.visible && b.value > 0 ? b.value : 0,
    }));
    const positiveSum = positiveEntries.reduce((acc, e) => acc + e.posVal, 0);
    const denom = Math.max(gross, positiveSum);
    const isOverspent = gross > 0 && outputs.moneyLeft < 0;
    const isZeroAll = denom <= 0;

    this.emptyEl.hidden = !isZeroAll;
    this.halfMarkEl.hidden = isZeroAll || isOverspent;
    this.halfCaptionEl.textContent = isZeroAll
      ? ''
      : isOverspent
        ? 'Scaled to total costs'
        : `Dashed line = ${targetPct}% gross`;

    if (isOverspent) {
      const deficit = Math.abs(roundHalfAway(outputs.moneyLeft));
      this.overflowEl.hidden = false;
      this.overflowEl.textContent = `Costs exceed monthly ${outputs.includeTax ? 'take-home' : 'gross'} pay by ${formatUsd(deficit)}/mo. The remainder sliver is collapsed.`;
    } else if (gross === 0 && outputs.combinedCostsMonthly > 0) {
      this.overflowEl.hidden = false;
      this.overflowEl.textContent = `No income entered — showing cost proportions only (${formatUsd(outputs.combinedCostsMonthly)}/mo in entered costs).`;
    } else {
      this.overflowEl.hidden = true;
    }

    // Accessible image summary for screen readers
    const ariaParts = bands
      .filter((b) => b.visible)
      .map((b) => {
        if (b.role === 'left' && b.value < 0) return `${b.label}: short by ${formatUsd(Math.abs(b.value), { asciiMinus: true })} per month`;
        if (b.role === 'tax' && b.value < 0) return `${b.label}: net refund of ${formatUsd(Math.abs(b.value), { asciiMinus: true })} per month`;
        return `${b.label}: ${formatUsd(b.value, { asciiMinus: true })} per month`;
      });
    this.trackEl.setAttribute('aria-label', `Monthly budget slab (${formatUsd(gross, { asciiMinus: true })} gross): ${ariaParts.join(', ')}`);

    // Update each direct-labelled row and spring target
    const now = performance.now();
    const isFirstPaint = !this.hasMounted;
    this.hasMounted = true;
    const reduce = prefersReducedMotion();

    // Calculate visible shares so positive bands fill cleanly accounting for small visual gaps
    const activePositive = positiveEntries.filter((e) => e.posVal > 0);
    const rawShares = new Map();
    for (const { band, posVal } of positiveEntries) {
      rawShares.set(band.id, denom > 0 && posVal > 0 ? posVal / denom : 0);
    }

    bands.forEach((band, index) => {
      const ref = this.rowEls.get(band.id);
      const roller = this.rowRollers.get(band.id);
      const st = this.animState.get(band.id);
      const share = rawShares.get(band.id) ?? 0;

      // Update row styling & copy
      ref.row.dataset.hiddenBand = band.visible ? 'false' : 'true';
      const isLeftDeficit = band.role === 'left' && band.value < 0;
      const isTaxRefund = band.role === 'tax' && band.visible && band.value < 0;
      ref.row.classList.toggle('slab-row--deficit', isLeftDeficit);

      if (!band.visible) {
        ref.nameEl.textContent = band.label;
        ref.subEl.textContent = 'Hidden in before-tax view';
        ref.shareEl.textContent = 'excluded';
        roller.prefix = '$';
        roller.suffix = '/mo';
        roller.setTarget(0, { immediate: isFirstPaint || reduce });
      } else if (isLeftDeficit) {
        ref.nameEl.textContent = band.negativeLabel || 'Shortfall';
        ref.subEl.textContent = 'Monthly deficit before food, gas & health';
        const pctOfGross = gross > 0 ? Math.round((Math.abs(band.value) / gross) * 100) : null;
        ref.shareEl.textContent = pctOfGross !== null ? `\u2212${pctOfGross}% of gross` : 'shortfall';
        roller.prefix = '$';
        roller.suffix = '/mo';
        roller.setTarget(band.value, { immediate: reduce });
      } else if (isTaxRefund) {
        ref.nameEl.textContent = band.refundLabel || `${band.label} (net refund)`;
        ref.subEl.textContent = 'Child tax credit exceeds tax + payroll';
        ref.shareEl.textContent = 'refund';
        roller.prefix = '+$';
        roller.suffix = '/mo';
        roller.setTarget(Math.abs(band.value), { immediate: reduce });
      } else {
        ref.nameEl.textContent = band.label;
        if (band.role === 'tax' && outputs.hasFedRefund && outputs.hasStateTax) {
          ref.subEl.textContent = `Incl. ${formatUsd(Math.abs(outputs.fedTaxAnnual))}/yr refund + ${formatRatePct(outputs.stateTaxPct)}% state est.`;
        } else if (band.role === 'tax' && outputs.hasFedRefund) {
          ref.subEl.textContent = `Includes ${formatUsd(Math.abs(outputs.fedTaxAnnual))}/yr credit refund`;
        } else if (band.role === 'tax' && outputs.hasStateTax) {
          const ficaStr = typeof outputs.payrollRatePct === 'number' ? `${formatRatePct(outputs.payrollRatePct)}% payroll` : 'payroll';
          ref.subEl.textContent = `Fed + ${ficaStr} + ${formatRatePct(outputs.stateTaxPct)}% state est.`;
        } else if (band.role === 'daycare' && typeof outputs.daycarePctOfRent === 'number' && Number.isFinite(outputs.daycarePctOfRent)) {
          ref.subEl.textContent = `${Math.round(outputs.daycarePctOfRent)}% of rent`;
        } else if (band.role === 'left') {
          ref.subEl.textContent = outputs.includeTax
            ? 'After tax · before food, gas & health'
            : 'Before tax · before food, gas & health';
        } else {
          ref.subEl.textContent = band.detail || '';
        }

        const pctGross = gross > 0 ? (band.value / gross) * 100 : 0;
        const pctLabel = gross > 0
          ? (pctGross > 0 && pctGross < 1 ? '<1% of gross' : `${Math.round(pctGross)}% of gross`)
          : '—';
        ref.shareEl.textContent = pctLabel;

        roller.prefix = '$';
        roller.suffix = '/mo';
        roller.setTarget(band.value, { immediate: reduce });
      }

      // Inline band percentage text
      const pctEl = this.bandPctEls.get(band.id);
      const pctDisplay = denom > 0 ? Math.round((Math.max(0, band.value) / denom) * 100) : 0;
      pctEl.textContent = pctDisplay >= 1 ? `${pctDisplay}%` : '';

      // Spring setup (staggered 70ms per band on first mount, immediate re-spring on edits)
      st.from = isFirstPaint ? 0 : st.current;
      st.target = share;
      st.startTime = now + (isFirstPaint && !reduce ? index * 70 : 0);
      st.hasMultiple = activePositive.length;
    });

    if (reduce) {
      let totalShare = 0;
      for (const band of bands) {
        const st = this.animState.get(band.id);
        st.current = st.target;
        totalShare += st.current;
        this.applyBandStyle(band.id, st.current, st.target > 0 ? 1 : 0);
      }
      this.updateSpacer(totalShare);
      this.syncInlinePctVisibility();
      return;
    }

    this.startSpringLoop();
  }

  updateSpacer(sumShares) {
    if (!this.spacerEl) return;
    if (!this.emptyEl.hidden) {
      this.spacerEl.style.display = 'none';
      this.spacerEl.style.flexGrow = '0';
      return;
    }
    const rem = Math.max(0, 1 - sumShares);
    if (rem <= 0.001) {
      this.spacerEl.style.display = 'none';
      this.spacerEl.style.flexGrow = '0';
    } else {
      this.spacerEl.style.display = 'block';
      this.spacerEl.style.flexGrow = rem.toFixed(4);
    }
  }

  applyBandStyle(id, share, opacity) {
    const el = this.bandEls.get(id);
    if (!el) return;
    if (share <= 0.0005 && opacity <= 0.01) {
      el.dataset.collapsed = 'true';
      el.style.setProperty('--share', '0');
      el.style.setProperty('--band-opacity', '0');
      return;
    }
    el.dataset.collapsed = 'false';
    el.style.flexGrow = String(Math.max(0.0001, share));
    el.style.flexShrink = '1';
    el.style.flexBasis = '0%';
    el.style.setProperty('--share', share.toFixed(4));
    el.style.setProperty('--band-opacity', clamp01(opacity).toFixed(3));
  }

  startSpringLoop() {
    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);

    const response = SPRINGS.smooth.response; // 0.55s critically damped iOS spring

    const step = (now) => {
      let stillMoving = false;
      let sumShares = 0;
      for (const field of this.fields) {
        const st = this.animState.get(field.id);
        const elapsedSec = (now - st.startTime) / 1000;

        if (elapsedSec < 0) {
          stillMoving = true;
          sumShares += st.from;
          this.applyBandStyle(field.id, st.from, st.from > 0 ? 1 : 0);
          continue;
        }

        const k = clamp01(iosSpring(elapsedSec, response));
        const val = st.from + (st.target - st.from) * k;
        st.current = val;
        const settled = elapsedSec >= response * 2.1 || (Math.abs(val - st.target) < 0.0004 && elapsedSec > 0.15);

        if (settled) {
          st.current = st.target;
          sumShares += st.target;
          this.applyBandStyle(field.id, st.target, st.target > 0 ? 1 : 0);
        } else {
          stillMoving = true;
          sumShares += val;
          const op = st.target > 0 ? clamp01(val * 12 + 0.18) : clamp01(val * 10);
          this.applyBandStyle(field.id, val, op);
        }
      }

      this.updateSpacer(sumShares);
      this.syncInlinePctVisibility();

      if (stillMoving) {
        this.rafId = window.requestAnimationFrame(step);
      } else {
        this.rafId = null;
      }
    };

    this.rafId = window.requestAnimationFrame(step);
  }

  /** Only show inline percentage labels inside bands large enough that text cannot clip. */
  syncInlinePctVisibility() {
    for (const field of this.fields) {
      const bandEl = this.bandEls.get(field.id);
      const pctEl = this.bandPctEls.get(field.id);
      if (!bandEl || !pctEl) continue;
      if (bandEl.dataset.collapsed === 'true' || !pctEl.textContent) {
        pctEl.hidden = true;
        continue;
      }
      const rect = bandEl.getBoundingClientRect();
      const fits = rect.width >= 38 && rect.height >= 24;
      pctEl.hidden = !fits;
    }
  }

  destroy() {
    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
    if (this.resizeObserver) this.resizeObserver.disconnect();
    for (const r of this.rowRollers.values()) r.cancel();
  }
}
