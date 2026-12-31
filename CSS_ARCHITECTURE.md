# ASTRA CSS contract

[scripts/css-sources.mjs](scripts/css-sources.mjs) lists the two sources in load order. `npm run build:css` compiles them to `astra.bundle.css`, the only stylesheet that the page and the APK load. Do not edit the bundle.

| Source | Owns |
| --- | --- |
| [screen.css](ui/hybrid/screen.css) | Embedded fonts, tokens, shell, tabs, dialogs, every shared component, responsive and enlarged-text rules |
| [profile.css](ui/hybrid/profile.css) | Birth form and city results only, under `#birthForm` and `#places` |

## Rules

- `#app` defines the light tokens and `#app.night` overrides them. Use `--paper`, `--fg`, `--muted`, `--berry`, `--soft`, `--line`, `--rule`, `--on` and `--active` rather than a new literal color.
- `--tp` and `--bt` are the only safe-area sources.
- Change the rule that owns a component instead of appending an override for one screen.
- Remove a class with its last use. The ownership test fails on a selector that no markup uses.
- Width thresholds are 350, 355 and 540 px. Height thresholds adapt the sky and wheel on short screens.
- Styles, fonts and images stay local. Remote URLs fail the tests.
- `!important` is reserved for reduced motion. [css-debt-baseline.json](tests/css-debt-baseline.json) also caps raw colors per file: lower it when literals are removed, and ask the project owner before raising it.

`npm run lint:css` runs Stylelint, the ownership test and the debt test. The [component catalog](docs/ui-catalog.md) shows shared components with the production bundle.
