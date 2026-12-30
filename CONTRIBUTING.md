# Contributing

Thank you for helping to improve Engtec Survey Tools. Surveyors use the results in their work, so
correct results matter more than new features.

## Build and test

See the README for the tools that you need. Before you open a pull request, run:

```bash
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
./build.sh
npm test                # needs Node.js 22.15 or later, and no packages
npm run test:browser    # needs Chrome or Chromium
```

If Chrome is not found, set `CHROME` to the program. Without it, the browser scenarios are skipped.

The boxes of `.github/ISSUE_TEMPLATE/problem.yml` are filled in by their `id`. If you change one,
change `web/js/problem.js` too.

If you change the calculation, also run `tools/crosscheck.py`. If you change a dependency, run
`tools/notices.py`. It stops if a licence is not permissive.

## Rules

- **Every change in behaviour comes with a Gherkin scenario** in `features/`. Write the scenario
  first. Then make it pass.

  | Folder | What it describes | Steps |
  | --- | --- | --- |
  | `features/calculation` | The calculation | `crates/core/tests/acceptance.rs` |
  | `features/grid` | The calculation of the grid transformation | `crates/core/tests/grid_acceptance.rs` |
  | `features/app` | Entry, copy and paste, files and results | `tests/app.test.js` |
  | `features/browser` | The screen and the keyboard | `tests/browser.test.js` |

- All of the calculation is in `crates/core`. The site and the command line tool only show results.
- Do not round during a calculation.
- Text on the screen is plain English with UK spelling: short sentences, one meaning, no idioms.
- The site makes no request to any other site. "Report a problem" is a link that the user follows. It has no tracking and no cookies.
- A tool fills the screen. On a desktop screen the page does not scroll: only a pane can.
- Readers have different fonts. A column gets its width from `data-room`, the widest usual value, and
  not from a number of pixels. The browser tests also use a wide font.
- Results and drawings change as the user types. There is no "calculate" button.
- Everything can be done from the keyboard, focus is visible and every control has a label.
- The versions of the `wasm-bindgen` crate and tool must be the same. Change the version in
  `crates/wasm/Cargo.toml` and in the README.

## Adding a tool

1. Add the tool to the list in `web/js/tools.js`.
2. Write `web/js/tools/<id>.js`. It exports `mount(container)`, which builds the screen, and can
   export `explain()`, which shows the method. A traverse tool gives `mountTraverse` its settings
   and a `results` function. Any other tool builds its own screen in `mount`, as `web/js/transformation/screen.js`
   does. `planPane`, `resultsPane`, `spreadsheet` and `splitter` are for every tool.
3. Copy `web/bowditch/index.html` to `web/<id>/index.html`. Change the title, the description and
   `data-tool`.
4. Add a drawing for the front page in `web/js/home.js`.
5. Give `reportData` a function that describes the state, for "Report a problem".
6. Add the scenarios.

The header, the front page and the offline copy then have the new tool.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org): `feat:`, `fix:`, `test:`, `docs:`,
`build:`, `ci:`, `chore:` or `refactor:`.

- Write the subject as an instruction, in fewer than 72 characters.
- Use the body to say why, if the reason is not obvious.
- Keep commits small. The tests must pass at each commit.
- Add changes that a user can see to `CHANGELOG.md`.

## Version

The version is only in `Cargo.toml`, under `[workspace.package]`. Change it there and in
`CHANGELOG.md`, and run `cargo build` to update `Cargo.lock`.
