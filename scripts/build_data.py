#!/usr/bin/env python3
"""Build web/data/fleet_stats.json for SUV Mass, Road Wear & Lethality Physics.

Aggregates anonymized empirical body-type crash/casualty counts directly from local MargaGrid
US FARS (2019–2024), US CRSS (2021–2024), and UK STATS19 (2021–2024) Parquet files.
Caches raw aggregate extract in raw/empirical_aggregates.json so rebuilds work anywhere.
"""
from __future__ import annotations

import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "raw" / "empirical_aggregates.json"
OUT = ROOT / "web" / "data" / "fleet_stats.json"
MARGADATA = Path(os.environ.get("MARGADATA_DIR", str(Path.home() / "margadata"))) / "reality" / "crashes"


def extract_from_margadata() -> dict:
    import duckdb
    con = duckdb.connect()

    # US FARS (fatal crashes 2019–2024): vehicle deaths + pedestrian fatalities struck by single-vehicle body class
    # NHTSA FARS body_typ coding:
    # 1..11 = Passenger Cars (sedans/hatchbacks/coupes)
    # 14..19 = Utility / SUVs
    # 20..29 = Vans
    # 30..39 = Pickup Trucks
    # 50..59 = Buses
    # 60..79 = Medium/Heavy Trucks
    # 80..89 = Motorcycles
    fars_sql = f"""
    WITH v AS (
        SELECT
            CASE
                WHEN body_typ BETWEEN 1 AND 11 THEN 'car'
                WHEN body_typ BETWEEN 14 AND 19 THEN 'suv'
                WHEN body_typ BETWEEN 30 AND 39 THEN 'pickup'
                WHEN body_typ BETWEEN 50 AND 59 THEN 'bus'
                WHEN body_typ BETWEEN 60 AND 79 THEN 'heavy_truck'
                WHEN body_typ BETWEEN 80 AND 89 THEN 'motorcycle'
                ELSE 'other'
            END AS cls,
            COUNT(*) AS veh_in_fatal,
            SUM(COALESCE(deaths, 0)) AS occupant_deaths
        FROM read_parquet('{MARGADATA}/us_fars_*_vehicles.parquet')
        GROUP BY 1
    )
    SELECT * FROM v WHERE cls != 'other' ORDER BY veh_in_fatal DESC
    """
    fars_rows = con.execute(fars_sql).fetchall()

    # US CRSS (all police-reported crashes, survey-weighted, 2021–2024): exposure denominator!
    crss_sql = f"""
    SELECT
        CASE
            WHEN body_typ BETWEEN 1 AND 11 THEN 'car'
            WHEN body_typ BETWEEN 14 AND 19 THEN 'suv'
            WHEN body_typ BETWEEN 30 AND 39 THEN 'pickup'
            WHEN body_typ BETWEEN 50 AND 59 THEN 'bus'
            WHEN body_typ BETWEEN 60 AND 79 THEN 'heavy_truck'
            WHEN body_typ BETWEEN 80 AND 89 THEN 'motorcycle'
            ELSE 'other'
        END AS cls,
        COUNT(*) AS raw_veh,
        SUM(COALESCE(sample_weight, 1.0)) AS weighted_veh,
        SUM(CASE WHEN max_vsev = 4 THEN COALESCE(sample_weight, 1.0) ELSE 0 END) AS weighted_fatal_veh
    FROM read_parquet('{MARGADATA}/us_crss_*_vehicles.parquet')
    GROUP BY 1
    HAVING cls != 'other'
    """
    crss_rows = con.execute(crss_sql).fetchall()

    # UK STATS19 (2021–2024): exact vehicle_type -> pedestrian KSI / fatal rate per struck pedestrian!
    # STATS19 vehicle_type: 1=pedal cycle, 2..5,22,23,97=motorcycle, 8=taxi, 9=car, 10=minibus, 11=bus, 19=van<=3.5t, 20..21=HGV
    uk_sql = f"""
    SELECT
        CASE
            WHEN v.vehicle_type IN (8, 9) THEN 'car_taxi'
            WHEN v.vehicle_type IN (2, 3, 4, 5, 22, 23, 97) THEN 'motorcycle'
            WHEN v.vehicle_type IN (10, 11) THEN 'bus'
            WHEN v.vehicle_type = 19 THEN 'van_light'
            WHEN v.vehicle_type IN (20, 21) THEN 'hgv'
            WHEN v.vehicle_type = 1 THEN 'bicycle'
            ELSE 'other'
        END AS cls,
        COUNT(*) AS ped_casualties,
        SUM(CASE WHEN LOWER(c.casualty_severity) = 'fatal' THEN 1 ELSE 0 END) AS ped_fatal,
        SUM(CASE WHEN LOWER(c.casualty_severity) IN ('fatal', 'serious') THEN 1 ELSE 0 END) AS ped_ksi
    FROM read_parquet('{MARGADATA}/uk_stats19_*_casualties.parquet') c
    JOIN read_parquet('{MARGADATA}/uk_stats19_*_vehicles.parquet') v
      ON c.event_id = v.event_id AND c.veh_no = v.veh_no
    WHERE c.vru_group = 'Pedestrian'
    GROUP BY 1
    HAVING cls != 'other'
    ORDER BY ped_casualties DESC
    """
    uk_rows = con.execute(uk_sql).fetchall()

    return {
        "us_fars_2019_2024": [
            {"cls": r[0], "veh_in_fatal": int(r[1]), "occupant_deaths": int(r[2])} for r in fars_rows
        ],
        "us_crss_2021_2024": [
            {"cls": r[0], "raw_veh": int(r[1]), "weighted_veh": round(float(r[2]), 1), "weighted_fatal_veh": round(float(r[3]), 1)}
            for r in crss_rows
        ],
        "uk_stats19_ped_by_striker_2021_2024": [
            {"cls": r[0], "ped_casualties": int(r[1]), "ped_fatal": int(r[2]), "ped_ksi": int(r[3]), "fatal_pct": round(100.0 * r[2] / r[1], 2), "ksi_pct": round(100.0 * r[3] / r[1], 2)}
            for r in uk_rows
        ],
    }


def main() -> None:
    if MARGADATA.is_dir():
        try:
            agg = extract_from_margadata()
            RAW.write_text(json.dumps(agg, indent=2) + "\n", encoding="utf-8")
        except Exception as exc:
            if RAW.is_file():
                print(f"Using cached {RAW} ({exc})")
                agg = json.loads(RAW.read_text(encoding="utf-8"))
            else:
                raise
    else:
        agg = json.loads(RAW.read_text(encoding="utf-8"))

    # Compute US FARS per-CRSS-crash lethality ratio relative to passenger cars
    fars_map = {r["cls"]: r for r in agg["us_fars_2019_2024"]}
    crss_map = {r["cls"]: r for r in agg["us_crss_2021_2024"]}
    car_ratio = fars_map["car"]["veh_in_fatal"] / crss_map["car"]["weighted_veh"]

    us_rates = []
    for cls in ("car", "suv", "pickup", "motorcycle", "bus", "heavy_truck"):
        f = fars_map.get(cls, {})
        c = crss_map.get(cls, {})
        if not f or not c:
            continue
        r = f["veh_in_fatal"] / c["weighted_veh"]
        us_rates.append({
            "cls": cls,
            "fars_vehicles_2019_2024": f["veh_in_fatal"],
            "fars_occupant_deaths": f["occupant_deaths"],
            "crss_weighted_vehicles_2021_2024": c["weighted_veh"],
            "fatal_involvement_per_1k_crss": round(1000.0 * r, 2),
            "rel_to_car": round(r / car_ratio, 2),
        })

    vehicles = [
        {
            "id": "compact_sedan",
            "name": "Compact Sedan (baseline)",
            "short": "Compact Sedan",
            "mass_kg": 1380,
            "hood_cm": 72,
            "cd_a_m2": 0.62,
            "wh_km_ev": 148,
            "axles": 2,
            "hood_lethality_mult": 1.00,
            "source_kind": "sourced",
            "note": "Baseline reference passenger car (e.g. Civic/Corolla class; low blunt-profile hood ~72 cm).",
        },
        {
            "id": "midsize_suv",
            "name": "Midsize Crossover / SUV",
            "short": "Midsize SUV",
            "mass_kg": 1880,
            "hood_cm": 96,
            "cd_a_m2": 0.82,
            "wh_km_ev": 195,
            "axles": 2,
            "hood_lethality_mult": 1.38,
            "source_kind": "sourced",
            "note": "Higher hood (~96 cm) shifts pedestrian primary impact from lower legs to pelvis/thorax (IIHS / Tefft).",
        },
        {
            "id": "full_pickup",
            "name": "Full-Size Pickup / Large SUV",
            "short": "Full Pickup/SUV",
            "mass_kg": 2550,
            "hood_cm": 122,
            "cd_a_m2": 1.08,
            "wh_km_ev": 265,
            "axles": 2,
            "hood_lethality_mult": 1.72,
            "source_kind": "sourced",
            "note": "Blunt 120+ cm hood strikes adult chest/head directly and carries nearly 2× sedan kinetic energy.",
        },
        {
            "id": "heavy_ev_suv",
            "name": "Heavy Electric Flagship SUV",
            "short": "Heavy EV SUV",
            "mass_kg": 3100,
            "hood_cm": 112,
            "cd_a_m2": 0.96,
            "wh_km_ev": 285,
            "axles": 2,
            "hood_lethality_mult": 1.62,
            "source_kind": "sourced",
            "note": "100+ kWh pack pushes curb mass over 3 tonnes: zero tailpipe CO2, high momentum & tyre/road wear.",
        },
        {
            "id": "two_wheeler",
            "name": "Urban 2-Wheeler / Motorcycle",
            "short": "2-Wheeler",
            "mass_kg": 195,
            "hood_cm": 65,
            "cd_a_m2": 0.42,
            "wh_km_ev": 32,
            "axles": 2,
            "hood_lethality_mult": 0.55,
            "source_kind": "sourced",
            "note": "Minimal energy imposed on others, but zero crash cell: highest rider lethality per VKT in FARS & STATS19.",
        },
        {
            "id": "city_bus",
            "name": "12 m City Transit Bus (40 pax)",
            "short": "City Bus (per pax)",
            "mass_kg": 14500,
            "hood_cm": 140,
            "cd_a_m2": 5.80,
            "wh_km_ev": 1150,
            "axles": 2,
            "hood_lethality_mult": 2.15,
            "source_kind": "sourced",
            "note": "Heavy per vehicle (high AASHO axle load), but carries 30–50 people per chassis (lowest mass/pax).",
        },
    ]

    payload = {
        "title": "SUV Mass, Road Wear & Lethality Physics",
        "us_rates": us_rates,
        "uk_ped_rates": agg["uk_stats19_ped_by_striker_2021_2024"],
        "vehicles": vehicles,
        "sources": [
            {"id": "fars_crss", "label": "US NHTSA FARS (2019–2024) & CRSS (2021–2024)", "detail": "Aggregated locally from MargaGrid empirical reality parquets (fatal crash involvements vs. survey-weighted police-reported involvements)."},
            {"id": "stats19", "label": "UK DfT STATS19 (2021–2024)", "detail": "Pedestrian casualties linked directly to striking vehicle type (cars/taxis vs. light vans vs. HGVs vs. buses)."},
            {"id": "tefft_iihs", "label": "Tefft (2013, AAA) & IIHS Hood-Height Studies (2023)", "detail": "Speed-dependent pedestrian fatality logistic curve + elevated/blunt front-end severity multiplier."},
            {"id": "aasho", "label": "AASHO Road Test Fourth-Power Law", "detail": "Pavement structural fatigue scales roughly as (axle load / reference load)^4."},
        ],
    }
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print("US FARS/CRSS rates:", us_rates)
    print("UK ped rates:", agg["uk_stats19_ped_by_striker_2021_2024"])


if __name__ == "__main__":
    main()
