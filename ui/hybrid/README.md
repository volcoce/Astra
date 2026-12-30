# Hybrid appearance preview

Build with `npm run dev`. In **Paramètres → Apparence**, select **Essayer Hybride**. Use the gear and **Revenir à l’interface classique** to return. A normal reload restores the classic shell. Save any open forms first.

The WebView and desktop use the same runtime bundle. Only the selected interface mounts. The hybrid view consumes the validated local profile and the JavaScript engine. Its daily sky uses Paris, and its natal view uses the tropical zodiac. Missing profiles use a synthetic example. Edit the birth profile in the classic interface.

The experimental journal has a different schema for moods, energy and number observations. It uses `astra-hybrid-journal-v1` and its own import/export in **Journal → Historique**. Classic backups do not include it. Clearing all data removes both journals. Personal calendar events and advanced settings remain in the classic interface.

With the preview server running, run `python tests/ui-hybrid.py` using Playwright with Chromium. The test accepts optional `ASTRA_URL` and `CHROMIUM_PATH` overrides. Check Android back navigation, insets and file operations separately on a device.
