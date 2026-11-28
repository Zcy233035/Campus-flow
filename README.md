# Campus Flow Lab

An offline 3D pedestrian-flow simulator for the CityU YEUNG 3/F entrance (public hall → four access
gates → four escalators to 4/F). It compares **four ways of setting gate and escalator directions**
on identical, seeded crowds. GE2340 *AI: Past, Present, and Future* course project, Semester A 2026/27.

![Simulator: morning peak under strategy 4](results/screenshot-v1.6.jpg)

## Run it

- **No install:** download `dist/Campus-Flow-Lab.html` and open it in Chrome. Everything (Three.js,
  data) is bundled; no network needed. On macOS you can double-click `Open-Simulator.command`.
- **With the Jev model (strategy 3):** needs Node.js ≥ 22 and an OpenRouter API key in `.env`, see [docs/JEV.md](docs/JEV.md).

In the page: pick a scenario and a strategy → *Apply* → *Start* (1–60× speed). Drag to rotate, scroll
to zoom. *Compare* runs all strategies on the same arrivals; *Export* saves configuration, arrivals,
5-second metrics and every control decision as JSON. The interface text is in Chinese.

## The four strategies

| # | Strategy | Gates | Escalators |
|---|---|---|---|
| ① | Fixed bidirectional | all four two-way | 2 up, 2 down (U D D U) |
| ② | Fixed half split | 2 entry, 2 exit, each matching the escalator in front of it (I O O I) | U D D U |
| ③ | **Jev AI**, last 5 min | Jev 1.14 (via OpenRouter) picks one of ≤ 7 plans: keep, or 1–3 up escalators with gates following them or all two-way | same plan |
| ④ | Flow rule, last 5 min | follow the escalators (up → entry, down → exit) | 1–3 up depending on the inbound share of arrivals |

③ and ④ get the same inputs on the same schedule: no change for the first 5 minutes, then a decision
every 30 seconds using only the previous 5 minutes. Neither sees future arrivals. All changes go
through the same safety logic: clear the device first, pause (3 s gates / 12 s escalators), keep at
least one path in each direction, hold each new direction for ≥ 60 s. Details: [docs/MODEL.md](docs/MODEL.md).

## Results

`npm run experiments:jev` runs five scenarios × five random seeds for every strategy (Jev needs an
OpenRouter key in `.env`; `npm run experiments` runs ①②④ only). Full tables: [results/SUMMARY.md](results/SUMMARY.md); per-run data:
`results/experiments.csv` / `.json`. **Total waiting** sums the waiting time of every person,
including people still queuing at the end, so it is the main metric.

| Scenario (mean of 5 seeds) | ① Fixed bidirectional | ② Fixed half split | ③ Jev 1.14 | ④ Flow rule |
|---|---:|---:|---:|---:|
| Synthetic morning, inbound-heavy (15 min) | 2,876 · 1,213/1,749 | 3,354 · 1,169/1,749 | 2,011 · 1,447/1,749 | **1,962 · 1,455/1,749** |
| Synthetic evening, two-way (15 min) | 2,388 · 1,852/2,278 | **2,177 · 1,906/2,278** | 2,388 · 1,852/2,278 | 2,462 · 1,885/2,278 |
| Synthetic pulse, in-surge then out-surge (15 min) | 1,261 · 1,344/1,451 | 1,421 · 1,354/1,451 | 1,555 · 1,253/1,451 | **1,154 · 1,395/1,451** |
| Peak 3,000 in + 3,000 out (40 min) | 66,271 · 5,523/6,000 | **59,735 · 5,900/6,000** | 66,382 · 5,499/6,000 | 61,422 · 5,871/6,000 |
| Stress peak 29,000 in + 1,000 out (40 min) | 802,863 · 4,083/30,000 | 803,021 · 4,077/30,000 | 782,363 · 5,436/30,000 | **781,884 · 5,453/30,000** |

Each cell: total waiting in person-minutes (lower is better) · completed/arrived. Best per row in bold.
Jev: 1,000 real decisions via OpenRouter, total cost $0.07.

What the numbers show:

- **One-sided demand (inbound-heavy morning, 29,000-person stress peak): the flow rule ④ and Jev ③
  tie for best.** Both switch a third escalator to the dominant direction; in the stress peak they
  move about 5,450 people versus about 4,080 for the fixed layouts. The ③–④ gap is within one
  seed-to-seed standard deviation.
- **Balanced two-way demand (evening, 3,000 + 3,000): the fixed half split ② is best.** Dedicated
  entry and exit gates lined up with their escalators avoid the reversal delay of two-way gates.
- **Demand that changes direction (pulse): ④ is best and Jev is worst.** Jev switches to three up
  escalators during the inbound surge but then answers `KEEP` and does not switch back when the
  outbound surge arrives.
- **How Jev behaved:** in every run it made at most one or two changes, almost always a single early
  switch to 3 up escalators, then `KEEP` for the remaining 19–69 decisions (mean confidence
  0.3–0.5). In the evening scenario it never changed anything, so it equals ①. It acts like a
  cautious operator that commits once: good for a sustained peak, poor when the flow reverses.
- In the evening scenario the seed-to-seed spread (σ ≈ 300–470 person-min) is larger than the gaps
  between strategies, so that row is a tie.

**Reading these numbers.** Geometry, service times and demand are assumptions, not CityU
measurements (see [docs/DATA-AND-SOURCES.md](docs/DATA-AND-SOURCES.md)). The 29,000-person peak is a
deliberately extreme envelope built from course capacities, not a forecast. The results show how the
strategies behave relative to each other under the stated assumptions, not real waiting times.

## How the model works (short)

0.5 m grid, 0.25 s steps, one person per cell. People queue, pick a gate, wait for service (1.5 s),
walk to an escalator, and ride (0.5 m/s, ≥ 0.7 m spacing). A trip ends at the 4/F landing (inbound)
or on passing the gate (outbound). Opposing streams can pass each other by swapping cells, the cell
in front of each gate or escalator is kept for the people about to use it, and a two-way gate hands
over between directions. These rules remove the artificial gridlock of earlier versions, where more
demand meant fewer people got through. See [docs/MODEL.md](docs/MODEL.md) and
[docs/CHANGELOG.md](docs/CHANGELOG.md).

## Develop

```sh
npm ci                     # esbuild + three, pinned
npm test                   # node:test suite
npm run build              # -> dist/Campus-Flow-Lab.html
npm run experiments        # strategies 1, 2, 4 (≈ 10 min); --quick for one seed
npm run experiments:jev    # also strategy 3, reads OPENROUTER_API_KEY from .env (≈ $0.07 per full batch)
npm run serve:jev          # local page + Jev bridge at http://127.0.0.1:8890
npm run geometry           # export assumed floor plan (DXF/SVG/OBJ)
```

| Path | Contents |
|---|---|
| `src/engine.mjs` | simulation engine, strategies ①②④ |
| `src/jev-control.mjs`, `src/jev-api.mjs`, `server.mjs` | strategy ③ (state, 7-option question, validation, OpenRouter/TypeSafe HTTP, local bridge) |
| `src/main.js`, `src/index.html`, `src/style.css` | 3D interface |
| `src/control-environment.mjs` | `reset(seed)` / `step(action)` interface for training an RL controller |
| `src/upper-bound.mjs`, `src/course-*.{mjs,js}` | fixed-total peak demand, optional course-schedule demand |
| `test/` | engine, regression, strategy, Jev and demand tests |
| `data/` | default configuration, course-capacity reference, assumed geometry |
| `docs/` | model specification, Jev, data sources, changelog |

`.env` holds the API key and is git-ignored; never commit it.
