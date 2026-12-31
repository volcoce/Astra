# ASTRA interface contract

One shell serves Android and the browser. [ui/hybrid](ui/hybrid/README.md) owns its code and storage behavior, [DESIGN.md](DESIGN.md) its visual identity, [CSS_ARCHITECTURE.md](CSS_ARCHITECTURE.md) its styles.

## Navigation

Five persistent tabs, in this order. The app opens on **Ce jour**. There are no URL routes: a reload returns to it.

| Tab | Question it answers | Main content |
| --- | --- | --- |
| Mon ciel | What is my natal chart? | Sun, Moon and Ascendant, wheel, then Positions, Équilibre or Aspects |
| Calendrier | When does something happen? | Month grid with a solar or lunar band, phases, mood and the selected day |
| Ce jour | What is the sky doing today? | Moon sign and phase, week strip, rise and set, daily number, mood. Pulling the sheet or pressing the sky opens **Le ciel maintenant** |
| Journal | How was my day? | Journée, Historique and Bilan |
| Explorer | What else can I read? | Numérologie, plus labelled previews |

The gear opens **Paramètres** from every tab: birth profile, theme, sky scene, backup, restore and deletion. Details open in one native dialog at a time. Close and Escape both work and return focus to the control that opened the dialog. When one panel replaces another, focus moves inside the new one.

Changes to navigation, routes or the number of tabs need approval from the project owner.

## Content rules

- Keep astronomical calculation and symbolic reading distinct. Never present astrology as prediction.
- Without a birth time, show no Ascendant, houses or wheel, and no exact natal Moon. Say why in one short sentence.
- State the time zone of displayed times. The daily sky uses Paris, other dates are read at local noon, and the birth place only affects the natal chart.
- The same event must show the same minute on every screen.
- Before a profile is saved, label the example as an example.
- Empty, error and unsaved states need a sentence that says what to do next.
- Text that people typed is always rendered as text, never as markup.

## Layout and accessibility

- The shell is a centered column of at most 480 CSS px. The page never scrolls sideways from 320 px up.
- Interactive targets measure at least 48 × 48 CSS px. Two cases cannot fit: seven-day rows and the five-mood row keep the full height but may be narrower. Planet tokens in the Équilibre grid measure 30 px because the arrows of the Positions pane reach the same planets at full size.
- Ordinary text reaches WCAG 2.2 AA contrast in both themes, including dates on the calendar band.
- At 200 % text size, navigation labels do not overlap and buttons are not truncated.
- Every action works by touch and keyboard, with a visible focus ring. A swipe always has a button equivalent.
- Reduced motion disables transitions and animations.
- Safe areas come from the native insets, with `env(safe-area-inset-*)` as fallback.

The [browser suites](docs/development.md#browser-integration-tests) check these rules. Physical Android and TalkBack checks remain [separate](docs/p0-android-validation.md).
