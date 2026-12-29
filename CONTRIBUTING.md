# Contributing

Thank you for helping to improve the calculator. Learners use it to check their own work, so
correct results matter more than new features.

## Build and test

See the README for the tools that you need. Before you open a pull request, run:

```bash
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
./build.sh
```

If you change the calculation, also run `tools/crosscheck.py`. If you change a dependency, run
`tools/notices.py`. It stops if a licence is not permissive.

## Rules

- **Every change in behaviour comes with a Gherkin scenario** in `features/`. Write the scenario
  first. Then make it pass. The steps are in `crates/core/tests/acceptance.rs`.
- All of the calculation is in `crates/core`. The page and the command line tool only show results.
- Do not round during a calculation.
- Text for learners is plain English with UK spelling: short sentences, one meaning, no idioms.
- The page makes no request to any other site. It has no tracking and no cookies.
- The page must work with a keyboard, with a screen reader and at phone width.
- The versions of the `wasm-bindgen` crate and tool must be the same. Change the version in
  `crates/wasm/Cargo.toml` and in the README.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org): `feat:`, `fix:`, `test:`, `docs:`,
`build:`, `ci:`, `chore:` or `refactor:`.

- Write the subject as an instruction, in fewer than 72 characters.
- Use the body to say why, if the reason is not obvious.
- Keep commits small. The tests must pass at each commit.
- Add changes that a user can see to `CHANGELOG.md`.
