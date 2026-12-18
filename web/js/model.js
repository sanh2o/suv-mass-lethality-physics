// Canonical collision-momentum, pedestrian fatality, road-wear (w^4) & EV energy model
// for SUV Mass, Road Wear & Lethality Physics.

export const PARAMS = {
  impact_kmh:      [48,   20,   80,   2,    'km/h',   'crash',  'Urban impact / cruise speed',    'ours',    'City arterial impact speed (30–60 km/h)'],
  curb_mass_kg:    [1880, 180,  3600, 50,   'kg',     'sourced','Subject vehicle curb mass',      'sourced', '1,380 kg sedan vs. 1,880 kg SUV vs. 2,550+ kg pickup/EV'],
  hood_height_cm:  [96,   60,   140,  2,    'cm',     'sourced','Front hood / leading edge height', 'sourced', 'IIHS: blunt >100 cm hoods shift impacts from legs to chest/head'],
  partner_mass_kg: [1380, 800,  3000, 50,   'kg',     'ours',   'Struck partner car mass',        'ours',    'Mass of the other passenger car in a two-vehicle collision'],
  suv_fleet_share: [0.55, 0.10, 0.90, 0.05, 'share',  'ours',   'Fleet SUV / pickup share',       'ours',    'Share of passenger fleet shifted from sedans to heavy SUVs/pickups'],
  annual_km:       [15000,5000, 40000,1000, 'km/yr',  'ours',   'Annual vehicle distance',          'ours',    'Typical annual urban/suburban mileage'],
  c_rr:            [0.011,0.007,0.018,0.001,'—',      'sourced','Tyre rolling resistance',          'sourced', 'Passenger tyre rolling coefficient'],
  mu_brake:        [0.75, 0.35, 0.95, 0.05, '—',      'sourced','Road-tyre braking friction μ',     'sourced', 'Dry asphalt (~0.75–0.85) vs. wet (~0.40–0.55)'],
  reaction_s:      [1.2,  0.5,  2.5,  0.1,  's',      'sourced','Driver perception-reaction time',  'sourced', 'AASHTO design perception-brake reaction time'],
};

export function defaults(v = null) {
  const o = {};
  for (const [k, def] of Object.entries(PARAMS)) o[k] = def[0];
  if (v) {
    o.curb_mass_kg = v.mass_kg;
    o.hood_height_cm = v.hood_cm;
  }
  return o;
}

// Tefft (2013) logistic pedestrian fatality risk calibrated at 1.0× for a 72 cm sedan hood,
// scaled by IIHS hood-height geometry hazard ratio (+~44% at 105+ cm vs <=75 cm).
export function pedFatalityProb(speedKmh, hoodCm) {
  const z = -6.12 + 0.098 * speedKmh; // ~5% @ 32 km/h, ~22% @ 48 km/h, ~62% @ 65 km/h
  const baseP = 1 / (1 + Math.exp(-z));
  const hoodMult = 1 + Math.max(-0.25, (hoodCm - 72) * 0.0145);
  return Math.min(0.99, baseP * hoodMult);
}

export function evaluate(vehicle, p = defaults(vehicle)) {
  const vMs = p.impact_kmh / 3.6;
  const g = 9.80665;

  // Kinetic energy (kJ) at urban speed
  const keKj = (0.5 * p.curb_mass_kg * vMs * vMs) / 1000;
  const sedanKeKj = (0.5 * 1380 * vMs * vMs) / 1000;
  const keRatio = keKj / sedanKeKj;

  // Pedestrian fatality probability
  const pedProb = pedFatalityProb(p.impact_kmh, p.hood_height_cm);
  const sedanPedProb = pedFatalityProb(p.impact_kmh, 72);
  const pedRelRisk = pedProb / sedanPedProb;

  // Two-vehicle inelastic head-on momentum transfer (delta-V ratio)
  // Partner car experiences deltaV_partner = m_subject / (m_subject + m_partner) * v_rel
  const partnerShare = p.curb_mass_kg / (p.curb_mass_kg + p.partner_mass_kg);
  const subjectShare = p.partner_mass_kg / (p.curb_mass_kg + p.partner_mass_kg);
  // Joksch fourth-power crash fatality scaling on delta-V: (dv_partner / dv_subject)^3.5 proxy
  const partnerHarmRatio = Math.pow(partnerShare / Math.max(0.05, subjectShare), 2.5);

  // AASHO Fourth-Power Law for pavement damage per pass (relative to 1,380 kg sedan, 2 axles)
  const axleLoadRatio = p.curb_mass_kg / 1380;
  const roadWearMult = Math.pow(axleLoadRatio, 4);

  // Stopping distance (perception + braking)
  const stopDistM = vMs * p.reaction_s + (vMs * vMs) / (2 * p.mu_brake * g);

  // EV propulsion energy (Wh/km) decomposed into rolling resistance (linear in mass) + aero drag (Cd*A) + drivetrain
  const whKmRolling = (p.curb_mass_kg * g * p.c_rr) / 3600 * 1000 / 0.85; // Wh/km at wheel/drivetrain
  const cda = vehicle ? vehicle.cd_a_m2 : 0.78;
  const whKmAero = (0.5 * 1.225 * cda * vMs * vMs) / 3600 * 1000 / 0.85;
  const whKmTotal = whKmRolling + whKmAero + 18; // +18 Wh/km aux
  const annualKwh = (whKmTotal * p.annual_km) / 1000;

  // Fleet shift effect (moving from 15% SUV/pickup to p.suv_fleet_share across 100k urban fleet)
  const avgMassAtShare = (1 - p.suv_fleet_share) * 1380 + p.suv_fleet_share * 2200;
  const avgMassBaseline = 0.85 * 1380 + 0.15 * 2200;
  const fleetWearIndex = Math.pow(avgMassAtShare / 1380, 4);
  const fleetPedRiskMult = ((1 - p.suv_fleet_share) * 1.0 + p.suv_fleet_share * 1.52) / (0.85 * 1.0 + 0.15 * 1.52);

  let tier = 'moderate-footprint';
  if (pedRelRisk >= 1.45 || roadWearMult >= 5.0) tier = 'high-external-cost';
  else if (pedRelRisk <= 1.05 && roadWearMult <= 1.2) tier = 'low-external-cost';

  return {
    vehicle, p,
    keKj,
    keRatio,
    pedProb,
    pedRelRisk,
    partnerShare,
    subjectShare,
    partnerHarmRatio,
    roadWearMult,
    stopDistM,
    whKmTotal,
    annualKwh,
    avgMassAtShare,
    avgMassBaseline,
    fleetWearIndex,
    fleetPedRiskMult,
    tier,
  };
}
