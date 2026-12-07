/**
 * Design tokens, colour helpers, optical tracking, and spring motion primitives.
 * Ported directly from ios-motion-kit (midnight theme, look.ts, typeScale.ts, ios.ts, NumberText.tsx)
 * and payranked-video4 (src/lookdev/palette.ts, src/redesign/tokens.ts).
 * Pure ES module — safe in both browser and Node CI checks.
 */

const parseHex = (hex) => {
  const clean = String(hex).replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
};

const toTwoHex = (n) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0');

export const clamp01 = (n) => Math.min(1, Math.max(0, n));

/** Linear mix between two hex colours (t = 0 -> a, t = 1 -> b). */
export const mixHex = (a, b, t) => {
  const x = parseHex(a);
  const y = parseHex(b);
  return `#${[0, 1, 2].map((i) => toTwoHex(x[i] + (y[i] - x[i]) * t)).join('')}`.toUpperCase();
};

/** '#rrggbb' + alpha -> 'rgba(r,g,b,a)'. */
export const rgba = (hex, alpha) => {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.round(clamp01(alpha) * 1000) / 1000})`;
};

/** WCAG 2.1 relative luminance (0..1). */
export const luminance = (hex) => {
  const [r, g, b] = parseHex(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG 2.1 contrast ratio between two hex colours. */
export const contrastRatio = (a, b) => {
  const la = luminance(a);
  const lb = luminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
};

/** Base system dark hues from kit/src/kit/styles/palettes.ts. */
const SYSTEM_DARK = Object.freeze({
  blue: '#0A84FF',
  orange: '#FF9F0A',
  pink: '#FF375F',
  indigo: '#5E5CE6',
  gray: '#8E8E93',
});

const RENT = SYSTEM_DARK.blue;                                    // #0A84FF
const DAYCARE = mixHex(SYSTEM_DARK.orange, SYSTEM_DARK.pink, 0.55); // #FF6639
const TAX = mixHex(SYSTEM_DARK.indigo, SYSTEM_DARK.gray, 0.5);      // #7675BD
const LEFT = '#3DF0A8';
const WHITE = '#FFFFFF';

/** Midnight dark palette matching kit/src/kit/tokens/themes.ts + src/lookdev/palette.ts. */
export const PALETTE = Object.freeze({
  deep: '#050E1D',
  base: '#0A1D38',
  lift: '#143A66',
  floor: mixHex('#0A1D38', '#050E1D', 0.3), // #091930
  surface: '#0C213E',
  well: '#071529',

  ink: WHITE,
  ink2: '#E5EAEF',
  ink3: '#CFD6DE',
  onAccent: '#04130D',
  onBand: '#050E1D',
  neutral: mixHex('#143A66', WHITE, 0.72),

  rent: RENT,
  daycare: DAYCARE,
  tax: TAX,
  left: LEFT,

  rentText: mixHex(RENT, WHITE, 0.4),       // #6CB5FF
  daycareText: mixHex(DAYCARE, WHITE, 0.4), // #FFA388
  taxText: mixHex(TAX, WHITE, 0.4),         // #ADACD7
  leftText: '#40F0AA',

  positive: '#67ECB5',
  warning: '#FFCD73',
  negative: '#FFC7C7',
});

/** Semantic colour lookup by config `colour-role`. */
export const BAND_ROLES = Object.freeze({
  rent: {
    fill: PALETTE.rent,
    text: PALETTE.rentText,
    onFill: PALETTE.onBand,
    litTop: mixHex(PALETTE.rent, WHITE, 0.34),
    litBottom: mixHex(PALETTE.rent, PALETTE.deep, 0.48),
  },
  daycare: {
    fill: PALETTE.daycare,
    text: PALETTE.daycareText,
    onFill: PALETTE.onBand,
    litTop: mixHex(PALETTE.daycare, WHITE, 0.34),
    litBottom: mixHex(PALETTE.daycare, PALETTE.deep, 0.48),
  },
  tax: {
    fill: PALETTE.tax,
    text: PALETTE.taxText,
    onFill: PALETTE.onBand,
    litTop: mixHex(PALETTE.tax, WHITE, 0.34),
    litBottom: mixHex(PALETTE.tax, PALETTE.deep, 0.48),
  },
  left: {
    fill: PALETTE.left,
    text: PALETTE.leftText,
    onFill: PALETTE.onAccent,
    litTop: mixHex(PALETTE.left, WHITE, 0.36),
    litBottom: mixHex(PALETTE.left, PALETTE.deep, 0.44),
  },
});

/** Single shared key-light geometry (315 deg top-left, elevation 55 deg). */
export const LIGHT = Object.freeze({
  angleDeg: 315,
  elevationDeg: 55,
  litDeg: 135, // (315 + 180) % 360
  keyAtPct: { x: 11.1, y: 11.1 },
  cast: { x: 0.248, y: 1.248 },
});

/** Optical tracking table ported from kit/src/kit/tokens/typeScale.ts. */
export const TRACKING_TABLE = Object.freeze([
  [32, -0.01],
  [64, -0.02],
  [96, -0.03],
  [128, -0.037],
  [160, -0.042],
  [200, -0.045],
]);

export const TEXT_TRACKING_TABLE = Object.freeze([
  [30, 0.012],
  [32, 0.01],
  [36, 0.005],
  [40, 0],
]);

export const trackingFor = (sizePx, weight = 700) => {
  const T = TRACKING_TABLE;
  let em = T[T.length - 1][1];
  if (!(sizePx > T[0][0])) {
    em = T[0][1];
  } else {
    for (let i = 1; i < T.length; i++) {
      if (sizePx <= T[i][0]) {
        const [x0, y0] = T[i - 1];
        const [x1, y1] = T[i];
        em = y0 + ((y1 - y0) * (sizePx - x0)) / (x1 - x0);
        break;
      }
    }
  }
  const delta = weight <= 400 ? -0.004 : weight <= 500 ? -0.002 : 0;
  return Math.round((em + delta) * 10000) / 10000;
};

/** Spring presets (seconds) matching src/redesign/tokens.ts + kit/src/kit/motion/ios.ts. */
export const SPRINGS = Object.freeze({
  snappy: { response: 0.4, bounce: 0 },
  smooth: { response: 0.55, bounce: 0 },
  gentle: { response: 0.7, bounce: 0 },
  settle: { response: 0.55, bounce: 0.12 },
  hero: { response: 0.8, bounce: 0.15 },
});

/**
 * Analytical SwiftUI-style iOS spring (kit/src/kit/motion/ios.ts).
 * bounce = 0 is critically damped (monotonic, no overshoot).
 * 0 < bounce <= 0.4 is underdamped with bounded overshoot.
 */
export const iosSpring = (t, response, options = undefined) => {
  const bounce = options?.bounce ?? 0;
  if (t <= 0) return 0;
  const w = (2 * Math.PI) / response;
  if (bounce > 0) {
    const b = Math.min(0.4, bounce);
    const damping = 1 - 2 * b;
    const oscillation = Math.sqrt(4 * b * (1 - b));
    const wd = w * oscillation;
    const ratio = damping / oscillation;
    return 1 - Math.exp(-damping * w * t) * (Math.cos(wd * t) + ratio * Math.sin(wd * t));
  }
  return 1 - (1 + w * t) * Math.exp(-w * t);
};

/** CSS cubic-bezier solver (Newton-Raphson + bisection fallback) from kit/src/kit/motion/ios.ts. */
export const cubicBezier = (x1, y1, x2, y2) => {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sx = (t) => ((ax * t + bx) * t + cx) * t;
  const sy = (t) => ((ay * t + by) * t + cy) * t;
  const dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) {
      const err = sx(t) - x;
      if (Math.abs(err) < 1e-5) return sy(t);
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    let lo = 0;
    let hi = 1;
    t = x;
    for (let i = 0; i < 24; i++) {
      const v = sx(t);
      if (Math.abs(v - x) < 1e-5) break;
      if (v < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return sy(t);
  };
};

/** iOS system ease curve [0.32, 0.72, 0, 1] for odometer roll duration. */
export const iosEase = cubicBezier(0.32, 0.72, 0, 1);

/**
 * Mechanical odometer column position from kit/src/kit/text/NumberText.tsx.
 * Lowest place rolls continuously; higher places hold and carry over the final tenth.
 */
export const columnPosition = (v, placeExp, isLowest) => {
  const x = v / Math.pow(10, placeExp);
  if (isLowest) return x;
  const base = Math.floor(x + 1e-9);
  const frac = x - base;
  return base + Math.min(1, Math.max(0, (frac - 0.9) / 0.1));
};

/** Whether the user requests reduced motion (safe outside browser). */
export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
