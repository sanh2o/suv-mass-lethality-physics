import { chrome, loadData, fmt, COL, hBars, tierBadge, defaults, evaluate } from './common.js';

chrome('index');
const data = await loadData();

const LABELS = {
  car: 'Passenger Car', suv: 'SUV / Utility', pickup: 'Pickup Truck',
  heavy_truck: 'Heavy Truck', bus: 'Transit Bus', motorcycle: 'Motorcycle',
  car_taxi: 'Car / Taxi', van_light: 'Light Van (<=3.5t)', hgv: 'Heavy Goods (HGV)', bicycle: 'Bicycle',
};

hBars(document.getElementById('us-chart'), data.us_rates.filter((r) => r.cls !== 'motorcycle').map((r) => [
  LABELS[r.cls] || r.cls,
  r.rel_to_car,
  r.rel_to_car > 1.3 ? COL.terra : r.rel_to_car > 1.0 ? COL.ochre : COL.teal,
  `<b>${LABELS[r.cls] || r.cls}</b><br>FARS fatal vehicles: ${fmt.n(r.fars_vehicles_2019_2024)} · CRSS weighted: ${fmt.n(r.crss_weighted_vehicles_2021_2024)}<br>${r.fatal_involvement_per_1k_crss} fatal involvements per 1,000 crashes`,
]), { W: 540, left: 140, unit: (v) => `${fmt.n(v, 2)}× car` });

hBars(document.getElementById('uk-chart'), data.uk_ped_rates.map((r) => [
  LABELS[r.cls] || r.cls,
  r.fatal_pct,
  r.fatal_pct > 5 ? COL.terra : r.fatal_pct > 2 ? COL.ochre : COL.teal,
  `<b>${LABELS[r.cls] || r.cls}</b><br>${fmt.n(r.ped_fatal)} fatal / ${fmt.n(r.ped_casualties)} struck pedestrians (${r.ksi_pct}% KSI)`,
]), { W: 540, left: 140, unit: (v) => `${fmt.n(v, 2)}% fatal` });

const host = document.getElementById('cards');
for (const v of data.vehicles) {
  const r = evaluate(v, defaults(v));
  const [cls, word] = tierBadge(r.tier);
  const el = document.createElement('article');
  el.className = 'card cor';
  el.innerHTML = `
    <div>
      <span class="chip ${cls}">${word}</span>
      <h3 style="margin-top:8px">${v.name}</h3>
      <div class="where">${fmt.n(v.mass_kg)} kg · ${v.hood_cm} cm hood</div>
    </div>
    <p class="small">${v.note}</p>
    <div class="stats">
      <div class="stat"><b>${fmt.n(r.keKj, 0)} kJ</b><span>KE at 48 km/h</span></div>
      <div class="stat"><b>${fmt.pct(r.pedProb, 1)}</b><span>ped. fatality (48 km/h)</span></div>
      <div class="stat"><b>${fmt.n(r.roadWearMult, 1)}×</b><span>pavement wear (w⁴)</span></div>
    </div>
    <div><a class="btn ghost" href="calculator.html?v=${v.id}">Simulate collision &amp; fleet →</a></div>
  `;
  host.appendChild(el);
}

document.getElementById('findings').innerHTML = [
  ['1. The w⁴ pothole multiplier', 'Doubling axle weight does not double road wear—it multiplies pavement fatigue by 16× under the AASHO fourth-power law. A 2,550 kg pickup causes ≈ 11.6× the wear of a 1,380 kg sedan.'],
  ['2. Crash safety is asymmetric (arms race)', 'In US FARS (2019–2024), SUV occupants die in 50% of fatal-crash involvements vs. 62% for sedans—yet pickups record 1.62× fatal-crash involvement per CRSS crash because heavier, taller front ends transfer Δv onto smaller partners and pedestrians.'],
  ['3. UK STATS19 confirms front-end escalation', 'Across 72,195 struck pedestrians in UK STATS19 (2021–2024), light vans kill 2.81% vs. 1.82% for cars (+54%), and heavy goods vehicles kill 16.91% (9.3×).'],
].map(([t, b]) => `<div class="card"><h3>${t}</h3><p class="small" style="color:var(--ink2)">${b}</p></div>`).join('');
