# Strategy 3: Jev decision model

Jev is TypeSafe's "System One" decision model. Instead of generating text, it answers typed
questions about a `state`; for a **Choice** question it returns the chosen option, a probability for
every option and a confidence value. We call Jev 1.14 (`typesafe/jev-1.14`) through the
**OpenRouter Decisions API** (`POST https://openrouter.ai/api/alpha/decisions`), which uses the same
request/response contract as TypeSafe's own API. Direct TypeSafe access is still supported.

## Decision loop (v1.7: per-device control)

- First 300 simulated seconds: keep the fixed layout ② (gates O O I I I, escalators D D U U).
- From 300 s, every 30 s, send the `state`: arrivals in the last 300 s as five 60-second bins
  (in/out), current queues including people still outside, buffer occupancy, and for each gate and
  escalator its position, direction, pending change, local queue and remaining minimum-hold time.
  Future arrivals, the schedule, the peak time and the planned total are never sent.
- **One request, one Choice question per device that may change:** `G1`–`G5` choose
  `I` (entry) / `O` (exit) / `B` (two-way); `E1`–`E4` choose `U` / `D`. A device that is switching
  or still inside its 60-second hold is not asked and keeps its direction. Every question carries
  the same description of the entrance, capacities, switching costs and goal (lowest total waiting
  in both directions); the state is shared.
- **Combining the answers.** Independent answers can be illegal together (e.g. all five gates
  "exit", or all four escalators "up"). The decoder enumerates every gate combination with at least
  one entry-capable and one exit-capable gate, and every escalator combination that keeps a
  currently running escalator in each direction, and applies the one with the highest joint
  probability (product of the per-device probabilities). When this differs from Jev's raw answers
  the decision is marked `repaired`.
- The chosen directions go through the same staged switching logic as every other strategy.
  Per-device confidence is recorded. `JEV_MIN_CONFIDENCE` (default 0) can make a device keep its
  direction when Jev's confidence for it is lower.
- The simulation clock is frozen during a call. Responses are validated (every asked device
  answered, probabilities sum to 1, choice matches the probabilities, state still fresh). Missing
  key, timeout, invalid output or HTTP error: no change, the error is logged and the run pauses.
  There is no silent fallback to another strategy. If no device may change, no call is made.

Unlike ④, which only sets two numbers (entry gates, up escalators) with fixed positions, Jev can
set any legal combination, so ③ vs ④ compares "AI with full control" against "a simple rule", not
the two deciders on an identical action space.

Code: `src/jev-control.mjs` (state, questions, decoding, controller), `src/jev-api.mjs`
(OpenRouter / TypeSafe HTTP), `server.mjs` (local bridge for the browser).

## Earlier designs and what they taught us

1. **v1.5–v1.6: 79 gate plans + 9 escalator plans, KEEP-leaning wording.** In the 29,000-person
   morning peak Jev chose `KEEP` in all 30 traced decisions, even with 97% of recent arrivals
   inbound; every non-KEEP option had probability 0.02–0.05.
2. **0.65 confidence gate.** With a 7-option plan question Jev mostly picked the sensible "3 up"
   plan but with confidence 0.15–0.35, so the uncalibrated 0.65 gate blocked every change.
3. **v1.6.1: one 7-option plan question, act on the top choice.** Jev usually switched once early to
   three up escalators and then answered `KEEP`; it tied with ④ in sustained one-sided peaks and
   lost when the flow reversed (results in git history, commit `76071a1`).

## Running it

The API key stays on your machine (`.env` is git-ignored):

```sh
cp .env.example .env        # then set OPENROUTER_API_KEY=...
npm run serve:jev           # open http://127.0.0.1:8890, choose strategy ③
npm run experiments:jev     # batch comparison including Jev
```

Cost on OpenRouter: about 5,000 input tokens per decision (all nine questions in one request),
≈ $0.0002. A 40-minute run makes 70 decisions. Jev runs are executed five at a time
(`JEV_CONCURRENCY`) because they mostly wait on the network.

The local server binds to 127.0.0.1 only, serves only the built page, a status route and the
decision route, requires a same-origin JSON POST, limits the body size and allows one upstream
request at a time. The status route never returns the key.
