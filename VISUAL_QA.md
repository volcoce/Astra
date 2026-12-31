# ASTRA visual checks

The browser suites load the shipped bundles with the real engine, a fixed clock and a synthetic profile. They mock only the city search.

| Suite | Checks |
| --- | --- |
| `tests/ui-smoke.py` | User scenarios, storage, focus, keyboard, touch and enlarged text. Writes the captures |
| `tests/ui-referential.py` | Every shell state at six widths: geometry, WCAG A/AA rules and date contrast on the calendar band |
| `tests/ui-responsive.py` | 11 states × 29 viewports × 2 themes, 638 cases |
| `tests/ui-final-matrix.py` | 11 states × 7 widths × 2 themes with WCAG A/AA rules, 154 cases |
| `tests/ui-catalog.py` | Shared components in the [catalog](docs/ui-catalog.md) |
| `tests/visual-regression.py` | Capture width, nonblank rendering and theme colors |

Run `smoke` before `visual`, as described in the [development guide](docs/development.md#browser-integration-tests). Reports and captures go to `tests/artifacts/`, which CI uploads.

The visual step is not a pixel comparison with approved images. Pixel comparisons for the current version are [suspended](CONTRIBUTING.md), and the [B6 audit](docs/css-b6-validation.md) keeps its own historical evidence. A person must still review the captures.

Do not change a threshold, a matrix size or a reference color to make a check pass. Explain the product change and get the project owner's approval.
