# Engtec Survey Tools

Surveying tools from Engtec Solutions Ltd that run in the browser. Enter or paste the field
observations, and the plan and the results appear as you type.

| Tool | What it does |
| --- | --- |
| **Bowditch traverse** | Angular misclosure and accuracy ratio against your limits, corrections, bearings and adjusted coordinates |
| **Least squares traverse** | Adjusted coordinates with standard errors and error ellipses, residuals, variance factor, and the observation that is most likely to be wrong |
| **Grid transformation** | Converts coordinates between the national grid and a site grid, from two or more points that are known in both. Converts a whole CSV file |

The traverse tools:

- adjust link traverses and closed loop traverses;
- accept an angle as `89 57 41`, `89°57'41"`, `89-57-41` or decimal degrees;
- share one traverse, so you can open it in the other tool.

The grid transformation tool:

- shows the rotation, the scale, the shifts and the residual at each common point, and flags a point
  that does not fit. A point can be switched off to see its effect;
- opens a CSV file as it is: it finds the separator, the titles and the columns, and you can change
  them. Every other column is kept in the export;
- converts in both directions, and saves the transformation as a file so that a site can use it again.

Every tool:

- works like a spreadsheet: arrow keys, Enter, Tab, undo, and blocks of cells that are copied to and
  pasted from Excel;
- draws a plan that you can move and zoom, with the misclosure or the residuals enlarged;
- opens and saves files, exports CSV and prints a report;
- works without a connection after the first visit.

Your data stays on your device. There is no tracking and there are no cookies.

## Two versions

Every tool has two versions. They use the same calculation, the same files and the same saved data,
so a visitor can change from one to the other in the middle of the work.

| Version | For | Address |
| --- | --- | --- |
| **Full version** | A desktop or a laptop. It uses the whole screen | `/`, `/bowditch/`, `/least-squares/`, `/grid-transformation/` |
| **Accessible version** | A phone or a tablet, a screen reader, large text, or a keyboard only. It has one column and one task on each page | The same addresses after `/accessible` |

`web/js/choose.js` runs before the page is drawn and selects the version:

1. If the visitor followed a link to the other version, that choice is kept in the browser and it is
   always used.
2. Without a choice, an address of the accessible version opens the accessible version.
3. Without a choice, an address of the full version opens the accessible version if the main pointer
   is a finger or the window is not wider than 37.5em (600 pixels at the usual text size). Otherwise
   it opens the full version.

The pointer is the best sign of a phone or a tablet, in any position. A laptop with a touch screen
has a mouse or a touchpad as its main pointer, so it gets the full version. The width also finds a
desktop browser at 400% zoom. Every page has a link to the same page in the other version. Without
JavaScript no version is selected, and the page has a plain link.

The accessible version is written for [WCAG 2.2](https://www.w3.org/TR/WCAG22/) level AA. Its
components follow the patterns of the [GOV.UK Design System](https://design-system.service.gov.uk/),
such as the task list, the error summary and the summary list. No code or styling is copied from it.
A page inside a tool has an address after `#`, such as `accessible/bowditch/#/station/1`, so "Back"
in the browser works. `?example=link-traverse` opens an example in both versions.

The tests go through every page of the accessible version in every state. They check it with
[axe-core](https://github.com/dequelabs/axe-core), at widths from 320 pixels, with wide fonts, with
wide text spacing and with letters of two times the size.

## Build, test and run

You need [Rust](https://rustup.rs) and the `wasm-bindgen` tool. `rust-toolchain.toml` selects the
Rust version and the WebAssembly target. The tests of the site need
[Node.js](https://nodejs.org) 22.15 or later and Chrome or Chromium.
The site uses no package. `npm ci` installs the only one for the tests, axe-core.

```bash
cargo install wasm-bindgen-cli --version 0.2.131 --locked

cargo test                                     # the calculation
./build.sh                                     # builds the site into dist/
npm ci                                         # the accessibility checker for the tests
npm test                                       # entry, copy and paste, files, results
npm run test:browser                           # the screens of both versions, in Chrome
python3 -m http.server --directory dist 8080   # then open http://localhost:8080
```

The site needs a web server. It does not work if you open `index.html` as a file.

The command line tool prints the full result of both methods as JSON:

```bash
cargo run -p traverse-cli -- examples/link-traverse.json
cargo run -p traverse-cli -- --k 5 examples/loop-traverse.json   # another value of K
```

`grid-cli` does the same for a grid transformation:

```bash
cargo run -p traverse-cli --bin grid-cli -- examples/grid/site-grid.json
```

The exit code is 0 for a result, 1 for refused input, and 2 for wrong use or a file that cannot be
read.

| Folder | Contents |
| --- | --- |
| `crates/core` | All of the calculation and its tests |
| `crates/cli` | The command line tools `traverse-cli` and `grid-cli` |
| `crates/wasm` | The WebAssembly wrapper for the site |
| `web` | The site: HTML, CSS and JavaScript modules, with no framework |
| `web/accessible` | The accessible version. It uses the calculation, the data and the results of `web/js` |
| `web/js/tools` | One module for each tool. `web/js/tools.js` is the list of tools |
| `web/js/transformation` | The parts of the grid transformation tool |
| `features` | The user stories as Gherkin scenarios. The tests run them |
| `tests` | The steps for the scenarios of the site |
| `examples` | Two example traverses, and a site grid with a list of points |
| `tools` | A comparison with a separate calculation, and the licence notices |

[CONTRIBUTING.md](CONTRIBUTING.md) explains how to add a tool.

## Method of the traverse tools

A traverse goes through stations S0, S1, ... Sn. S0 and Sn are known points. In a closed loop they
are the same point. There is a known reference point at each end. At each station the angle is
**clockwise from the back station to the forward station**:

- at S0, from the start reference to S1;
- at each station between, from the station before to the station after;
- at Sn, from the station before to the end reference.

There are n + 1 angles and n horizontal distances. The unknowns are the coordinates of S1 to
S(n-1).

Conventions:

- Bearings are whole circle bearings, clockwise from grid north, from 0° to 360°.
- Coordinates are Easting and Northing in metres.
- Misclosure = computed − known. A correction has the opposite sign, and it is added.
- Residual = adjusted − observed.
- Nothing is rounded during the calculation.

### Bowditch

1. Carry the bearings through the traverse with the observed angles.
2. Angular misclosure = computed final bearing − known final bearing. Each angle is corrected by
   −misclosure ÷ (n + 1). The allowable misclosure is K × √(n + 1) seconds. K is 10″ unless you
   change it. The correct value comes from the job specification.
3. Calculate the bearings again with the corrected angles. ΔE = L sin(bearing), ΔN = L cos(bearing).
4. Calculate the misclosure in E and N, the linear misclosure and the accuracy ratio.
5. Correct each leg in proportion to its length.

### Least squares

The method is variation of coordinates. It uses the observed angles and distances, without the
Bowditch corrections. The weight of each observation is 1 ÷ (standard error)². The standard error
of a distance of L metres is √(`dist_mm`² + (`dist_ppm` × L ÷ 1000)²) millimetres. The calculation
repeats until no coordinate changes by 0.01 mm or more.

- Degrees of freedom = (2n + 1) observations − 2(n − 1) unknowns = 3.
- Variance factor σ₀² = Σ(residual ÷ standard error)² ÷ degrees of freedom.
- Standard errors and ellipse axes are multiplied by σ₀, and the covariance matrix by σ₀². The
  standard errors and axes before scaling are also given.
- Standardised residual = residual ÷ (standard error × √redundancy). It is not divided by σ₀.
  With 3 degrees of freedom, a residual that is divided by σ₀ can never be more than √3.

There are two tests, from W. Schofield and M. Breach, *Engineering Surveying*, 6th edition (2007),
sections 7.9.2 and 7.13:

- **Variance factor**: a one-sided chi-squared test. Σ(residual ÷ standard error)² must not be more
  than the chi-squared value for the degrees of freedom and the probability of error. The default
  probability is 5%. With 3 degrees of freedom, the limit is then 2.60 for σ₀² and 1.61 for σ₀. A
  low value passes. With 3 degrees of freedom, the site shows a note when σ₀ is below 0.6, because
  the standard errors entered may be too large.
- **Residuals**: a standardised residual outside ±4 is flagged. If several are flagged, examine only
  the largest.

## Method of the grid transformation

The transformation has four parameters: the rotation θ, the scale K and the shifts E₀ and N₀.

- E′ = E₀ + a × E − b × N and N′ = N₀ + a × N + b × E, with a = K cos θ and b = K sin θ.
- This is equation 13.6 of W. Schofield and M. Breach, *Engineering Surveying*, 6th edition (2007).
  Section 12.5 has the same formulas without a scale.
- Two common points give the parameters exactly. More points give them by least squares, with the
  same weight for every point. The coordinates are first reduced to their centroid, so that large
  national grid values lose no precision.
- The scale can be computed, fixed at 1 or entered.
- Residual = computed − known, in the second grid. RMS = √(sum of the squared residual lengths ÷
  number of points used).
- A point is flagged if the length of its residual is more than the limit. The limit is 10 mm unless
  you change it. The correct value comes from the job specification.
- The other direction uses the exact inverse of the same transformation.

A transformation file looks like this. `use`, `scale`, `tolerance_mm`, `direction` and `points` are
optional:

```json
{
  "name": "Warehouse site grid",
  "systems": ["National grid", "Site grid"],
  "common_points": [
    {"id": "STN1", "a": {"e": 463192.818, "n": 318401.941}, "b": {"e": 978.412, "n": 1985.307}, "use": true},
    {"id": "STN2", "a": {"e": 463332.654, "n": 318339.285}, "b": {"e": 1131.685, "n": 1982.946}, "use": true}
  ],
  "scale": {"mode": "computed"},
  "tolerance_mm": 10,
  "direction": "a_to_b",
  "points": [{"id": "GL-A1", "e": 463218.442, "n": 318406.917}]
}
```

`scale.mode` is `computed`, `one` or `entered`, and `entered` needs `scale.value`. `direction` is
`a_to_b` or `b_to_a`.

## Traverse file

"Save" writes this format and "Open" reads it. The command line tool reads the same
format.

```json
{
  "name": "Example",
  "start":     {"id": "A",   "e": 1000.000, "n": 1000.000},
  "start_ref": {"id": "RO1", "e": 1000.000, "n": 1100.000},
  "end":       {"id": "C",   "e": 1100.000, "n": 1100.000},
  "end_ref":   {"id": "RO2", "e": 1200.000, "n": 1100.000},
  "angles": [
    {"at": "A", "dms": [90, 0, 10]},
    {"at": "B", "dms": [90, 0, 10]},
    {"at": "C", "dms": [270, 0, 10]}
  ],
  "legs": [
    {"from": "A", "to": "B", "dist": 100.010},
    {"from": "B", "to": "C", "dist": 100.020}
  ],
  "station_ids": ["A", "B", "C"],
  "sigma": {"angle_sec": 5.0, "dist_mm": 2.0, "dist_ppm": 2.0}
}
```

- `angles` has one entry for each station and `legs` has one entry for each distance, in order.
- For a closed loop, `end` is the same as `start` and `end_ref` is the same as `start_ref`. The
  first and last names in `station_ids` are the same. A loop needs at least 3 legs.
- `sigma` is optional. The values above are the defaults.
- `misclosure_k` is optional. It is the factor K in seconds. The default is 10.
- `min_ratio` is optional. It is the smallest accuracy ratio that the Bowditch tool accepts: 10000
  means 1 in 10 000, which is the default. The calculation does not use it.
- `chi_squared_percent` is optional. It is the probability of error of the chi-squared test, in per
  cent. The default is 5.
- `residual_limit` is optional. It is the largest standardised residual that is accepted. The
  default is 4.
- An angle is from 0° 0′ 0″ to less than 360°. Degrees and minutes are whole numbers.

## Result of a traverse

The member names end with the unit: `_m` metres, `_mm` millimetres, `_sec` seconds of arc,
`_deg` decimal degrees, `_dms` text rounded to 0.1″. Numbers are not rounded.

| Member | Meaning |
| --- | --- |
| `ok` | `true` for a result |
| `name`, `station_ids`, `sigma` | From the input, with the defaults filled in |
| `kind` | `link` or `loop` |
| `bowditch` | The Bowditch result |
| `least_squares` | The least squares result |
| `comparison` | One row for each unknown station. Empty if there is no least squares result |

**`bowditch`**

| Member | Meaning |
| --- | --- |
| `start_reference_bearing_deg`, `_dms` | Bearing from the start point to the start reference |
| `known_final_bearing_deg`, `_dms` | Bearing from the end point to the end reference, from the coordinates |
| `computed_final_bearing_deg`, `_dms` | The same bearing, carried through the observed angles |
| `angular_misclosure_sec` | Computed − known, from −180° to +180° |
| `angle_correction_sec` | The correction that is added to every angle |
| `allowable` | `k_sec`, `limit_sec` and `within_limit` |
| `angles[]` | `at`, `back`, `forward`; `observed_deg`, `_dms`; `correction_sec`; `corrected_deg`, `_dms`; `observed_forward_bearing_deg`, `_dms` (with observed angles); `forward_bearing_deg`, `_dms` (with corrected angles) |
| `legs[]` | `from`, `to`; `bearing_deg`, `_dms`; `distance_m`; `delta_e_m`, `delta_n_m` (before the correction); `correction_e_m`, `correction_n_m`; `adjusted_delta_e_m`, `adjusted_delta_n_m`; `e_m`, `n_m` (adjusted coordinates of the `to` station) |
| `total_length_m` | Sum of the distances |
| `sum_delta_e_m`, `sum_delta_n_m` | Sums before the correction |
| `misclosure_e_m`, `misclosure_n_m` | Computed end point − known end point |
| `linear_misclosure_m` | √(E² + N²) |
| `accuracy_ratio` | N in "1 in N". `null` if the linear misclosure is less than 0.001 mm |

**`least_squares`**

If there is no solution, `status` is `"error"` and `message` gives the reason. This occurs when
there is no unknown station. Otherwise `status` is `"ok"` and there are these members:

| Member | Meaning |
| --- | --- |
| `iterations`, `last_shift_mm` | Number of iterations, and the largest coordinate change in the last one |
| `degrees_of_freedom` | Always 3 for this kind of traverse |
| `weighted_sum_of_squares` | Σ(residual ÷ standard error)² |
| `variance_factor`, `sigma0` | σ₀² and σ₀ |
| `chi_squared_test` | `probability_percent`; `critical_value`, the limit of the weighted sum of squares; `variance_factor_limit`; `sigma0_limit`; `within_limit` |
| `residual_limit` | A standardised residual larger than this is flagged |
| `stations[]` | `id`, `e_m`, `n_m`; `scaled` and `unscaled`, each with `se_e_mm`, `se_n_mm`, `semi_major_mm`, `semi_minor_mm`; `ellipse_bearing_deg`, the bearing of the long axis from 0° to 180° |
| `angles[]` | `at`, `back`, `forward`; `observed_deg`, `_dms`; `adjusted_deg`, `_dms`; `residual_sec`; `sigma_sec`; and the test members below |
| `distances[]` | `from`, `to`; `observed_m`; `adjusted_m`; `residual_mm`; `sigma_mm`; and the test members below |
| Test members | `redundancy` from 0 to 1; `standardised_residual`, or `null` if nothing checks the observation; `flagged` |
| `most_likely_error` | The flagged observation with the largest standardised residual: `kind` (`angle` or `distance`) and `index` from 0. `null` if nothing is flagged |
| `covariance` | `order` of the rows and columns, for example `B.E`, `B.N`; `matrix_mm2`, scaled by σ₀² |

`scaled` values are multiplied by σ₀. `unscaled` values come from the input standard errors only.
The ellipses are standard ellipses (about 39% probability).

**`comparison[]`** has `id`, `bowditch_e_m`, `bowditch_n_m`, `least_squares_e_m`,
`least_squares_n_m`, `difference_e_mm`, `difference_n_mm` (least squares − Bowditch) and
`distance_mm`.

**Refused input** gives `{"ok": false, "errors": [...]}`. Each error has a `field` such as
`legs[1].dist`, a `message` in plain English and a `kind`: `file` (the text cannot be read),
`structure` (the parts do not match) or `value`.

## What it was checked against

- Calculations done by hand, written out in `crates/core/tests/hand_calculation.rs`: a
  right-angled traverse for Bowditch and a straight traverse for least squares.
- Two worked examples in the textbook *Engineering Surveying*, 6th edition (2007), Tables 6.1 and
  6.2, for the Bowditch method. See `crates/core/tests/textbook.rs`. In Table 6.2, the printed
  Easting of the last point does not agree with the printed distance and bearing, so that value and
  the misclosure in E are not compared.
- A separate calculation in Python with SciPy, for both methods. `tools/crosscheck.py` compares the
  two examples and 200 random traverses. The coordinates agree to better than 0.001 mm.
- For the grid transformation, a calculation done by hand and a separate calculation in NumPy, for
  the example and 200 random transformations. The converted points agree to better than 0.001 mm.
- Traverses with no errors, which must need no corrections.

To run the comparison, install `numpy` and `scipy`. Then:

```bash
cargo build && python3 tools/crosscheck.py
```

## Reporting a problem

"Report a problem" at the top of each page opens a dialog. In the accessible version it is a page. It shows the whole report: the
description, the tool, the version, the browser, the size of the window, the last errors of the
program and the data that is entered. The data can be left out. The button then opens the GitHub form
in `.github/ISSUE_TEMPLATE/problem.yml` with its boxes filled in. Nothing is sent until the user
submits that form. A report that is too long for a link is copied, and the user pastes it. Without a
connection, the report can be copied or downloaded.

## Publishing

`.github/workflows/pages.yml` runs all of the checks on each push to `main`. It then deploys the
site to GitHub Pages. In the repository settings, under Pages, set the source to "GitHub Actions".

The site is at <https://tools.engtec.uk>. The address is entered in the same settings page, and a DNS
`CNAME` record points to `engtec-solutions.github.io`. A `CNAME` file in the repository is not needed.
All of the links in the site are relative, so it works at any address. The browser tests run it below
`/survey-tools/`.

`build.sh` writes the version from `Cargo.toml` and the commit into the site. They are at the top of
every page, and at the bottom in the accessible version. If `web/` is served without a build, the
version is "dev".

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). Changes are listed in
[CHANGELOG.md](CHANGELOG.md).

## Licence and trademarks

Copyright (c) Engtec Solutions Ltd. All rights reserved. Licensing terms are to be confirmed: see
[LICENSE](LICENSE). The licences of the open-source components are in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

The Engtec name and the logo files in `web/img` are trademarks of Engtec Solutions Ltd. You may not
use them without permission.
