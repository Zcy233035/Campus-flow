# Strategy comparison (engine 1.7.0)

Mean over 5 seed(s). Jev included (typesafe/jev-1.14 via openrouter, acts when confidence ≥ 0). Runtime 601 s.

## Synthetic morning (15 min, inbound-heavy)

| Strategy | Completed / arrived | Unfinished | Total waiting (person-min) | Mean wait of completers (s) | Switches |
|---|---:|---:|---:|---:|---:|
| 1 Fixed bidirectional | 1213 / 1749 | 536 | 2868 | 69.2 | 0.0 |
| 2 Fixed half split | 1203 / 1749 | 546 | 2969 | 70.6 | 0.0 |
| 3 Jev (5-min window) | 1539 / 1749 | 210 | 1526 | 49.1 | 4.8 |
| 4 Flow rule (5-min window) | 1532 / 1749 | 217 | 1568 | 49.7 | 2.0 |

## Synthetic noon (15 min, two-way)

| Strategy | Completed / arrived | Unfinished | Total waiting (person-min) | Mean wait of completers (s) | Switches |
|---|---:|---:|---:|---:|---:|
| 1 Fixed bidirectional | 1963 / 2278 | 315 | 1782 | 39.9 | 0.0 |
| 2 Fixed half split | 1972 / 2278 | 305 | 1762 | 40.3 | 0.0 |
| 3 Jev (5-min window) | 1897 / 2278 | 381 | 2117 | 45.5 | 5.6 |
| 4 Flow rule (5-min window) | 1950 / 2278 | 328 | 1936 | 43.8 | 1.0 |

## Synthetic dismissal (15 min, exit-heavy)

| Strategy | Completed / arrived | Unfinished | Total waiting (person-min) | Mean wait of completers (s) | Switches |
|---|---:|---:|---:|---:|---:|
| 1 Fixed bidirectional | 1167 / 1743 | 577 | 4085 | 105.0 | 0.0 |
| 2 Fixed half split | 1166 / 1743 | 578 | 4094 | 105.3 | 0.0 |
| 3 Jev (5-min window) | 1513 / 1743 | 231 | 2390 | 77.5 | 7.6 |
| 4 Flow rule (5-min window) | 1534 / 1743 | 209 | 2187 | 71.4 | 3.0 |

## Synthetic pulse (15 min, in-surge then out-surge)

| Strategy | Completed / arrived | Unfinished | Total waiting (person-min) | Mean wait of completers (s) | Switches |
|---|---:|---:|---:|---:|---:|
| 1 Fixed bidirectional | 1346 / 1451 | 105 | 1242 | 51.9 | 0.0 |
| 2 Fixed half split | 1343 / 1451 | 109 | 1298 | 54.4 | 0.0 |
| 3 Jev (5-min window) | 1314 / 1451 | 137 | 1249 | 48.4 | 8.6 |
| 4 Flow rule (5-min window) | 1385 / 1451 | 67 | 1035 | 44.7 | 7.0 |

## Peak 3,000 in / 3,000 out (20 + 20 min)

| Strategy | Completed / arrived | Unfinished | Total waiting (person-min) | Mean wait of completers (s) | Switches |
|---|---:|---:|---:|---:|---:|
| 1 Fixed bidirectional | 5349 / 6000 | 651 | 68830 | 595.8 | 0.0 |
| 2 Fixed half split | 5534 / 6000 | 466 | 65716 | 593.8 | 0.0 |
| 3 Jev (5-min window) | 5016 / 6000 | 984 | 73980 | 588.7 | 5.2 |
| 4 Flow rule (5-min window) | 5537 / 6000 | 463 | 65692 | 593.9 | 0.8 |

## Peak 29,000 in / 1,000 out (20 + 20 min, stress)

| Strategy | Completed / arrived | Unfinished | Total waiting (person-min) | Mean wait of completers (s) | Switches |
|---|---:|---:|---:|---:|---:|
| 1 Fixed bidirectional | 4087 / 30000 | 25913 | 802898 | 709.6 | 0.0 |
| 2 Fixed half split | 4078 / 30000 | 25922 | 802889 | 708.1 | 0.0 |
| 3 Jev (5-min window) | 5437 / 30000 | 24563 | 783787 | 835.3 | 6.4 |
| 4 Flow rule (5-min window) | 5440 / 30000 | 24560 | 782887 | 826.5 | 2.0 |
