# R1 — ASTRA Core engine contract

**Status:** the only [application engine](#application-engine). R0 retains its scalar ABI version 1 and numerical rules. R1 adds validated types without changing the ABI, stored data or current JavaScript exports. No new Cargo dependency is introduced.

The [astronomical engine validity envelope](rust-astronomical-envelope.md) distinguishes this prototype UTC domain from JPL dynamical coverage, actual UI/search margins and unavailable capabilities; it does not widen R1.

## Domain contracts

| Type | Contract |
| --- | --- |
| Longitude | Finite degrees normalized to [0, 360); radians are never implicit. |
| UtcInstant | Integer Unix milliseconds in UTC, inclusive range 1900-01-01 to 2100-12-31 (prototype bounds). |
| GeoPosition | Latitude [-90, 90], longitude [-180, 180]; north and east are positive. |
| Body | The ten existing exact English body identifiers. |
| Zodiac | Tropical or sidereal; the Lahiri approximation remains approximate. |
| HouseSystem | `placidus`, `equal`, `whole`. |
| BirthTime | A known instant or an explicitly estimated local noon; these are distinct states. |
| NatalRequest | Instant and time quality, location, zodiac, and house system. |
| CoreError | Typed errors with stable, nonlocalized error codes. |

The JavaScript host resolves IANA civil times, ambiguous folds and estimated local noon before converting to UTC. The R1 bounds apply to UTC instants and are stricter than the equivalent civil-year boundaries at extreme time zones. A future adapter must handle timezone offsets and sampling margins explicitly; it must never silently truncate them. Do not apply this contract to transit dates until these boundaries are validated.

Polar coordinates are valid inputs, not a guarantee that Placidus houses are available. An unknown birth time forbids ASC, MC, houses and natal lunar contacts. Estimated noon is **not** an inferred actual birth time. Computation outputs and their provenance must be specified alongside the relevant implementation; see [historical house and aspect work](rust-migration.md) and [ephemeris and event calculation evaluation (#52)](https://github.com/volcoce/Astra/issues/52).

## Analytical ephemeris

`analytical_ephemeris` ports the Astronomy Engine 2.1.19 paths that the application used before: apparent geocentric longitude for the ten bodies, moon phase and Greenwich apparent sidereal time. It keeps the same model, so the two implementations can be compared directly and any difference is a porting defect. It has the accuracy of that package, measured in the [position matrix comparison](jpl-position-matrix-comparison.md), and is not an independent reference.

This model serves the first integration experiments ([#53](https://github.com/volcoce/Astra/issues/53)–[#55](https://github.com/volcoce/Astra/issues/55)) because it needs no kernel file and covers every date the application can request. DE440s remains the candidate for a later accuracy improvement. No kernel becomes a silent fallback for the other model.

- `EphemerisInstant` accepts integral Unix milliseconds from 1897-12-30T23:00:00.000Z to 2103-01-02T00:59:59.999Z, the search margins of the [validity envelope](rust-astronomical-envelope.md#4-actual-app-search-margins-and-proposed-fixture-envelope). `UtcInstant` keeps its narrower bounds.
- Time follows the JavaScript convention: civil milliseconds are treated as UT and converted with the Espenak–Meeus Delta T approximation.
- Unsupported instants and failed computations return a typed `EphemerisError`, never a clamped value.

The scalar WASM exports are additive to ABI version 1 and return NaN for unsupported input. `astra_ephemeris_version` returns 1 for the conventions below.

| Export | Result |
| --- | --- |
| `astra_body_longitude(body, unix_ms, zodiac)` | Degrees in [0, 360). `body` is the index in `BODY_IDS`; `zodiac` is 0 for tropical, 1 for approximate sidereal. |
| `astra_moon_phase(unix_ms)` | Moon minus Sun, degrees in [0, 360). |
| `astra_sidereal_time(unix_ms)` | Hours in [0, 24). |
| `astra_moon_illuminated_fraction(unix_ms)` | Lit part of the lunar disc, 0 to 1. |
| `astra_next_moon_quarter(unix_ms, field)` | Field 0: quarter (0 new, 1 first, 2 full, 3 last). Field 1: its Unix milliseconds. |
| `astra_next_crossing(body, latitude, longitude, height, direction, unix_ms, limit_days)` | Next rise (direction 0) or set (1) in Unix milliseconds. Positive infinity when it does not happen within `limit_days` (0 to 366). |
| `astra_next_culmination(body, latitude, longitude, height, unix_ms)` | Next highest passage in Unix milliseconds. |

`sky_events` ports the reference searches for these events, with their 0.1-second threshold and refraction model. Heights are metres above sea level, from −500 to 11,000. WASM parity compares 601 instants across the domain and the whole globe, poles included, within one millisecond.

The planetary series and Pluto states in `analytical_tables.rs` are generated from the locked npm package by `node scripts/generate-ephemeris-tables.mjs`; `npm test` fails if they differ. WASM parity compares 4,097 instants across the whole domain, within 1e-7 degrees (hours for sidereal time).

## Astrological rules

`sky_rules` holds the rules that the application applies to positions. `aspects` and `houses` hold natal aspects and the equal and whole-sign divisions. The exports below are additive to ABI version 1 and return NaN for unsupported input.

| Export | Result |
| --- | --- |
| `astra_is_retrograde(body, unix_ms)` | 1 when the longitude decreases over the two hours around the instant, otherwise 0. |
| `astra_sign_of(longitude)` | Sign, 0 Aries to 11 Pisces. |
| `astra_next_sign_change(body, zodiac, from_ms, until_ms)` | First millisecond in another sign, `until_ms` included. Positive infinity when there is none. |
| `astra_find_exact_aspects(from_ms, until_ms)` | Number of aspects that become exact between two bodies, over at most 32 days. The list stays in the module until the next call. |
| `astra_exact_aspect_value(index, field)` | One aspect of that list. Fields: 0 first body, 1 second body, 2 directed angle (0 to 300), 3 Unix milliseconds. |
| `astra_closest_aspect(first, second, field)` | Aspect nearest to the angle between two longitudes. Fields: 0 aspect (0 conjunction to 4 opposition), 1 unrounded orb, 2 whether the first is ahead (1) or behind (0). |
| `astra_nearest_exact_aspect(body, other, point, aspect, ahead, unix_ms)` | Nearest exact instant, within 15 days for the Moon and 60 days for other bodies. `other` 10 means the fixed longitude `point`. Positive infinity when there is none. |
| `astra_in_house(longitude, cusp, next)` | 1 when the longitude is in the house. The start belongs to it, the end does not. |

`tests/reference-rules.mjs` keeps the former JavaScript rules. Parity tests compare both over 1900–2100. One rule changed on purpose: the instant when the Sun enters a sign is now exact to the millisecond instead of about five seconds, like the Moon.

## Application engine

`astro/ephemeris-provider.mjs` is the only application module that calls the Rust module. It supplies body longitudes, moon phase, lit fraction and quarters, rise, set and culmination, and Placidus houses with their angles to `astro/runtime.mjs`. Natal chart, daily sky, sign changes and aspects are built on them.

- The page loads `astra_core.wasm` before the first screen, then checks ABI version 1, ephemeris version 1 and the required exports. If any step fails, the app shows its startup error with a retry button. Saved data is not touched.
- An unsupported value throws. No other engine replaces it.
- Still JavaScript: civil time, the orb limits that decide what a screen shows, drawing geometry, and functions that no screen uses: `transitSnapshot`, `transitContactWindow`, `compositeMidpoints`, `secondaryProgressions` and the contact and station searches of `calculateMonth`.
- `tests/reference-engine.mjs` keeps the former calculations as an independent reference for the parity tests. It is not bundled or packaged.

Rollback: revert the change that removed the JavaScript engine. Calculated positions are not stored, so no migration is needed. Galaxy A15 measurements ([#54](https://github.com/volcoce/Astra/issues/54)) are still required before a release.

## Existing JavaScript API inventory

- `astro/core.mjs`: `mod`, `signed`, `angularDistance`, `BODY_IDS`, `ASPECTS`, `TARGETS`, `signNames`, `locationLabel`, `formatSign`, `wallFields`, `localToUtc`, `isoDay`, `validateProfile`.
- `astro/runtime.mjs`: `BODIES`, `BODY_FR`, `TRANSIT_ORB_POLICY`, `automaticTransitOrb`, `tropicalLongitude`, `longitude`, `signIndex`, `nextSignChange`, `exactAspects`, `closestAspect`, `nearestExactAspect`, `natalChart`, `transitSnapshot`, `moonPhase`, `moonIlluminatedFraction`, `nextMoonQuarter`, `moonQuarters`, `nextCrossing`, `nextCulmination`, `dailySky`, `sunSignIngress`, `moonSignChanges`, `upcomingMoonPhases`, `transitContactWindow`, `compositeMidpoints`, `secondaryProgressions`, `calculateMonth`. It also re-exports the presentation and domain functions described below.
- `astro/natal.mjs`: `houseOf`, `natalAspects`, `HOUSE_SYSTEMS`, `selectHouseSystem`.
- `astro/chart-layout.mjs`: `MIN_LABEL_SPACING_DEGREES`, `layoutPlanetLabels`, `groupWheelPlanets`.
- `astro/natal-learning.mjs`: `NATAL_ASPECT_FILTERS`, `describeNatalPillar`, `natalDistribution`, `natalDignities`, `formatSignExact`, `formatOrbExact`, `filterNatalAspects`, `describeNatalPlanet`, `describeNatalHouse`, `describeNatalAspect`.
- `astro/places.mjs`: `GEOCODING_PROVIDER`, `GEOCODING_ENDPOINT`, `normalizePlace`, `searchCities`.
- `astro/interpretations.mjs`: `PLANET_THEMES`, `ASPECT_THEMES`, `DISCLAIMER`, `describeEvent`.
- `astro/aspect-readings.mjs`: `ASPECT_BODIES`, `ASPECT_NAMES`, `PLANET_ROLES`, `ASPECT_MODES`, `describeAspectPair`.

The JavaScript core owns the frozen `BODY_IDS` order and the five major `ASPECTS`. The runtime keeps a separate mutable `BODIES` copy for compatibility. Contact angles use the undirected 0–180° range. Only exact event searches use additional mirrored targets on the 360° circle. [Catalog tests](../tests/engine-catalog.test.mjs) pin body order, labels, glyphs and angles independently.

The browser interface `window.ASTRA_ENGINE` is defined at the end of `astro/runtime.mjs`. Its contract, including `astra-public-v1` persistence and French UI strings, remains unchanged, except that direct engine functions replace the former `Astronomy` group, which only the interface used. This inventory does not authorize removal of any JavaScript export.

## Target division of responsibilities

- **Rust core:** validated numerical calculations, houses and aspects, ephemerides, events and numerical precision rules.
- **JavaScript/TypeScript host:** network geocoding, IANA timezone resolution, UI, localized formatting, editorial interpretation and persistent storage.
- **UI presentation:** display geometry without changing the placement of physical planetary markers.

Astrological orbs and editorial conventions are not astronomical constants. The present module ownership and application integration boundary are defined in [ARCHITECTURE.md](../ARCHITECTURE.md).

## Validation and release boundary

R1 requires Rust tests for bounds, nonfinite values, identifiers, unknown birth times and parity with R0. Retain the R0 workflow and its 76,685 numerical comparisons. Historical B6 remains unchanged. R1 was originally a stacked PR targeting R0, to be retargeted to `main` and revalidated after the R0 merge; this is historical workflow context, **not an instruction to reopen a merged branch**. No accuracy or performance certification is implied by these prototype tests.
