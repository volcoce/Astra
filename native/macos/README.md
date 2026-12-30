# Native Apple Silicon preview

This isolated experiment for #74 uses SwiftUI on macOS 13+ and a static Rust bridge. It does not activate a new provider on Android. PR #112 remains the visual and interaction reference.

Run `bash native/macos/build.command` from the repository root on Apple Silicon with Xcode command line tools and rustup installed. The build uses the pinned Rust workspace toolchain and lockfile. Open `native/macos/build/ASTRA.app`. GitHub Actions also packages the app with ditto to preserve executable permissions. The build is ad hoc signed, without Developer ID or notarization.

The time picker resolves the local instant on the Mac. Sky.h passes UTC milliseconds to sky.rs and returns tropical Sun and Moon longitudes, lunar phase angle, angular separation and a major aspect within one degree. The Rust probe is experimental. The illustration uses clock-based scenery, not horizon positions. No profile, saved journal, external service, WebView or JavaScript is involved.

Check the date arrows, local clock, four lighting overrides, return to live mode, keyboard focus, resizing and VoiceOver on hardware. Check startup time and memory before considering broader adoption. The preview does not implement a complete planetary chart, calendar, journal or export. Remove this folder and its preview workflow to revert.
