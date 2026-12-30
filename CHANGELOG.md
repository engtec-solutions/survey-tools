# Changelog

All notable changes to this project are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 0.3.0 - 2026-12-30

### Added

- An accessible version of every tool, at `accessible/`. It is made for phones and tablets, screen
  readers, large text and use without a mouse:
  - a list of tasks with their status, one task on each page, and a separate page for each station
    and point;
  - errors in a list at the top of the page and beside each field, with links between them;
  - separate boxes for degrees, minutes and seconds, and a keyboard for numbers on a phone;
  - the same results, plan, files, CSV export and printed report as the full version, from the same
    saved data.
- Phones, tablets and very narrow windows open the accessible version first. Other screens open the
  full version first. Every page has a link to the other version, and the site remembers the choice.
- Automatic checks of every page of the accessible version against WCAG 2.2 at level AA.

### Removed

- The simple version of the traverse adjustment. The accessible version replaces it.

## 0.2.0 - 2026-12-30

### Added

- Engtec Survey Tools, a site with one screen for each tool:
  - a Bowditch traverse tool and a least squares traverse tool, which share one traverse;
  - a table for the observations that works like a spreadsheet, with paste from Excel, undo and
    messages in the cells;
  - a plan that moves and zooms and that shows the misclosure and the error ellipses;
  - results that change as the user types, with a pass or fail against the chosen limits;
  - traverse files, CSV export, a printed report and use without a connection.
- A one-sided chi-squared test of the variance factor, at 5% unless another probability is chosen,
  and a limit of 4 for standardised residuals, which can also be changed. The optional members
  `chi_squared_percent` and `residual_limit` keep these choices in the traverse file.
- A grid transformation tool, which converts coordinates between the national grid and a site grid:
  - a least squares fit to two or more common points, with the scale computed, fixed at 1 or entered,
    and the residuals, the RMS and a flag for a point that does not fit;
  - conversion of a whole CSV file in either direction, with every other column kept;
  - a plan in either grid with the lines of the other grid, a transformation file, a CSV export and a
    printed report.
- `grid-cli`, a command line tool for the grid transformation.
- Blocks of cells in the tables: select them with the mouse or the keyboard, then copy, cut, clear or
  paste them. Blocks of the results can be copied too.
- An optional `min_ratio` member in the traverse file, for the accuracy ratio that is required.
- The version and the commit at the top of every page.
- "Report a problem", which fills in a GitHub form with the version, the browser and the data that is
  entered. The user sees the whole report first, and can leave the data out.

## 0.1.0

The first version. It was not published.

### Added

- Bowditch adjustment of link and closed loop traverses, with every step shown.
- Least squares adjustment by variation of coordinates, with residuals, standard errors, error
  ellipses and flags for possible mistakes.
- A simple version of the traverse adjustment as one page, with both methods and a comparison.
- `traverse-cli`, a command line tool that prints the full result as JSON.
- User stories as Gherkin scenarios, which run with the tests.
