# ASTRA

ASTRA is a French-language astrology app for Android and the web. Explore your birth chart, track lunar phases and planetary transits, and keep a private journal.

ASTRA calculates charts offline and saves your profile and notes on your device. No account is required. City search uses Open-Meteo and needs an internet connection.

## Android preview

Open the latest successful [Android Preview run on `main`](https://github.com/volcoce/Astra/actions/workflows/android.yml?query=branch%3Amain+status%3Asuccess). Under **Artifacts**, download `ASTRA-PREVIEW-debug-Android17-stable-signature` and unzip it to get the APK.

Export a backup before uninstalling a previous build. Keep the JSON file private.

## Quick start

To run ASTRA in a browser, use Node.js 24.15 or later in the 24.x series, npm and [rustup](https://rustup.rs/). The Rust stages install the pinned toolchain and build the calculation engine.

```bash
git clone https://github.com/volcoce/Astra.git
cd Astra
npm ci
bash scripts/validate.sh rust-toolchain
bash scripts/validate.sh rust-assets
npm run dev
```

Open [127.0.0.1:4173](http://127.0.0.1:4173/).

[Build and test](docs/development.md) · [Architecture](ARCHITECTURE.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)
