# Changelog

## v1.7 (2026-11-28)

- **Five gates** (x = 3.25 … 11.25 m) facing four escalators; `GATE_COUNT` / `ESC_COUNT` replace
  hard-coded counts. Layout version 5.
- **Fixed layout ②:** left two gates exit, right three enter; left pair of escalators down, right
  pair up. Strategies ③ and ④ start from it. ① keeps all-two-way gates with U D D U escalators.
- **Strategy ④** sets the number of up escalators (1–3) and entry gates (1–4, right-hand block)
  independently, each with hysteresis.
- **Strategy ③ controls every device:** one Jev Choice question per gate (I/O/B) and escalator
  (U/D) that may change, combined into the most probable legal combination.
- **Scenarios:** new two-way `noon` (the old evening profile); `evening` is now an exit-heavy
  dismissal.
- Geometry, strategies ①②④ and scenarios by a teammate (v1.7 zip); per-device Jev, OpenRouter
  integration and merge in this repository.

## v1.6.1 (2026-11-28)

- Strategy 3 now calls Jev 1.14 through the OpenRouter Decisions API (`OPENROUTER_API_KEY`);
  direct TypeSafe access still works.
- Jev is asked one plain-language Choice question with at most 7 options (same action space as
  strategy 4 plus two-way-gate variants) and its top choice is applied. The old two-question,
  79 + 9-option design and the 0.65 confidence gate made Jev keep everything unchanged
  (details in `docs/JEV.md`).
- First real Jev results in `results/`.

## v1.6 (2026-11-23)

- **Fixed gridlock.** v1.5 completions fell as demand rose (29,000 arrivals → 235 completed in 40 min).
  Added: kept-clear device mouths, use-the-device-you-reached, counter-flow cell swapping,
  bidirectional gate hand-over, outbound buffer before the gates, and 60% platform admission. Trip
  ends moved to the 4/F landing (inbound) and the gate (outbound). Throughput now rises with
  demand and levels off at device capacity.
- **Four strategies:** ① fixed bidirectional, ② fixed half split (gates aligned with escalators),
  ③ Jev, ④ flow rule on the last 5 minutes of arrivals (replaces the old queue-pressure rule; same
  inputs and cadence as Jev).
- Batch experiments rewritten (`experiments.mjs`): five scenarios × five seeds, Jev included when a
  key is present. Shared Jev HTTP client (`src/jev-api.mjs`).
- Docs rewritten in English; obsolete v1.x results removed (kept in the project archive).

## v1.5 (2026-10-26)

Jev integration through a local Node bridge (`server.mjs`); no key configured, fixture tests only.

## v1.4 (2026-10-19)

Turning approach corridor (long hall → forecourt → gates → escalators) from the group's annotated
sketch; fixed-total triangular peak demand; 25 tests.

## v1.3 / v1.2 (2026-10-19)

Public hall extended to the right of the gates; course-capacity reference (29,000 / 31,000).

## v1 (2026-10-19, withdrawn)

Gates were placed perpendicular to the escalators, which was wrong. All v1 results are withdrawn.
