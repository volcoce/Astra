# Galaxy A15 measurements — 2027-01-01

Startup, speed and memory of the Rust engine against the former JavaScript engine, on the owner's phone. This is not the full [device validation](p0-android-validation.md): TalkBack, rotation, large text, backup and the other protocol items are NOT RUN here.

| | |
| --- | --- |
| Device | SM-A156B (Galaxy A15 5G), Android 16, 4 GB |
| WebView | 159.0.8154.107 |
| Former engine | `7b14097`, JavaScript engine by default |
| Rust engine | `504f820` |
| Package | Separate test APK, not merged, synthetic profile. SHA-256 `243e9250f5ea62c4fa2c0e15a6a0a290be19b17bc2c013471f3f24614cfea00c` |
| Method | 5 cold starts per version, alternated, process ended between runs. Median (maximum). |

| Measurement | JavaScript | Rust |
| --- | --- | --- |
| Touch to first ready screen, ms | 887 (1845) | 803 (1092) |
| Page part of it, ms | 599 (1151) | 503 (649) |
| Application memory, without the web renderer, MB | 242 (249) | 241 (244) |
| JavaScript memory of the page, MB | 9.5 (9.5) | 9.5 (9.5) |
| Open the sky of the day, ms | 19.7 (22.8) | 25.7 (33.4) |
| Open a planet, ms | 34.3 (38.3) | 27.5 (29.1) |
| Open the calendar, ms | 290 (428) | 287 (383) |
| Next month, Sun, ms | 387 (431) | 348 (370) |
| Next month, Moon, ms | 790 (832) | 745 (759) |
| Open the natal chart, ms | 60.4 (63.3) | 59.5 (66.7) |
| 300 positions, ms | 18.2 (21.7) | 11.9 (14.7) |
| 10 natal charts, ms | 57.5 (60.0) | 70.2 (74.4) |
| Signs over 30 days, ms | 415 (422) | 386 (411) |
| 120 rises and sets, ms | 60.9 (67.3) | 19.1 (19.2) |
| 12 Moon quarters, ms | 7.6 (8.3) | 3.5 (3.6) |

Limits: an application cannot read the memory of the web renderer process, and WebView rounds the JavaScript figure. The memory rows do not prove that both engines use the same total. No acceptance budget was set before the measurement.

## Slow spots found

- Calendar: each civil time conversion created new `Intl.DateTimeFormat` objects, 2,246 of them for one lunar month. This cost was the same with both engines.
- Natal chart: the page reads 15 house values, and Rust computed all the houses again for each one.
- Sky of the day: this action does not call the engine, so its difference does not come from the Rust calculations.

Both causes are now fixed. The effect was measured in desktop Chromium with the processor slowed four times, which gives times close to the phone. It has not been measured on the phone.

| Measurement, ms | Before | After |
| --- | --- | --- |
| Open the calendar | 386 | 98 |
| Next month, Sun | 302 | 61 |
| Next month, Moon | 745 | 93 |
| Open the natal chart | 64 | 51 |
| 10 natal charts | 70 | 18 |
