import { renderChrome, fmt, COL, svg, text, scale, hBars, clear, hover } from './kit.js';
import { defaults, evaluate } from './model.js';

export const REPO = 'https://github.com/sanh2o/suv-mass-lethality-physics';

export async function loadData() {
  const r = await fetch('data/fleet_stats.json');
  const d = await r.json();
  d.byId = Object.fromEntries(d.vehicles.map((v) => [v.id, v]));
  return d;
}

export function chrome(active) {
  renderChrome({
    brandMain: 'SUV Mass',
    brandSub: '· Safety & Road Physics',
    repo: REPO,
    tabs: [
      ['index', 'index.html', 'Fleet & Physics'],
      ['calc', 'calculator.html', 'Calculator'],
      ['methods', 'methods.html', 'Methods &amp; sources'],
    ],
    active,
    footerHtml: `Independent empirical road-physics study under <a href="https://sanh2o.github.io/">sanh2o</a>.
      Empirical crash statistics aggregated from US NHTSA FARS (2019–2024), CRSS (2021–2024), and UK DfT STATS19 (2021–2024).
      Computed in your browser from <a href="${REPO}/blob/main/web/js/model.js">one model file</a>. Code MIT, text and data CC BY 4.0.`,
  });
}

export function tierBadge(t) {
  if (t === 'low-external-cost') return ['good', 'low external risk'];
  if (t === 'moderate-footprint') return ['warn', 'elevated footprint'];
  return ['bad', 'high external cost'];
}

export { fmt, COL, svg, text, scale, hBars, clear, hover, defaults, evaluate };
