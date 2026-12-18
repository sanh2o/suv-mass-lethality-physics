# SUV Mass, Road Wear & Lethality Physics

**When passenger cars grow 400 kg heavier and 20 cm taller at the hood, what happens to pedestrian survival, collision momentum transfer, road potholes, and EV battery energy?**

An open empirical & physics study combining aggregated US NHTSA FARS (2019–2024), US CRSS (2021–2024), and UK DfT STATS19 (2021–2024) vehicle-class crash statistics with pedestrian impact logits, momentum conservation, AASHO fourth-power pavement wear, stopping distance, and EV energy consumption.

Site: https://sanh2o.github.io/suv-mass-lethality-physics/

## Run & verify locally

```bash
node --test tests/*.test.mjs
node scripts/results.mjs
python3 scripts/qa_domain.py
python3 -m http.server -d web 8000
```

## Licence

Code: MIT. Text, figures, and derived aggregate tables: CC BY 4.0. US FARS/CRSS is public domain (NHTSA); UK STATS19 is licensed under UK Open Government Licence v3.0. See [`LICENSE`](LICENSE).
