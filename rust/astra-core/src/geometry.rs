//! R2.3 tropical horizon geometry, preserving the legacy numerical algorithm.
use crate::contract::{BirthTime, GeoPosition, HouseSystem};
use crate::normalize_angle as norm;
use std::cell::Cell;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TropicalHouses {
    pub ascendant: f64,
    pub midheaven: f64,
    pub cusps: [f64; 12],
    pub system: HouseSystem,
    pub polar_fallback: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum GeometryError {
    InvalidSiderealTime,
    GeographicPole,
}

fn equatorial(lon: f64, eps: f64) -> (f64, f64) {
    let l = lon.to_radians();
    let e = eps.to_radians();
    (
        norm((l.sin() * e.cos()).atan2(l.cos()).to_degrees()),
        (e.sin() * l.sin()).asin().to_degrees(),
    )
}

fn bisect(fn_value: impl Fn(f64) -> f64, first: f64, last: f64) -> Option<f64> {
    let mut a = first + 0.000_001;
    let mut b = last - 0.000_001;
    let mut fa = fn_value(a);
    let fb = fn_value(b);
    if !fa.is_finite() || !fb.is_finite() || fa * fb > 0.0 {
        return None;
    }
    for _ in 0..55 {
        let m = (a + b) / 2.0;
        let fm = fn_value(m);
        if !fm.is_finite() {
            return None;
        }
        if fm * fa <= 0.0 {
            b = m;
        } else {
            a = m;
            fa = fm;
        }
    }
    Some(norm((a + b) / 2.0))
}

/// GAST is supplied by the existing ephemeris provider, in hours.
///
/// # Errors
/// Returns an error for invalid sidereal time or a location at a geographic pole.
pub fn tropical_houses(
    birth: BirthTime,
    location: GeoPosition,
    gast: f64,
) -> Result<Option<TropicalHouses>, GeometryError> {
    if !birth.allows_angles_and_houses() {
        return Ok(None);
    }
    houses_at(birth.instant().unix_ms_f64(), location, gast).map(Some)
}

/// Known instant, already bounded by the caller's time contract.
#[expect(
    clippy::suboptimal_flops,
    reason = "Preserve the validated non-fused floating-point arithmetic order"
)]
fn houses_at(
    unix_ms: f64,
    location: GeoPosition,
    gast: f64,
) -> Result<TropicalHouses, GeometryError> {
    if !gast.is_finite() || !(gast * 15.0).is_finite() {
        return Err(GeometryError::InvalidSiderealTime);
    }
    let lat = location.latitude();
    if lat.abs() > 89.999 {
        return Err(GeometryError::GeographicPole);
    }
    let jd = unix_ms / 86_400_000.0 + 2_440_587.5;
    let centuries = (jd - 2_451_545.0) / 36525.0;
    let eps = (84381.448 - 46.8150 * centuries - 0.00059 * centuries * centuries
        + 0.001_813 * centuries * centuries * centuries)
        / 3600.0;
    let t = norm(gast * 15.0 + location.longitude()).to_radians();
    let phi = lat.to_radians();
    let e = eps.to_radians();
    let mc = norm(t.sin().atan2(t.cos() * e.cos()).to_degrees());
    let a = phi.cos() * t.cos();
    let b = phi.cos() * t.sin() * e.cos() + phi.sin() * e.sin();
    let mut asc = norm((-a).atan2(b).to_degrees());
    let east = -t.sin() * asc.to_radians().cos() + t.cos() * e.cos() * asc.to_radians().sin();
    if east < 0.0 {
        asc = norm(asc + 180.0);
    }
    let fallback = || TropicalHouses {
        ascendant: asc,
        midheaven: mc,
        cusps: [0_u8, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(|i| norm(asc + 30.0 * f64::from(i))),
        system: HouseSystem::Equal,
        polar_fallback: true,
    };
    let first = if asc < mc { asc + 360.0 } else { asc };
    let ic = mc + 180.0;
    let desc = first + 180.0;
    if lat.abs() >= 66.56 || !(mc < first && first < ic && ic < desc && desc < mc + 360.0) {
        return Ok(fallback());
    }
    let ra0 = equatorial(mc, eps).0;
    let mut cusps = [
        asc,
        0.0,
        0.0,
        norm(ic),
        0.0,
        0.0,
        norm(desc),
        0.0,
        0.0,
        mc,
        0.0,
        0.0,
    ];
    for (house, start, finish) in [
        (11_usize, mc, first),
        (12, mc, first),
        (2, first, ic),
        (3, first, ic),
        (5, ic, desc),
        (6, ic, desc),
        (8, desc, mc + 360.0),
        (9, desc, mc + 360.0),
    ] {
        let equation = |l| {
            let (ra, declination) = equatorial(l, eps);
            let cos_arc = -phi.tan() * declination.to_radians().tan();
            let semi = cos_arc.acos().to_degrees();
            let target = match house {
                11 => -semi / 3.0,
                12 => -2.0 * semi / 3.0,
                2 => -semi - (180.0 - semi) / 3.0,
                3 => -semi - 2.0 * (180.0 - semi) / 3.0,
                5 => -180.0 - (180.0 - semi) / 3.0,
                6 => -180.0 - 2.0 * (180.0 - semi) / 3.0,
                8 => -360.0 + 2.0 * semi / 3.0,
                9 => -360.0 + semi / 3.0,
                _ => return f64::NAN,
            };
            -norm(ra - ra0) - target
        };
        let Some(cusp) = bisect(equation, start, finish) else {
            return Ok(fallback());
        };
        let Some(slot) = house.checked_sub(1).and_then(|index| cusps.get_mut(index)) else {
            return Ok(fallback());
        };
        *slot = cusp;
    }
    Ok(TropicalHouses {
        ascendant: asc,
        midheaven: mc,
        cusps,
        system: HouseSystem::Placidus,
        polar_fallback: false,
    })
}

/// Inputs of `astra_tropical_house_value`, compared bit for bit.
type HouseInputs = [u64; 4];

thread_local! {
    /// Last houses computed for the scalar ABI: a chart reads its 15 fields in turn.
    static LAST_HOUSES: Cell<Option<(HouseInputs, TropicalHouses)>> = const { Cell::new(None) };
}

fn scalar_houses(unix_ms: f64, latitude: f64, longitude: f64, gast: f64) -> Option<TropicalHouses> {
    // A birth on 1 January 1900 east of Greenwich precedes `UtcInstant`.
    use crate::analytical_ephemeris::EphemerisInstant;

    let inputs = [unix_ms, latitude, longitude, gast].map(f64::to_bits);
    if let Some((known, houses)) = LAST_HOUSES.get() {
        if known == inputs {
            return Some(houses);
        }
    }
    let at = EphemerisInstant::from_unix_ms(unix_ms).ok()?;
    let location = GeoPosition::new(latitude, longitude).ok()?;
    let houses = houses_at(at.unix_ms(), location, gast).ok()?;
    LAST_HOUSES.set(Some((inputs, houses)));
    Some(houses)
}

/// Scalar ABI of the tropical houses.
///
/// Field 0 is ASC, 1 is MC, 2..=13 are cusps 1..=12, 14 is
/// the polar fallback indicator (0 = Placidus, 1 = equal houses).
/// Invalid inputs return NaN.
#[expect(
    unsafe_code,
    reason = "Stable scalar WASM ABI requires an unmangled export"
)]
#[no_mangle]
pub extern "C" fn astra_tropical_house_value(
    unix_ms: f64,
    latitude: f64,
    longitude: f64,
    gast: f64,
    field: u32,
) -> f64 {
    let Some(houses) = scalar_houses(unix_ms, latitude, longitude, gast) else {
        return f64::NAN;
    };
    match field {
        0 => houses.ascendant,
        1 => houses.midheaven,
        2..=13 => field
            .checked_sub(2)
            .and_then(|index| usize::try_from(index).ok())
            .and_then(|index| houses.cusps.get(index).copied())
            .unwrap_or(f64::NAN),
        14 => {
            if houses.polar_fallback {
                1.0
            } else {
                0.0
            }
        }
        _ => f64::NAN,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::contract::UtcInstant;

    fn known(utc: &str) -> Result<BirthTime, String> {
        let unix_ms = match utc {
            "2006" => 1_156_231_380_000,
            "1994" => 768_760_800_000,
            "2026" => 1_767_268_800_000,
            "2000" => 959_817_600_000,
            _ => return Err(format!("unknown test fixture: {utc}")),
        };
        Ok(BirthTime::Known(
            UtcInstant::new(unix_ms).map_err(|error| format!("{error:?}"))?,
        ))
    }

    fn angular_error(a: f64, b: f64) -> f64 {
        (norm(a - b + 180.0) - 180.0).abs()
    }

    #[test]
    fn kept_houses_never_answer_for_other_inputs() -> Result<(), Box<dyn std::error::Error>> {
        let charts = [
            [768_760_800_000.0, 48.85, 2.35, 8.0],
            [768_760_800_000.0, 48.85, 2.35, 8.5],
            [768_760_800_000.0, 48.85, 2.5, 8.0],
            [768_760_800_000.0, -48.85, 2.35, 8.0],
            [768_760_860_000.0, 48.85, 2.35, 8.0],
            [768_760_800_000.0, 70.0, 2.35, 8.0],
        ];
        let read = |[at, lat, lon, gast]: [f64; 4], field| {
            astra_tropical_house_value(at, lat, lon, gast, field).to_bits()
        };
        // Field by field, every call changes the chart; chart by chart, the houses are kept.
        let mixed: Vec<Vec<u64>> = (0..15)
            .map(|field| charts.iter().map(|chart| read(*chart, field)).collect())
            .collect();
        for (index, chart) in charts.iter().enumerate() {
            for (field, row) in (0..15).zip(&mixed) {
                check_eq!(
                    Some(&read(*chart, field)),
                    row.get(index),
                    "{index} {field}"
                );
            }
            check!(astra_tropical_house_value(f64::NAN, 48.85, 2.35, 8.0, 0).is_nan());
            check!(astra_tropical_house_value(768_760_800_000.0, 91.0, 2.35, 8.0, 0).is_nan());
        }
        Ok(())
    }

    #[test]
    fn swiss_ephemeris_reference_cusps() -> Result<(), Box<dyn std::error::Error>> {
        // Rounded Swiss Ephemeris 2.10 values already used by the legacy tests.
        let fixtures: [(&str, f64, f64, f64, [f64; 12]); 4] = [
            (
                "2006",
                43.6045,
                1.444,
                5.414_431_239_129_1,
                [
                    174.3394, 199.3089, 229.2715, 263.2604, 297.5949, 328.3247, 354.3394, 19.3089,
                    49.2715, 83.2604, 117.5949, 148.3247,
                ],
            ),
            (
                "1994",
                48.85,
                2.35,
                8.014_798_919_353_073,
                [
                    203.6669, 230.56, 263.34, 300.3757, 334.53, 2.11, 23.6669, 50.56, 83.34,
                    120.3757, 154.53, 182.11,
                ],
            ),
            (
                "2026",
                40.7,
                -74.0,
                18.743_671_574_307_402,
                [
                    274.9215, 314.95, 356.46, 29.2082, 53.88, 74.53, 94.9215, 134.95, 176.46,
                    209.2082, 233.88, 254.53,
                ],
            ),
            (
                "2000",
                -35.0,
                149.0,
                16.652_132_870_994_61,
                [
                    110.8032, 151.6, 190.62, 221.2106, 245.44, 267.26, 290.8032, 331.6, 10.62,
                    41.2106, 65.44, 87.26,
                ],
            ),
        ];
        for (date, lat, lon, gast, expected) in fixtures {
            let houses = tropical_houses(
                known(date)?,
                GeoPosition::new(lat, lon).map_err(|error| format!("{error:?}"))?,
                gast,
            )
            .map_err(|error| format!("{error:?}"))?
            .ok_or("expected house geometry")?;
            check_eq!(houses.system, HouseSystem::Placidus, "{date}");
            check!(!houses.polar_fallback, "{date}");
            check!(
                angular_error(houses.ascendant, expected[0]) < 0.05,
                "{date} ASC"
            );
            check!(
                angular_error(houses.midheaven, expected[9]) < 0.05,
                "{date} MC"
            );
            for ((index, cusp), reference) in (1_u8..=12).zip(houses.cusps).zip(expected) {
                check!(
                    angular_error(cusp, reference) < 0.05,
                    "{date} cusp {index}: {cusp} vs {reference}"
                );
            }
        }
        Ok(())
    }

    #[test]
    #[expect(
        clippy::suboptimal_flops,
        reason = "Match the reference non-fused cusp formula"
    )]
    fn polar_boundaries_and_opposite_cusps() -> Result<(), Box<dyn std::error::Error>> {
        let date = known("2026")?;
        for latitude in [-90.0, -89.9999, -78.0, -66.56, 66.56, 78.0, 89.9999, 90.0] {
            let result = tropical_houses(
                date,
                GeoPosition::new(latitude, 15.0).map_err(|error| format!("{error:?}"))?,
                18.743_671_574_3,
            );
            if latitude.abs() > 89.999 {
                check_eq!(result, Err(GeometryError::GeographicPole));
                continue;
            }
            let houses = result
                .map_err(|error| format!("{error:?}"))?
                .ok_or("expected polar geometry")?;
            check_eq!(houses.system, HouseSystem::Equal);
            check!(houses.polar_fallback);
            check!(angular_error(houses.cusps[0], houses.ascendant) < 1e-10);
            for (i, cusp) in (0_u8..12).zip(houses.cusps) {
                check!(angular_error(cusp, norm(houses.ascendant + 30.0 * f64::from(i))) < 1e-10);
            }
        }
        Ok(())
    }

    #[test]
    fn missing_birth_hour_does_not_create_angles_or_houses(
    ) -> Result<(), Box<dyn std::error::Error>> {
        let at = UtcInstant::new(1_767_268_800_000).map_err(|error| format!("{error:?}"))?;
        let location = GeoPosition::new(48.85, 2.35).map_err(|error| format!("{error:?}"))?;
        check_eq!(
            tropical_houses(BirthTime::EstimatedLocalNoon(at), location, 12.0),
            Ok(None)
        );
        check_eq!(
            tropical_houses(BirthTime::Known(at), location, f64::NAN),
            Err(GeometryError::InvalidSiderealTime)
        );
        Ok(())
    }

    #[test]
    #[expect(
        clippy::float_cmp,
        reason = "This test requires exact numerical equality"
    )]
    fn scalar_abi_rejects_bad_inputs_and_reports_known_geometry() {
        let millis = 1_767_268_800_000.0;
        assert!(astra_tropical_house_value(f64::NAN, 0.0, 0.0, 12.0, 0).is_nan());
        assert!(astra_tropical_house_value(millis + 0.5, 0.0, 0.0, 12.0, 0).is_nan());
        // 1 January 1900, 00:00 at UTC+14, is still 1899 in UTC.
        assert!(astra_tropical_house_value(-2_209_039_200_000.0, 1.9, 157.4, 12.0, 0).is_finite());
        assert!(astra_tropical_house_value(millis, 91.0, 0.0, 12.0, 0).is_nan());
        assert!(astra_tropical_house_value(millis, 0.0, 181.0, 12.0, 0).is_nan());
        assert!(astra_tropical_house_value(millis, 0.0, 0.0, f64::INFINITY, 0).is_nan());
        assert!(astra_tropical_house_value(millis, 0.0, 0.0, 12.0, 15).is_nan());
        assert_eq!(
            astra_tropical_house_value(millis, 78.0, 15.0, 12.0, 14),
            1.0
        );
    }
}
