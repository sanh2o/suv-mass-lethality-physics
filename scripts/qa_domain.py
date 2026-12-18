#!/usr/bin/env python3
"""Domain QA invariants for SUV Mass, Road Wear & Lethality Physics."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = json.loads((ROOT / "web" / "data" / "fleet_stats.json").read_text(encoding="utf-8"))

assert len(DATA["vehicles"]) == 6
assert len(DATA["us_rates"]) >= 5
assert len(DATA["uk_ped_rates"]) >= 5
for r in DATA["uk_ped_rates"]:
    assert 0 <= r["fatal_pct"] <= 100
    assert r["ped_fatal"] <= r["ped_ksi"] <= r["ped_casualties"]
print("OK: empirical FARS/CRSS & STATS19 invariants verified")
