/**
 * Hub page renderer for index.html.
 * Reads `/calculators.json` manifest (zero build step, zero hard-coded video data).
 */

const loadManifest = async (url = '/calculators.json') => {
  const candidates = [url, './calculators.json'];
  let lastErr = null;
  for (const candidate of candidates) {
    try {
      const res = await fetch(candidate, { cache: 'no-cache' });
      if (res.ok) return await res.json();
      lastErr = new Error(`HTTP ${res.status} for ${candidate}`);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Could not load calculators manifest.');
};

export const mountHub = async ({ manifestUrl = '/calculators.json', rootSelector = '#app' } = {}) => {
  const root = document.querySelector(rootSelector);
  if (!root) return;

  try {
    const manifest = await loadManifest(manifestUrl);
    const items = Array.isArray(manifest.calculators) ? manifest.calculators : [];

    if (manifest.siteName) {
      document.title = manifest.siteName;
    }

    root.innerHTML = '';
    const shell = document.createElement('div');
    shell.className = 'app-shell';

    const skip = document.createElement('a');
    skip.className = 'skip-link';
    skip.href = '#hub-main';
    skip.textContent = 'Skip to calculators';
    shell.appendChild(skip);

    // Header
    const header = document.createElement('header');
    header.style.display = 'flex';
    header.style.flexDirection = 'column';
    header.style.gap = 'clamp(1rem, 2.2vw, 1.5rem)';

    const topbar = document.createElement('div');
    topbar.className = 'site-topbar';

    const brand = document.createElement('a');
    brand.className = 'brand-link';
    brand.href = '/';
    const mark = document.createElement('span');
    mark.className = 'brand-mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.innerHTML = '<span></span><span></span><span></span>';
    const word = document.createElement('span');
    word.textContent = 'PayRanked';
    brand.append(mark, word);

    const badge = document.createElement('span');
    badge.className = 'basis-badge tnum';
    badge.textContent = `${items.length} ${items.length === 1 ? 'calculator' : 'calculators'} live`;

    topbar.append(brand, badge);

    const hero = document.createElement('div');
    hero.className = 'hero-header';

    const eyebrow = document.createElement('p');
    eyebrow.className = 'eyebrow';
    eyebrow.innerHTML = '<span class="eyebrow-dot" aria-hidden="true"></span>Interactive tools';

    const h1 = document.createElement('h1');
    h1.className = 'page-title';
    h1.textContent = manifest.siteName || 'PayRanked Calculators';

    const tag = document.createElement('p');
    tag.className = 'hook-line';
    tag.textContent = manifest.siteTagline || 'Run the numbers from each PayRanked video with your own city and budget.';

    hero.append(eyebrow, h1, tag);
    header.append(topbar, hero);
    shell.appendChild(header);

    // Main cards grid
    const main = document.createElement('main');
    main.id = 'hub-main';
    main.style.display = 'flex';
    main.style.flexDirection = 'column';
    main.style.gap = 'clamp(1.5rem, 3vw, 2.25rem)';

    const grid = document.createElement('section');
    grid.className = 'hub-grid';
    grid.setAttribute('aria-label', 'Available calculators');

    for (const calc of items) {
      const card = document.createElement('a');
      card.className = 'panel hub-card';
      card.href = calc.path || `/calculators/${calc.slug}/`;

      const top = document.createElement('div');
      top.className = 'hub-card-top';

      const meta = document.createElement('div');
      meta.className = 'hub-card-meta';

      const eye = document.createElement('span');
      eye.className = 'eyebrow';
      eye.innerHTML = '<span class="eyebrow-dot" aria-hidden="true"></span>';
      eye.append(document.createTextNode(calc.eyebrow || calc.slug));

      const slugTag = document.createElement('span');
      slugTag.className = 'basis-badge';
      slugTag.textContent = `/${calc.slug}`;

      meta.append(eye, slugTag);

      const title = document.createElement('h2');
      title.className = 'hub-card-title';
      title.textContent = calc.title;

      const summary = document.createElement('p');
      summary.className = 'hub-card-summary';
      summary.textContent = calc.summary;

      top.append(meta, title, summary);

      // Decorative mini slab representing the preview proportions if supplied in manifest
      const middle = document.createElement('div');
      middle.style.display = 'flex';
      middle.style.flexDirection = 'column';
      middle.style.gap = '0.7rem';

      if (Array.isArray(calc.previewShares) && calc.previewShares.length > 0) {
        const mini = document.createElement('div');
        mini.className = 'hub-mini-slab';
        mini.setAttribute('aria-hidden', 'true');
        for (const seg of calc.previewShares) {
          const sp = document.createElement('span');
          sp.style.flex = `${seg.share} 1 0%`;
          sp.style.background = `var(--band-${seg.role})`;
          mini.appendChild(sp);
        }
        middle.appendChild(mini);
      }

      if (calc.highlightStat) {
        const stat = document.createElement('div');
        stat.className = 'hub-card-stat';
        const num = document.createElement('span');
        num.className = 'hub-card-stat-num tnum';
        num.textContent = calc.highlightStat;
        const lbl = document.createElement('span');
        lbl.className = 'hub-card-stat-label';
        lbl.textContent = calc.highlightLabel || '';
        stat.append(num, lbl);
        middle.appendChild(stat);
      }

      const foot = document.createElement('div');
      foot.className = 'hub-card-foot';
      const ver = document.createElement('span');
      ver.className = 'tnum';
      ver.textContent = `${calc.formulaVersion || 'v1'} \u00B7 As of ${calc.asOfDate}`;
      const cta = document.createElement('span');
      cta.className = 'hub-card-cta';
      cta.textContent = 'Open calculator \u2192';
      foot.append(ver, cta);

      card.append(top, middle, foot);
      grid.appendChild(card);
    }

    main.appendChild(grid);

    // Concise principles strip
    const principles = document.createElement('section');
    principles.className = 'hub-principles';
    principles.setAttribute('aria-label', 'How these calculators work');

    const pillars = [
      {
        title: 'Any city, any numbers',
        body: 'Quick-fill from the video\u2019s verified cities, type your own city label, or calculate purely from raw numbers.',
      },
      {
        title: 'Private by default',
        body: 'Every number runs client-side inside your browser. No login, no database, no server round-trips, no tracking.',
      },
      {
        title: 'Sources linked & versioned',
        body: 'Every constant matches the companion video\u2019s public data files, tagged with its formula version and as-of date.',
      },
    ];

    for (const p of pillars) {
      const box = document.createElement('div');
      box.className = 'principle-item';
      const h3 = document.createElement('h3');
      h3.textContent = p.title;
      const para = document.createElement('p');
      para.textContent = p.body;
      box.append(h3, para);
      principles.appendChild(box);
    }
    main.appendChild(principles);
    shell.appendChild(main);

    // Footer
    const footer = document.createElement('footer');
    footer.className = 'site-footer';
    const fb = document.createElement('div');
    fb.className = 'footer-bottom';
    const left = document.createElement('span');
    left.textContent = 'PayRanked series \u00B7 General information, not tax or financial advice.';
    const right = document.createElement('span');
    right.textContent = 'More video calculators added here as each episode publishes.';
    fb.append(left, right);
    footer.appendChild(fb);
    shell.appendChild(footer);

    root.appendChild(shell);
  } catch (err) {
    root.innerHTML = `
      <div class="app-shell">
        <div class="panel status-panel" role="alert">
          <h1 class="panel-heading">Could not load calculators</h1>
          <p class="panel-sub">${String(err?.message || err)}</p>
        </div>
      </div>
    `;
  }
};
