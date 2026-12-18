import { chrome, loadData, fmt, COL, svg, text, scale, clear, hBars, tierBadge, defaults, evaluate } from './common.js';
import { PARAMS, pedFatalityProb } from './model.js';

chrome('calc');
const data = await loadData();
const $ = (id) => document.getElementById(id);

const q = new URLSearchParams(location.search);
const state = { v: data.byId[q.get('v')] ? q.get('v') : 'midsize_suv', p: defaults() };
state.p = defaults(data.byId[state.v]);
for (const k of Object.keys(PARAMS)) if (q.has(k) && isFinite(+q.get(k))) state.p[k] = +q.get(k);

function buildControls() {
  $('v').innerHTML = data.vehicles.map((v) => `<option value="${v.id}">${v.name}</option>`).join('');
  const host = $('params');
  host.innerHTML = '';
  for (const [k, [def, lo, hi, step, unit, , label, kind, note]] of Object.entries(PARAMS)) {
    const d = document.createElement('div');
    d.className = 'ctl';
    d.innerHTML = `<label for="p-${k}">${label} <span class="v" id="pv-${k}"></span></label>`
      + `<input type="range" id="p-${k}" min="${lo}" max="${hi}" step="${step}">`
      + `<div class="src"><span class="kind ${kind}">${kind}</span> ${note}</div>`;
    host.appendChild(d);
    $('p-' + k).oninput = () => { state.p[k] = +$('p-' + k).value; render(); };
  }
  $('v').onchange = () => { state.v = $('v').value; state.p = defaults(data.byId[state.v]); render(); };
  $('reset').onclick = () => { state.p = defaults(data.byId[state.v]); render(); };
}

function syncUI() {
  $('v').value = state.v;
  for (const [k, [, , , , unit]] of Object.entries(PARAMS)) {
    $('p-' + k).value = state.p[k];
    const val = state.p[k];
    const disp = unit === 'share' ? fmt.pct(val, 0) : `${fmt.n(val, k === 'c_rr' ? 3 : val % 1 ? 2 : 0)} ${unit}`;
    $('pv-' + k).textContent = disp;
  }
  const base = defaults(data.byId[state.v]);
  const u = new URLSearchParams({ v: state.v });
  for (const [k, val] of Object.entries(state.p)) if (val !== base[k]) u.set(k, val);
  history.replaceState(null, '', '?' + u.toString());
}

function render() {
  syncUI();
  const veh = data.byId[state.v];
  const r = evaluate(veh, state.p);
  const [cls, word] = tierBadge(r.tier);
  $('title').textContent = veh.name;
  $('lede').textContent = veh.note;

  const kpis = [
    [fmt.pct(r.pedProb, 1), `pedestrian fatality @ ${state.p.impact_kmh} km/h`, r.pedProb < 0.25 ? 'good' : 'bad'],
    [`${fmt.n(r.roadWearMult, 1)}×`, 'pavement wear vs. sedan (w⁴)', r.roadWearMult < 2 ? 'good' : 'bad'],
    [`${fmt.n(r.keKj, 0)} kJ`, `${fmt.n(r.keRatio, 2)}× sedan kinetic energy`, ''],
    [fmt.pct(r.partnerShare, 0), 'Δv share pushed onto partner car', ''],
    [`${fmt.n(r.stopDistM, 1)} m`, 'total stopping distance', ''],
    [`${fmt.n(r.annualKwh, 0)} kWh`, `annual EV energy (${fmt.n(r.whKmTotal, 0)} Wh/km)`, ''],
    [`${fmt.n(r.fleetPedRiskMult, 2)}×`, `fleet ped risk at ${fmt.pct(state.p.suv_fleet_share)} SUV`, ''],
  ];
  $('kpis').innerHTML = kpis.map(([b, s, c]) => `<div class="kpi ${c}"><b>${b}</b><span>${s}</span></div>`).join('')
    + `<div class="kpi"><b><span class="chip ${cls}">${word}</span></b><span>${state.p.curb_mass_kg} kg · ${state.p.hood_height_cm} cm</span></div>`;

  // Speed-lethality curve (20 to 80 km/h)
  const spHost = clear($('speed-chart'));
  const W = 540, H = 210, L = 46, R = 16, T = 16, B = 28;
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart' }, spHost);
  const speeds = [20, 30, 40, 50, 60, 70, 80];
  const xS = scale(20, 80, L, W - R);
  const yS = scale(0, 100, H - B, T);
  svg('polyline', {
    points: speeds.map((sp) => `${xS(sp)},${yS(pedFatalityProb(sp, 72) * 100)}`).join(' '),
    fill: 'none', stroke: COL.teal, 'stroke-width': 2, 'stroke-dasharray': '4 3',
  }, s);
  svg('polyline', {
    points: speeds.map((sp) => `${xS(sp)},${yS(pedFatalityProb(sp, state.p.hood_height_cm) * 100)}`).join(' '),
    fill: 'none', stroke: COL.terra, 'stroke-width': 2.5,
  }, s);
  svg('circle', { cx: xS(state.p.impact_kmh), cy: yS(r.pedProb * 100), r: 5.5, fill: COL.terra, stroke: '#fff', 'stroke-width': 1.5 }, s);
  for (const sp of speeds) text(s, xS(sp), H - 8, `${sp}`, { 'text-anchor': 'middle', class: 'lbl' });
  text(s, L + 4, T + 4, '100% fatal', { class: 'lbl' });

  hBars(clear($('wear-chart')), [
    ['Compact Sedan (1,380 kg)', 1.0, COL.teal, 'Reference passenger car'],
    ['Current Subject Vehicle', r.roadWearMult, r.roadWearMult > 4 ? COL.terra : COL.ochre, `${state.p.curb_mass_kg} kg -> (m/1380)^4`],
    ['Fleet Average @ Share', r.fleetWearIndex, COL.indigo, `At ${fmt.pct(state.p.suv_fleet_share)} SUV/pickup share`],
  ], { W: 540, left: 165, unit: (v) => `${fmt.n(v, 1)}× sedan` });
}

buildControls();
render();
