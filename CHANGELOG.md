# Changelog

All notable changes to this project are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

These changes are for version 0.1.0.

### Added

- Bowditch adjustment of link and closed loop traverses, with every step shown.
- Least squares adjustment by variation of coordinates, with residuals, standard errors, error
  ellipses and flags for possible mistakes.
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
- Blocks of cells in the tables: select them with the mouse or the keyboard, then copy, cut, clear or
  paste them. Blocks of the results can be copied too.
- An optional `min_ratio` member in the traverse file, for the accuracy ratio that is required.
- A simple version of the traverse adjustment as one page, with both methods and a comparison.
- `traverse-cli`, a command line tool that prints the full result as JSON.
- User stories as Gherkin scenarios, which run with the tests.
