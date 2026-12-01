# Campus Flow Lab

An offline 3D pedestrian-flow simulator for the CityU YEUNG 3/F entrance (public hall → five access
gates → four escalators to 4/F). It compares **four ways of setting gate and escalator directions**
on identical, seeded crowds.

**Why.** Students queue at this entrance every morning, and a crowd beside moving escalators is a
safety question as well as a nuisance. We set out to shorten the queue without building anything:
observe the entrance, model it, and test which direction settings keep people moving. The project
is a student initiative at City University of Hong Kong, led by Chenyu Zhu. Everything is open so
that the university, or anyone with a similar entrance, can check the work and take it further.

Public page with a playable model: `index.html` (source in `site/`, build with `npm run build:site`).

![Simulator: morning peak under strategy 4](results/screenshot-v1.7.jpg)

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
| ① | Fixed two-way | all five two-way | U D D U (outer up, inner down) |
| ② | Fixed split | left 2 exit, right 3 enter (O O I I I) | left 2 down, right 2 up (D D U U) |
| ③ | **Jev AI**, last 5 min | starts as ②; Jev 1.14 (via OpenRouter) sets **each gate** to entry / exit / two-way | starts as ②; Jev sets **each escalator** up / down |
| ④ | Flow rule, last 5 min | starts as ②; right-hand block of 1–4 entry gates | starts as ②; 1–3 up, from the inbound share of arrivals |

③ and ④ get the same inputs on the same schedule: no change for the first 5 minutes, then a decision
every 30 seconds using only the previous 5 minutes. Neither sees future arrivals. ③ has more freedom:
Jev answers one question per device and the combination is decoded (see [docs/JEV.md](docs/JEV.md)),
while ④ only sets two counts. ① keeps the original U D D U escalators, so ① vs ② changes the gate
split and the escalator layout together. All changes go
through the same safety logic: clear the device first, pause (3 s gates / 12 s escalators), keep at
least one path in each direction, hold each new direction for ≥ 60 s. Details: [docs/MODEL.md](docs/MODEL.md).

## Results

`npm run experiments:jev` runs six scenarios × five random seeds for every strategy (Jev needs an
OpenRouter key in `.env`; `npm run experiments` runs ①②④ only). Full tables: [results/SUMMARY.md](results/SUMMARY.md); per-run data:
`results/experiments.csv` / `.json`. **Total waiting** sums the waiting time of every person,
including people still queuing at the end, so it is the main metric.

| Scenario (mean of 5 seeds) | ① Fixed two-way | ② Fixed split | ③ Jev 1.14 | ④ Flow rule |
|---|---:|---:|---:|---:|
| Morning, inbound-heavy (15 min) | 2,868 · 1,213/1,749 | 2,969 · 1,203/1,749 | **1,526 · 1,539/1,749** | 1,568 · 1,532/1,749 |
| Noon, two-way (15 min) | 1,782 · 1,963/2,278 | **1,762 · 1,972/2,278** | 2,117 · 1,897/2,278 | 1,936 · 1,950/2,278 |
| Evening dismissal, exit-heavy (15 min) | 4,085 · 1,167/1,743 | 4,094 · 1,166/1,743 | 2,390 · 1,513/1,743 | **2,187 · 1,534/1,743** |
| Pulse: in-surge then out-surge (15 min) | 1,242 · 1,346/1,451 | 1,298 · 1,343/1,451 | 1,249 · 1,314/1,451 | **1,035 · 1,385/1,451** |
| Peak 3,000 in + 3,000 out (40 min) | 68,830 · 5,349/6,000 | 65,716 · 5,534/6,000 | 73,980 · 5,016/6,000 | **65,692 · 5,537/6,000** |
| Stress peak 29,000 in + 1,000 out (40 min) | 802,898 · 4,087/30,000 | 802,889 · 4,078/30,000 | 783,787 · 5,437/30,000 | **782,887 · 5,440/30,000** |

Each cell: total waiting in person-minutes (lower is better) · completed/arrived. Best per row in bold.
Jev: 1,100 real per-device decisions via OpenRouter, total cost $0.23. Strategies ①②④ reproduce
the teammate's v1.7 run exactly (90/90 runs identical).

What the numbers show:

- **Adaptive control pays off whenever demand is one-sided.** In the inbound-heavy morning, the
  exit-heavy evening and the stress peak, ③ and ④ cut total waiting by 41–47% (morning, evening)
  versus the fixed layouts, and move about 5,400 instead of 4,080 people in the stress peak. ③ and ④
  are within about one seed-to-seed standard deviation of each other there (Jev slightly ahead in the
  morning, the rule slightly ahead in the evening and the stress peak).
- **When demand is balanced, fixed layouts are as good or better.** At noon ② is best; in the
  3,000 + 3,000 peak ② and ④ tie. Jev is worst in both (+20% at noon, +13% in the 3,000 + 3,000
  peak versus the best strategy): in the 3,000 + 3,000 peak it kept four of the five gates on entry
  for most of the run although outbound demand was just as large.
- **When the flow reverses (pulse), the rule ④ is best (−17%); Jev only matches ①.**
- **How Jev behaved:** 2–9 applied changes per run. It often wanted all four escalators up during
  inbound peaks; the decoder repaired those answers to the best legal combination (3 up) in 67 of
  100 morning decisions. Mean per-device confidence per run was 0.43–0.65. Compared with the 7-option
  plan question (v1.6.1), per-device control made Jev act more often, which helped in one-sided
  peaks and hurt when both directions were busy.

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
npm run experiments        # strategies 1, 2, 4 (≈ 8 min); --quick for one seed
npm run experiments:jev    # also strategy 3, reads OPENROUTER_API_KEY from .env (≈ $0.25, ~10 min)
npm run serve:jev          # local page + Jev bridge at http://127.0.0.1:8890
npm run geometry           # export assumed floor plan (DXF/SVG/OBJ)
```

| Path | Contents |
|---|---|
| `src/engine.mjs` | simulation engine, strategies ①②④ |
| `src/jev-control.mjs`, `src/jev-api.mjs`, `server.mjs` | strategy ③ (state, per-device questions, decoding, OpenRouter/TypeSafe HTTP, local bridge) |
| `src/main.js`, `src/index.html`, `src/style.css` | 3D interface |
| `src/control-environment.mjs` | `reset(seed)` / `step(action)` interface for training an RL controller |
| `src/upper-bound.mjs`, `src/course-*.{mjs,js}` | fixed-total peak demand, optional course-schedule demand |
| `test/` | engine, regression, strategy, Jev and demand tests |
| `data/` | default configuration, course-capacity reference, assumed geometry |
| `docs/` | model specification, Jev, data sources, changelog |

`.env` holds the API key and is git-ignored; never commit it.
