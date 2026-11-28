# Data and sources

## Layout

| Fact | Evidence | Status |
|---|---|---|
| Gates were moved inside, in front of the YEUNG escalators | Ming Pao, 2025-11-05 (https://mpgba.com/港五所大学校园管制-城大闸机迁室内/) | Reported; the article mentions five gate groups, the model uses four passages |
| Four parallel escalators linking 3/F and the 4/F concourse | 2014 photo, Wikimedia Commons, CC BY-SA 3.0 (https://commons.wikimedia.org/wiki/File:EscalutorsInCityUHK20140324.jpg); PyCon HK 2025 access guide (https://www.pycon.hk/2025/access-guide) | Supports the escalator arrangement only (both predate the gate move) |
| Gates directly face the escalators; outer escalators up, inner down (U D D U) as the original layout | On-site description by a group member | Not surveyed |
| Five gate passages (v1.7) | Group design decision; the Ming Pao article mentions five gate groups | Design assumption, not surveyed |
| Approach from Festival Walk into YEUNG | CityU entrance guide (https://www.ee.cityu.edu.hk/skltmw/gsmm2024/guidetoCityU.pdf) | Context only |
| Platform sizes, corridor length, rise, gate–escalator distance | None | Editable assumptions |

No construction drawings or measured dimensions were obtained. `data/assumed-floorplan.{dxf,svg}` and
`data/assumed-geometry.obj` export the assumed geometry (`npm run geometry`).

## Demand

No observed pedestrian counts exist. Demand comes in two forms:

1. **Synthetic scenarios** (`morning`, `noon`, `evening`, `pulse`, `quiet` in `src/engine.mjs`):
   segmented Poisson rates chosen to exercise the strategies: inbound-heavy morning, two-way noon,
   exit-heavy evening dismissal (since v1.7), a surge that flips direction, and a quiet check.
2. **Fixed-total stress peaks**: N people per direction, symmetric triangular arrival profile over
   20 minutes (08:50–09:10, peak 09:00), then 20 minutes of observation.

The stress totals come from a **course-capacity reference**: the CityU Master Class Schedule
(Semester A 2026/27, Monday, main campus). Courses returned by a 09:00–12:00 query have total
capacity 28,463 (116 courses); a 16:00–23:00 query gives 30,001 (141 courses). Rounded up, these give
29,000 and 31,000. This is a deliberately generous envelope: capacity counts every section of the
matched courses, assumes full attendance and that everyone uses this one entrance. **It is not the
number of people arriving at 09:00.** Field meanings: https://www.cityu.edu.hk/sgs/student/masters/coursereg/schedule

Files: `data/aims-morning-course-capacities.json`, `data/aims-evening-course-capacities.json`
(course code, title, capacity), `data/coarse-capacity-bounds.json` (totals), and a partial
section-level sample `data/master-class-2026A.csv` used by the optional course-demand tool. No
student names, personal timetables or credentials are included. The raw saved query pages are not
redistributed; `scripts/coarse-aims.py` documents how the totals were aggregated from them.

## Software

Three.js (rendering) and esbuild (bundling) from npm, versions pinned in `package-lock.json`; see
`THIRD-PARTY-NOTICES.txt`. The engine is custom; it does not use AnyLogic or any pedestrian library.
