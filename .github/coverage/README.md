# Bytewell authored coverage

From the repository root, with Node and the pinned Playwright Chromium:

```sh
npm ci --prefix .github/coverage --ignore-scripts --no-audit --no-fund
node .github/coverage/node_modules/playwright/cli.js install --only-shell chromium
npm --prefix .github/coverage run report
```

The report combines the authored interpreter tests, browser editor regression, and actual loopback HTTP requests with unchanged coverage scope. The server fixture records the configured listen arguments while binding an ephemeral loopback port. A raw branch map can be saved by supplying a filename to `node .github/coverage/report.cjs`.

The expanded suite reaches 340/340 lines and 650/658 branches (98.78%). The interpreter and example modules have 100% line and branch coverage. Eight alternatives remain included:

- Three missing editor branches handle errors without physical line numbers. Normal compiler and interpreter errors reached by the editor carry a source location.
- The paused-state rendering includes defensive cases where a runnable machine has no next node. Normal reaching the end marks it done.
- The example handler guards against a missing example ID, but the buttons are generated from the same array used for lookup.
- Immediate mode guards against a multi-statement program. Ordinary editor interaction goes through a single-line immediate input.
- The preview server's out-of-root rejection remains in the report.
