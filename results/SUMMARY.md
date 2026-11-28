# Strategy comparison (engine 1.6.1)

Mean over 5 seed(s). Jev included (typesafe/jev-1.14 via openrouter, acts when confidence ≥ 0). Runtime 495 s.

## Synthetic morning (15 min, inbound-heavy)

| Strategy | Completed / arrived | Unfinished | Total waiting (person-min) | Mean wait of completers (s) | Switches |
|---|---:|---:|---:|---:|---:|
| 1 Fixed bidirectional | 1213 / 1749 | 536 | 2876 | 69.8 | 0.0 |
| 2 Fixed half split | 1169 / 1749 | 580 | 3354 | 77.5 | 0.0 |
| 3 Jev (5-min window) | 1447 / 1749 | 302 | 2011 | 59.3 | 5.0 |
| 4 Flow rule (5-min window) | 1455 / 1749 | 294 | 1962 | 57.9 | 5.0 |

## Synthetic evening (15 min, two-way)

| Strategy | Completed / arrived | Unfinished | Total waiting (person-min) | Mean wait of completers (s) | Switches |
|---|---:|---:|---:|---:|---:|
| 1 Fixed bidirectional | 1852 / 2278 | 426 | 2388 | 51.8 | 0.0 |
| 2 Fixed half split | 1906 / 2278 | 372 | 2177 | 48.1 | 0.0 |
| 3 Jev (5-min window) | 1852 / 2278 | 426 | 2388 | 51.8 | 0.0 |
| 4 Flow rule (5-min window) | 1885 / 2278 | 393 | 2462 | 55.6 | 4.0 |

## Synthetic pulse (15 min, in-surge then out-surge)

| Strategy | Completed / arrived | Unfinished | Total waiting (person-min) | Mean wait of completers (s) | Switches |
|---|---:|---:|---:|---:|---:|
| 1 Fixed bidirectional | 1344 / 1451 | 108 | 1261 | 52.8 | 0.0 |
| 2 Fixed half split | 1354 / 1451 | 97 | 1421 | 60.2 | 0.0 |
| 3 Jev (5-min window) | 1253 / 1451 | 198 | 1555 | 54.2 | 7.0 |
| 4 Flow rule (5-min window) | 1395 / 1451 | 56 | 1154 | 49.5 | 9.0 |

## Peak 3,000 in / 3,000 out (20 + 20 min)

| Strategy | Completed / arrived | Unfinished | Total waiting (person-min) | Mean wait of completers (s) | Switches |
|---|---:|---:|---:|---:|---:|
| 1 Fixed bidirectional | 5523 / 6000 | 477 | 66271 | 597.9 | 0.0 |
| 2 Fixed half split | 5900 / 6000 | 100 | 59735 | 581.8 | 0.0 |
| 3 Jev (5-min window) | 5499 / 6000 | 501 | 66382 | 596.9 | 5.2 |
| 4 Flow rule (5-min window) | 5871 / 6000 | 129 | 61422 | 594.5 | 4.0 |

## Peak 29,000 in / 1,000 out (20 + 20 min, stress)

| Strategy | Completed / arrived | Unfinished | Total waiting (person-min) | Mean wait of completers (s) | Switches |
|---|---:|---:|---:|---:|---:|
| 1 Fixed bidirectional | 4083 / 30000 | 25917 | 802863 | 708.6 | 0.0 |
| 2 Fixed half split | 4077 / 30000 | 25923 | 803021 | 704.7 | 0.0 |
| 3 Jev (5-min window) | 5436 / 30000 | 24564 | 782363 | 818.7 | 5.0 |
| 4 Flow rule (5-min window) | 5453 / 30000 | 24547 | 781884 | 817.0 | 5.0 |
