# Internal component catalog

```sh
npm run dev:ui
```

Open http://127.0.0.1:4173/ui-catalog/ or the port set in `PORT`. Only the local preview server serves it. Its files live in `dev/ui-catalog/`, outside the Android assets.

- The page uses `astra.bundle.css` and the markup of the shell. `catalog.css` only lays out the color samples.
- It previews both themes and simulated system insets, and never reads or writes a profile.
- Add an example and a check here when a component becomes shared.

`python tests/ui-catalog.py` checks interactions, target sizes, WCAG A/AA rules and overflow at four widths in both themes, then writes eight captures and a report to `tests/artifacts/ui-catalog/`. Simulated insets do not replace a test on a device.
