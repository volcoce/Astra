# ASTRA application shell

The app starts on Ce jour. The other persistent destinations are Calendrier, Explorer, Journal and Mon ciel. Settings opens a dialog. There is no shell switch. System, light and dark preferences apply to the same interface. The Paris daily sky is separate from the birth location.

The HTML entry point loads one CSS bundle from screen.css and profile.css. The engine and shell share the JavaScript bundle. Birth editing is available in settings and Mon ciel, including time-zone ambiguity and unknown time handling. A labelled example remains until a profile is saved.

Storage keeps astra-public-v1. On first load, migrate the preview journal once, combining distinct notes in chronological source order (original then preview) and taking the union of tags. Preview mood and energy take precedence on collisions. The original journal is archived in the full backup, including five-level energy values. Drafts and personal events remain stored but have no dedicated editor. Deleting the entire journal also clears the archive and drafts. Export a full backup before downgrading. In a browser, an export is a download. In the Android shell it goes through `ASTRA_NATIVE_FILES`, which opens the system picker.

Settings end with a temporary choice between Rust, the default engine, and the former JavaScript one. [engine-option.mjs](engine-option.mjs) loads Rust at startup, compares both engines and uses the former one for the session after a failure. See [the engine contract](../../docs/rust-core-contract.md#default-engine-and-fallback).

Run python tests/ui-hybrid.py against npm run dev. The other [browser suites](../../VISUAL_QA.md) start their own server. The retired four-tab shell, its styles and its tests are gone. Only the migration and backup of data saved by it remain.
