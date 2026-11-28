# Model specification (engine v1.7)

Campus Flow Lab is a microscopic, cellular-automaton pedestrian model of the CityU YEUNG 3/F entrance:
a public approach hall, a bank of five access gates, and four escalators up to the 4/F concourse.
Geometry, demand and service times are **editable assumptions**, not survey data (see `DATA-AND-SOURCES.md`).

## Space and time

| Item | Value |
|---|---|
| Cell size / time step | 0.5 m exclusive cells, Δt = 0.25 s |
| Pre-gate core + post-gate area | 14 m × 12 m (x ∈ [0, 28), z ∈ [0, 24) in cells) |
| Approach corridor (turning hall) | 44 m × 10 m, joins the core only on the public side of the gates |
| Gate barrier | row z = 10 (5.25 m); five gates at x = 3.25 / 5.25 / 7.25 / 9.25 / 11.25 m (2 m apart) |
| Escalators | four, at x = 4.25 / 6.25 / 8.25 / 10.25 m, facing the gate bank; lower landing 11.75 m, upper landing 20.25 m, rise 4.2 m, slope length 9.48 m |
| 4/F platform | 14 m × 6 m |

Coordinates: `x, z` are horizontal, `y` is height. JSON geometry fields are in cells; `rise` is in metres.

## Agents and update order

Each pedestrian has a direction (`in` = enter the building and go up, `out` = come down and leave),
arrival time, speed multiplier (uniform 0.85–1.15 × 1.25 m/s), stage (`toGate`, `toEsc`) and a chosen
gate/escalator. Each step: admit arrivals → strategy control → stage gate changes → advance escalators
→ serve gates → move floor agents (random sequential order) → record metrics.

Arrivals are generated once per seed and shared by every strategy, so strategies are compared on
identical demand. Two demand types exist: segmented Poisson rates (synthetic scenarios) and a fixed
total with a symmetric triangular peak (e.g. 29,000 in over 20 minutes, peaking at 09:00).

## System boundary (v1.6)

The modelled system is the **controlled section between the public hall and the 4/F landing**:

- Inbound: arrive at the far end of the hall → queue → pass a gate → walk to an up escalator → ride.
  The trip **ends on reaching the 4/F landing** (people disperse into the building).
- Outbound: arrive on the 4/F platform → walk to a down escalator → ride → walk to a gate.
  The trip **ends on passing the gate** into the public hall.

Platform admission: arrivals step onto the hall (inbound) or the 4/F platform (outbound) only while
that area is below `platformFill` occupancy (default 60%). The rest wait outside the modelled area and
remain in the backlog, waiting time and conservation counts. Reason: an exclusion grid cannot
compress a crowd, so filling an area to 100% creates permanent artificial gridlock (see v1.5 below).

## Movement rules

- Routing: static breadth-first distance fields around the barrier; one orthogonal cell per move;
  a one-cell side/back step is allowed after 1.5 s blocked.
- **Device mouths are kept clear.** Only a person who will use a gate may stand on its waiting cell
  (and only in a direction the gate currently allows). Only boarding riders may stand on an
  escalator's boarding cell; nobody may stand on an escalator's alighting cell.
- **Use the gate/escalator you reached.** A person who reaches the mouth of any open gate (or
  escalator) for their direction uses it instead of pushing on to the one they first chose.
- **Counter-flow passing.** A blocked person may swap cells with an opposite-direction neighbour if
  the swap brings them closer to their goal and does not set the neighbour back. People queued at
  their own device mouth are never displaced, and nobody is swapped into a protected mouth cell.
  The strict/weak progress condition rules out immediate swap-back oscillation.

## Gates

One person at a time; service 1.5 s. A bidirectional gate that changes serving direction adds a 0.7 s
clearance. At a bidirectional gate, when the person crossing exits and someone is waiting on the far
side, the two hand over: the crossing person steps out and the waiting person enters (service starts
after the clearance). Inbound people only enter a gate when the post-gate inbound buffer has room
(`bufferCapacity`, default 100).

Gate modes are `I` (entry), `O` (exit), `B` (both). A change request is staged: the gate stops
admitting, finishes its current person, pauses 3 s, then switches. At least one entry-capable and
one exit-capable gate always remain. A gate keeps a new mode for at least 60 s.

## Escalators

Riders move at 0.5 m/s with ≥ 0.7 m spacing (≈ 43 riders/min per escalator, a conservative
single-file assumption). Outbound riders board a down escalator only while the outbound buffer
between the escalators and the gates has room (`bufferCapacity`). Reversal: stop boarding, wait until
empty, pause 12 s, switch. At least one up and one down escalator always remain, and each escalator
keeps a new direction for at least 60 s. Real reversal procedures need engineering verification.

## The four strategies

| # | Id | Gates | Escalators | Changes during the run |
|---|---|---|---|---|
| 1 | `baseline` | B B B B B (all two-way) | U D D U | none |
| 2 | `balanced` | O O I I I (left two exit, right three enter) | D D U U (left pair down, right pair up) | none |
| 3 | `jev` | starts as ②; Jev sets each gate to I / O / B | starts as ②; Jev sets each escalator to U / D | every 30 s after 300 s |
| 4 | `adaptive` | starts as ②; right-hand block of 1–4 entry gates | starts as ②; 1–3 up | every 30 s after 300 s |

"Left/right" is as seen by someone entering (+x is right). Note that ① keeps the original U D D U
escalators while ②③④ start from D D U U, so ① vs ② changes the gate split *and* the escalator
layout at the same time.

Strategies 3 and 4 receive the **same information on the same schedule**: nothing during the first
300 s, then every 30 s a decision based only on the last 300 s of arrivals (and, for Jev, current
queues and device states). Neither sees future arrivals. They differ in what they can do: ④ only
sets two numbers (entry gates, up escalators) with fixed positions, while Jev chooses every
device's direction individually.

Strategy 4 rule (`flowPlan` in `src/engine.mjs`):

1. Count arrivals in the last 300 s; if fewer than 20, keep everything.
2. Inbound share `s = in / (in + out)`; target up escalators `k = clamp(round(4s), 1, 3)` and
   entry gates `n = clamp(round(5s), 1, 4)`.
3. Hysteresis on each count: keep it unless the target bucket is clearly different (`> 0.65`).
4. Escalators: the pattern for `k` with the fewest changes. Gates: the right-hand `n` gates enter,
   the rest exit.

It is a transparent rule, **not a trained AI model**. Strategy 3 is described in `JEV.md`.

## Metrics

- Completed / unfinished (inside + outside); conservation: arrivals = completed + inside + outside.
- Wait = blocked time + gate service + time outside; mean / P95 over completed people only.
- **Total waiting (person-minutes)** over everyone, including people who never finished. This is the
  primary comparison metric, because a jammed strategy can show a low mean wait for its few finishers.
- Switch count (gate + escalator direction changes).

## Known limitations

No calibration against observed CityU flows; assumed dimensions; single-file escalators; no body
compression, panic, accessibility routing or evacuation behaviour; the gate count (five passages since
v1.7) is a design assumption and was not verified on site. Results compare strategies under the
same stated assumptions; they are not predictions of real waiting times.

## Why v1.6 changed the model (still in force)

In v1.5 completions *fell* as demand rose (1,000 arrivals → 1,000 completed; 29,000 → 235).
Two artefacts caused it: (1) people standing on another gate's or escalator's mouth blocked it
permanently; (2) with no cell swapping, opposing streams locked each other once an area filled up.
v1.6 adds the mouth, passing, hand-over, buffer and admission rules above; regression tests are in
`test/v16.test.mjs`.
