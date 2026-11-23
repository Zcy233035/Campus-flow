# Strategy 3: Jev decision model

Jev is a hosted decision model from TypeSafe (System One API,
https://docs.typesafe.ai/api/system-one). We use its **Choice** question type: given a state, it picks
one option from a fixed set and returns a probability for each option and a confidence.

## Decision loop

- First 300 simulated seconds: keep the initial configuration (gates B B B B, escalators U D D U) and
  collect history.
- From 300 s, every 30 s: send the last 300 s as five 60-second arrival bins (in/out), current
  queues including outside backlog, buffer occupancy, and every gate/escalator's mode, pending
  change, local queue and remaining minimum-hold time. Future arrivals, the schedule, the peak time
  and the planned total are never sent.
- One request asks two Choice questions: the full four-gate plan and the full four-escalator plan.
  Candidate options are pre-filtered so every option respects the switching constraints (keep a
  path in each direction, minimum hold, no editing of pending changes). `KEEP` is always available.
- If confidence < 0.65 for a group, that group keeps its current target. The threshold is an
  engineering choice, not a calibrated safety level.
- The simulation clock is frozen during a call. Responses are validated (shape, probabilities sum
  to 1, choice is a candidate, state still fresh) before being applied through the same staged
  switching logic as every other strategy.
- Missing key, timeout, invalid output or HTTP error: no change, the error is logged and the run
  pauses. There is no silent fallback to another strategy.

Code: `src/jev-control.mjs` (state, candidates, validation, controller), `src/jev-api.mjs`
(HTTP call), `server.mjs` (local bridge for the browser).

## Running it

The API key stays on your machine:

```sh
cp .env.example .env        # then set TYPESAFE_API_KEY=...
npm run serve:jev           # open http://127.0.0.1:8890, choose strategy ③
npm run experiments:jev     # batch comparison including Jev (paid API calls)
```

A 40-minute run makes 70 decisions (300 s … 2,370 s); five scenarios × five seeds is about 2,000
calls. The local server binds to 127.0.0.1 only, serves only the built page, a status route and the
decision route, requires a same-origin JSON POST, limits the body size and allows one upstream
request at a time. The status route never returns the key.

## Status

The integration is implemented and covered by fixture-based tests (`test/jev.test.mjs`). As of
v1.6 no API key has been configured, so **no real Jev decisions have been made and no claim about
Jev's performance is made**. Results tables mark Jev as not run until a key is provided.
