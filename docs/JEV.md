# Strategy 3: Jev decision model

Jev is TypeSafe's "System One" decision model. Instead of generating text, it answers a typed
question about a `state`; for a **Choice** question it returns the chosen option, a probability for
every option and a confidence value. We call Jev 1.14 (`typesafe/jev-1.14`) through the
**OpenRouter Decisions API** (`POST https://openrouter.ai/api/alpha/decisions`), which uses the same
request/response contract as TypeSafe's own API. Direct TypeSafe access is still supported.

## Decision loop

- First 300 simulated seconds: keep the initial configuration (gates B B B B, escalators U D D U).
- From 300 s, every 30 s, send the `state`: arrivals in the last 300 s as five 60-second bins
  (in/out), current queues including people still outside, buffer occupancy, and each gate's and
  escalator's direction, pending change, local queue and remaining minimum-hold time. Future
  arrivals, the schedule, the peak time and the planned total are never sent.
- One Choice question, at most 7 options, written as plain descriptions:

  | Option | Escalators | Gates |
  |---|---|---|
  | `KEEP` | current | current |
  | `UP1_FOLLOW` / `UP2_FOLLOW` / `UP3_FOLLOW` | 1 / 2 / 3 up (fewest changes from now) | follow escalators (up → entry, down → exit) |
  | `UP1_TWOWAY` / `UP2_TWOWAY` / `UP3_TWOWAY` | 1 / 2 / 3 up | all two-way |

  This is the same action space as strategy ④ plus the two-way-gate variants, so ③ and ④ differ
  only in who decides. Options that would break a switching constraint (keep an up and a down
  escalator, minimum hold, no editing of a pending change) are removed before the call.
- Jev's top choice is applied through the same staged switching logic as every other strategy.
  The confidence is recorded for every decision. A minimum confidence can be set with
  `JEV_MIN_CONFIDENCE` (default 0, i.e. act on the top choice).
- The simulation clock is frozen during a call. Responses are validated (shape, probabilities sum
  to 1, choice is a candidate, state still fresh). Missing key, timeout, invalid output or HTTP
  error: no change, the error is logged and the run pauses. There is no silent fallback to another
  strategy.

Code: `src/jev-control.mjs` (state, candidates, question, validation, controller),
`src/jev-api.mjs` (OpenRouter / TypeSafe HTTP), `server.mjs` (local bridge for the browser).

## What we learned while setting it up

Two earlier designs made Jev useless in practice, which is worth knowing for anyone using
decision models:

1. **79 + 9 options and KEEP-leaning wording.** The first version asked two questions (all 79 legal
   four-gate plans and 9 escalator plans) and told the model to "prefer KEEP if the benefit is
   unclear". In the 29,000-person morning peak Jev chose `KEEP` in all 30 decisions we traced, even
   with 97% of recent arrivals inbound: `KEEP` held 0.3–0.7 of the probability and every other
   option 0.02–0.05.
2. **A 0.65 confidence gate.** With the 7-option question Jev mostly picked the sensible
   `UP3_FOLLOW`, but with confidence 0.15–0.35 (probability split between `UP3_FOLLOW`, `KEEP` and
   `UP3_TWOWAY`). The inherited, never-calibrated 0.65 gate therefore blocked every change, so the
   strategy behaved exactly like fixed strategy ①.

## Running it

The API key stays on your machine (`.env` is git-ignored):

```sh
cp .env.example .env        # then set OPENROUTER_API_KEY=...
npm run serve:jev           # open http://127.0.0.1:8890, choose strategy ③
npm run experiments:jev     # batch comparison including Jev
```

Cost on OpenRouter: about 4,800 input tokens per decision, ≈ $0.0002. A 40-minute run makes 70
decisions; the full batch (5 scenarios × 5 seeds) is about 1,750 decisions, well under $1. Jev runs
are executed five at a time (`JEV_CONCURRENCY`) because they mostly wait on the network.

The local server binds to 127.0.0.1 only, serves only the built page, a status route and the
decision route, requires a same-origin JSON POST, limits the body size and allows one upstream
request at a time. The status route never returns the key.
