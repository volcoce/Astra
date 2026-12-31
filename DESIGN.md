# ASTRA design contract

ASTRA is a personal sky atlas that people read, not a trading terminal or an instrument panel. A screen should say what the sky is doing, then let the reader explore, then expose the measurements.

## Identity

- An illustrated lake landscape sits above a paper sheet. Its light follows the Sun in Paris, or the scene chosen in settings. Content never sits directly on the landscape without its own surface.
- Fraunces is used for headings and Nunito for the interface. Both are embedded.
- Light paper is `#fffaf0`, dark paper is `#2e233f`. The page background, the startup background on Android and the system bars use the same values.
- Element colors carry meaning: fire is coral, earth green, air yellow and water blue. Each also has a sign glyph or a name, so color is never the only cue.
- Pink marks a selection. Berry marks text actions.
- Mood faces keep their label visible.

## Natal wheel and calendar

- Physical longitude marks never move. Only a glyph may shift to avoid a collision, with a leader line to its mark.
- The wheel keeps the Ascendant on the left. It is not drawn when the birth time is unknown.
- The calendar band is continuous across days. The ingress line falls at the calculated time within its day, not at midnight.
- The Moon phase is shown on its own day, with a text equivalent.

## Writing

- French interface copy, informal **tu**, short sentences.
- Name the action on the button. Avoid repeated kickers and decorative captions.
- Never promise an outcome. Interpretations are symbolic and measurements are calculated.

## Motion

Motion explains a change of state. It stays short, can be interrupted and disappears with reduced motion. The accelerated sky preview starts only on request and always shows a stop button.

## Before calling a visual change done

1. Read the captures at 320, 393, 768 and 1280 px in both themes, including unknown birth time, empty journal and enlarged text.
2. Run the [visual checks](VISUAL_QA.md).
3. Ask the project owner to approve new reference colors. A passing script is not approval.
