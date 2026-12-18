import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defaults, evaluate, pedFatalityProb } from '../web/js/model.js';

const data = JSON.parse(readFileSync(new URL('../web/data/fleet_stats.json', import.meta.url)));

test('fleet_stats.json has empirical US FARS/CRSS, UK STATS19, and 6 vehicle classes', () => {
  assert.ok(data.us_rates.length >= 5);
  assert.ok(data.uk_ped_rates.length >= 5);
  assert.equal(data.vehicles.length, 6);
});

test('US pickups show higher fatal involvement per 1k CRSS crashes than cars', () => {
  const car = data.us_rates.find((r) => r.cls === 'car');
  const pk = data.us_rates.find((r) => r.cls === 'pickup');
  assert.ok(pk.rel_to_car > car.rel_to_car * 1.4);
});

test('UK STATS19 shows light vans & HGVs have higher pedestrian fatality % than cars', () => {
  const car = data.uk_ped_rates.find((r) => r.cls === 'car_taxi');
  const van = data.uk_ped_rates.find((r) => r.cls === 'van_light');
  const hgv = data.uk_ped_rates.find((r) => r.cls === 'hgv');
  assert.ok(van.fatal_pct > car.fatal_pct);
  assert.ok(hgv.fatal_pct > car.fatal_pct * 5);
});

test('AASHO fourth-power law gives ~11.6x pavement wear for 2550 kg pickup vs 1380 kg sedan', () => {
  const sed = data.vehicles.find((v) => v.id === 'compact_sedan');
  const pk = data.vehicles.find((v) => v.id === 'full_pickup');
  const rs = evaluate(sed, defaults(sed));
  const rp = evaluate(pk, defaults(pk));
  assert.ok(Math.abs(rs.roadWearMult - 1.0) < 1e-6);
  assert.ok(rp.roadWearMult > 10 && rp.roadWearMult < 14, `got ${rp.roadWearMult}`);
});

test('pedestrian fatality probability rises monotonically with speed', () => {
  assert.ok(pedFatalityProb(30, 72) < pedFatalityProb(50, 72));
  assert.ok(pedFatalityProb(50, 72) < pedFatalityProb(70, 72));
});

test('higher front hood height increases pedestrian fatality probability at same speed', () => {
  assert.ok(pedFatalityProb(48, 120) > pedFatalityProb(48, 72));
});

test('heavy vehicle imposes >50% of collision delta-V onto lighter sedan partner', () => {
  const pk = data.vehicles.find((v) => v.id === 'full_pickup');
  const r = evaluate(pk, defaults(pk));
  assert.ok(r.partnerShare > 0.60);
  assert.ok(r.partnerHarmRatio > 2.0);
});

test('kinetic energy scales linearly with curb mass at fixed speed', () => {
  const v = data.vehicles[0];
  const r1 = evaluate(v, { ...defaults(v), curb_mass_kg: 1500 });
  const r2 = evaluate(v, { ...defaults(v), curb_mass_kg: 3000 });
  assert.ok(Math.abs(r2.keKj - 2 * r1.keKj) < 1e-6);
});

test('stopping distance increases more than linearly with speed', () => {
  const v = data.vehicles[0];
  const r30 = evaluate(v, { ...defaults(v), impact_kmh: 30 });
  const r60 = evaluate(v, { ...defaults(v), impact_kmh: 60 });
  assert.ok(r60.stopDistM > 2.3 * r30.stopDistM);
});

test('higher fleet SUV share raises fleet pedestrian risk and road wear', () => {
  const v = data.vehicles[0];
  const rLo = evaluate(v, { ...defaults(v), suv_fleet_share: 0.15 });
  const rHi = evaluate(v, { ...defaults(v), suv_fleet_share: 0.80 });
  assert.ok(rHi.fleetPedRiskMult > rLo.fleetPedRiskMult);
  assert.ok(rHi.fleetWearIndex > rLo.fleetWearIndex * 2);
});

test('heavier curb mass raises annual EV energy consumption', () => {
  const sed = data.vehicles.find((v) => v.id === 'compact_sedan');
  const suv = data.vehicles.find((v) => v.id === 'heavy_ev_suv');
  const rs = evaluate(sed, defaults(sed));
  const re = evaluate(suv, defaults(suv));
  assert.ok(re.annualKwh > rs.annualKwh * 1.5);
});

test('all 6 vehicle archetypes evaluate cleanly', () => {
  for (const v of data.vehicles) {
    const r = evaluate(v, defaults(v));
    assert.ok(Number.isFinite(r.pedProb) && r.pedProb > 0 && r.pedProb < 1);
    assert.ok(Number.isFinite(r.roadWearMult) && r.roadWearMult > 0);
  }
});
