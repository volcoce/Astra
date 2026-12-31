//! Lunar quarters, illuminated fraction, rise, set and culmination.
//!
//! Port of the Astronomy Engine 2.1.19 searches used by the interface
//! (MIT License, Don Cross; full notice in `ephemeris_probe.rs`).
//! It keeps the reference search steps, tolerances and refraction model, so a
//! difference between the two engines is a porting defect. Searches may sample
//! instants a few days beyond `EphemerisInstant`, where the series still apply.

use crate::analytical_ephemeris::{
    add, apparent_vector, finite, moon_phase_at, sidereal_hours, square, sub, EphemerisError,
    EphemerisInstant, Vector,
};
use crate::contract::{Body, GeoPosition};
use crate::ephemeris_probe::{
    earth_j2000_tt, lunar_position, mean_obliquity, nutation, precess, terrestrial_days,
    EARTH_RADIUS_KM, KM_PER_AU,
};
use crate::{signed_angle, J2000_UNIX_MS, MS_PER_DAY};

/// 0.1 second in days: the reference convergence threshold.
const TOLERANCE_DAYS: f64 = 0.1 / 86_400.0;
const SYNODIC_MONTH_DAYS: f64 = 29.530_588;
const SOLAR_DAYS_PER_SIDEREAL_DAY: f64 = 0.997_269_571_759_259_2;
const EARTH_FLATTENING: f64 = 0.996_647_180_302_104;
/// Degrees of refraction at the horizon, at sea level.
const HORIZON_REFRACTION: f64 = 34.0 / 60.0;
/// Sampling step for rise and set, below half of a 22-hour period.
const HORIZON_STEP_DAYS: f64 = 0.42;
/// Longest rise or set search. A polar night can last about half a year.
const MAX_WINDOW_DAYS: f64 = 366.0;

/// Observer on the ground at a height in metres above sea level.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Observer {
    position: GeoPosition,
    height: f64,
}

impl Observer {
    /// Constructs an observer from −500 to 11 000 metres.
    ///
    /// # Errors
    /// Returns `InvalidHeight` outside this range.
    pub fn new(position: GeoPosition, height: f64) -> Result<Self, EphemerisError> {
        if (-500.0..=11_000.0).contains(&height) {
            Ok(Self { position, height })
        } else {
            Err(EphemerisError::InvalidHeight)
        }
    }

    /// Geocentric position and zenith in the true equatorial frame of date.
    #[expect(
        clippy::suboptimal_flops,
        reason = "Preserve the reference non-fused floating-point arithmetic order"
    )]
    fn frame(self, ut: f64) -> LocalFrame {
        let (sin_lat, cos_lat) = self.position.latitude().to_radians().sin_cos();
        let (sin_time, cos_time) = (15.0 * sidereal_hours(ut) + self.position.longitude())
            .to_radians()
            .sin_cos();
        let curvature = 1.0 / cos_lat.hypot(EARTH_FLATTENING * sin_lat);
        let height = self.height / 1000.0;
        let equatorial = EARTH_RADIUS_KM * curvature + height;
        let polar = EARTH_RADIUS_KM * EARTH_FLATTENING * EARTH_FLATTENING * curvature + height;
        LocalFrame {
            origin: [
                equatorial * cos_lat * cos_time / KM_PER_AU,
                equatorial * cos_lat * sin_time / KM_PER_AU,
                polar * sin_lat / KM_PER_AU,
            ],
            zenith: [cos_lat * cos_time, cos_lat * sin_time, sin_lat],
            north: [-sin_lat * cos_time, -sin_lat * sin_time, cos_lat],
            west: [sin_time, -cos_time, 0.0],
        }
    }

    /// Altitude of the true horizon for an object's upper edge, in degrees.
    fn horizon(self) -> f64 {
        // Reference atmosphere below 11 km: density relative to sea level.
        let ratio = 288.15 / 0.0065_f64.mul_add(-self.height, 288.15);
        -HORIZON_REFRACTION * ratio.powf(-5.255_77) * ratio
    }
}

struct LocalFrame {
    origin: Vector,
    zenith: Vector,
    north: Vector,
    west: Vector,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Crossing {
    Rise,
    Set,
}

/// Next lunar quarter: 0 new, 1 first quarter, 2 full, 3 last quarter.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct MoonQuarter {
    pub quarter: u8,
    pub unix_ms: f64,
}

/// First lunar quarter after an instant.
///
/// # Errors
/// Returns `SearchNotConverged` when the search fails.
pub fn next_moon_quarter(at: EphemerisInstant) -> Result<MoonQuarter, EphemerisError> {
    let start = at.days();
    let phase = finite(moon_phase_at(start))?;
    let quarter: u8 = if phase < 90.0 {
        1
    } else if phase < 180.0 {
        2
    } else if phase < 270.0 {
        3
    } else {
        0
    };
    let target = f64::from(quarter) * 90.0;
    let offset = |ut: f64| Ok(signed_angle(moon_phase_at(ut) - target));
    // The mean motion predicts the event to about a day; search 1.5 days around.
    let ahead = (target - phase).rem_euclid(360.0) * SYNODIC_MONTH_DAYS / 360.0;
    search(
        &offset,
        Sample::at(start + ahead - 1.5, &offset)?,
        Sample::at(start + (ahead + 1.5).min(10.0), &offset)?,
    )?
    .map(|ut| MoonQuarter {
        quarter,
        unix_ms: unix_ms(ut),
    })
    .ok_or(EphemerisError::SearchNotConverged)
}

/// Illuminated fraction of the lunar disc, from 0 to 1.
///
/// # Errors
/// Returns `Unavailable` when the fraction is not finite.
pub fn moon_illuminated_fraction(at: EphemerisInstant) -> Result<f64, EphemerisError> {
    let tt = terrestrial_days(at.days());
    let t = tt / 36525.0;
    // Precession preserves the angle between both vectors, so the comparison
    // uses the mean equatorial frame of date.
    let moon = moon_vector(t);
    let from_sun = add(precess(earth_j2000_tt(tt), t), moon);
    let cosine = dot(moon, from_sun) / (square(moon) * square(from_sun)).sqrt();
    finite(f64::midpoint(1.0, cosine.clamp(-1.0, 1.0)))
}

/// First rise or set of the upper edge within `limit_days`, as Unix
/// milliseconds; `None` when it does not happen in that window.
///
/// # Errors
/// Returns the reason when a position or the search fails.
pub fn next_crossing(
    body: Body,
    observer: Observer,
    crossing: Crossing,
    at: EphemerisInstant,
    limit_days: f64,
) -> Result<Option<f64>, EphemerisError> {
    if !(0.0..=MAX_WINDOW_DAYS).contains(&limit_days) {
        return Err(EphemerisError::InvalidWindow);
    }
    let radius = match body {
        Body::Sun => 695_700.0,
        Body::Moon => 1738.1,
        _ => 0.0,
    } / KM_PER_AU;
    let horizon = observer.horizon();
    let altitude = |ut: f64| {
        let frame = observer.frame(ut);
        let vector = sub(apparent_of_date(body, ut)?, frame.origin);
        let level = dot(vector, frame.north).hypot(dot(vector, frame.west));
        let center = dot(vector, frame.zenith).atan2(level);
        let edge = (radius / square(vector).sqrt()).asin();
        let height = (center + edge).to_degrees() - horizon;
        finite(match crossing {
            Crossing::Rise => height,
            Crossing::Set => -height,
        })
    };
    let slope = max_altitude_slope(body, observer.position.latitude());
    let start = at.days();
    let end = start + limit_days;
    let mut left = Sample::at(start, &altitude)?;
    loop {
        let right = Sample::at(left.ut + HORIZON_STEP_DAYS, &altitude)?;
        if let Some((from, to)) = find_ascent(&altitude, slope, left, right, 18)? {
            let ut = search(&altitude, from, to)?.ok_or(EphemerisError::SearchNotConverged)?;
            return Ok((ut <= end).then(|| unix_ms(ut)));
        }
        if right.ut > end {
            return Ok(None);
        }
        left = right;
    }
}

/// Next upper culmination, as Unix milliseconds.
///
/// # Errors
/// Returns the reason when a position or the search fails.
pub fn next_culmination(
    body: Body,
    observer: Observer,
    at: EphemerisInstant,
) -> Result<f64, EphemerisError> {
    let mut ut = at.days();
    for iteration in 0..20 {
        let vector = sub(apparent_of_date(body, ut)?, observer.frame(ut).origin);
        let [x, y, _] = vector;
        let ascension = y.atan2(x).to_degrees() / 15.0;
        let missing =
            finite(ascension - observer.position.longitude() / 15.0 - sidereal_hours(ut))?;
        // Search forward first, then take the smallest correction.
        let hours = if iteration == 0 {
            missing.rem_euclid(24.0)
        } else {
            (missing + 12.0).rem_euclid(24.0) - 12.0
        };
        if hours.abs() * 3600.0 < 0.1 {
            return Ok(unix_ms(ut));
        }
        ut += hours / 24.0 * SOLAR_DAYS_PER_SIDEREAL_DAY;
    }
    Err(EphemerisError::SearchNotConverged)
}

/// JavaScript dates drop the fraction of a millisecond.
#[expect(
    clippy::suboptimal_flops,
    reason = "Preserve the reference non-fused floating-point arithmetic order"
)]
fn unix_ms(ut: f64) -> f64 {
    (J2000_UNIX_MS + ut * MS_PER_DAY).trunc()
}

fn dot([ax, ay, az]: Vector, [bx, by, bz]: Vector) -> f64 {
    [ax * bx, ay * by, az * bz].iter().sum()
}

/// Rotation about the first axis, from ecliptic to equatorial coordinates.
#[expect(
    clippy::suboptimal_flops,
    reason = "Preserve the reference non-fused floating-point arithmetic order"
)]
fn tilt([x, y, z]: Vector, obliquity: f64) -> Vector {
    let (sin, cos) = obliquity.sin_cos();
    [x, y * cos - z * sin, y * sin + z * cos]
}

/// Geocentric Moon in the mean equatorial frame of date.
fn moon_vector(t: f64) -> Vector {
    let moon = lunar_position(t);
    let (sin_lon, cos_lon) = moon.longitude.sin_cos();
    let (sin_lat, cos_lat) = moon.latitude.sin_cos();
    tilt(
        [
            moon.distance * cos_lat * cos_lon,
            moon.distance * cos_lat * sin_lon,
            moon.distance * sin_lat,
        ],
        mean_obliquity(t),
    )
}

/// Geocentric apparent vector in the true equatorial frame of date.
#[expect(
    clippy::suboptimal_flops,
    reason = "Preserve the reference non-fused floating-point arithmetic order"
)]
fn apparent_of_date(body: Body, ut: f64) -> Result<Vector, EphemerisError> {
    let t = terrestrial_days(ut) / 36525.0;
    let mean = if body == Body::Moon {
        moon_vector(t)
    } else {
        precess(apparent_vector(ut, body)?, t)
    };
    let obliquity = mean_obliquity(t);
    let shift = nutation(t);
    // Nutation: mean equator to ecliptic, along it, then to the true equator.
    let [x, y, z] = tilt(mean, -obliquity);
    let (sin, cos) = shift.longitude.sin_cos();
    Ok(tilt(
        [x * cos - y * sin, x * sin + y * cos, z],
        obliquity + shift.obliquity,
    ))
}

/// Upper bound of the altitude change rate in degrees per day.
fn max_altitude_slope(body: Body, latitude: f64) -> f64 {
    // Bounds of topocentric right ascension and declination rates.
    let (ascension, declination) = match body {
        Body::Moon => (4.5, 8.2),
        Body::Sun => (0.8, 0.5),
        Body::Mercury => (-1.6, 1.0),
        Body::Venus => (-0.8, 0.6),
        Body::Mars => (-0.5, 0.4),
        Body::Jupiter | Body::Saturn | Body::Uranus | Body::Neptune | Body::Pluto => (-0.2, 0.2),
    };
    let (sin, cos) = latitude.to_radians().sin_cos();
    let rotation: f64 = 360.0 / SOLAR_DAYS_PER_SIDEREAL_DAY - ascension;
    (rotation * cos).abs() + (declination * sin).abs()
}

/// One evaluation of a searched function.
#[derive(Clone, Copy)]
struct Sample {
    ut: f64,
    value: f64,
}

type Evaluation = Result<f64, EphemerisError>;

impl Sample {
    fn at(ut: f64, f: &impl Fn(f64) -> Evaluation) -> Result<Self, EphemerisError> {
        Ok(Self { ut, value: f(ut)? })
    }
}

/// Bracket a rise from negative to non-negative, splitting the interval while
/// the maximum slope still allows a hidden pair of crossings.
fn find_ascent(
    f: &impl Fn(f64) -> Evaluation,
    slope: f64,
    left: Sample,
    right: Sample,
    depth: u8,
) -> Result<Option<(Sample, Sample)>, EphemerisError> {
    if left.value < 0.0 && right.value >= 0.0 {
        return Ok(Some((left, right)));
    }
    if left.value >= 0.0 && right.value < 0.0 {
        return Ok(None);
    }
    let depth = depth
        .checked_sub(1)
        .ok_or(EphemerisError::SearchNotConverged)?;
    let span = right.ut - left.ut;
    // Crossings less than a second apart are not meaningful.
    if span * 86_400.0 < 1.0 || left.value.abs().min(right.value.abs()) > slope * (span / 2.0) {
        return Ok(None);
    }
    let middle = Sample::at(f64::midpoint(left.ut, right.ut), f)?;
    match find_ascent(f, slope, left, middle, depth)? {
        None => find_ascent(f, slope, middle, right, depth),
        found => Ok(found),
    }
}

/// Ascending root by bisection and quadratic interpolation, to 0.1 second.
/// `None` when the bracket holds no ascending root.
#[expect(
    clippy::suboptimal_flops,
    reason = "Preserve the reference non-fused floating-point arithmetic order"
)]
fn search(
    f: &impl Fn(f64) -> Evaluation,
    mut left: Sample,
    mut right: Sample,
) -> Result<Option<f64>, EphemerisError> {
    let mut known: Option<Sample> = None;
    for _ in 0..20 {
        let middle = left.ut + 0.5 * (right.ut - left.ut);
        let half = middle - left.ut;
        if half.abs() < TOLERANCE_DAYS {
            return Ok(Some(middle));
        }
        let middle = match known.take() {
            // The previous interpolated root is the centre of this interval.
            Some(sample) => Sample {
                ut: middle,
                value: sample.value,
            },
            None => Sample::at(middle, f)?,
        };
        if let Some((ut, rate)) = interpolate(left, middle, right) {
            let root = Sample::at(ut, f)?;
            let error = (root.value / rate).abs();
            if error < TOLERANCE_DAYS {
                return Ok(Some(root.ut));
            }
            let margin = 1.2 * error;
            let inside = |ut: f64| left.ut < ut && ut < right.ut;
            if margin < half / 10.0 && inside(root.ut - margin) && inside(root.ut + margin) {
                let before = Sample::at(root.ut - margin, f)?;
                let after = Sample::at(root.ut + margin, f)?;
                if before.value < 0.0 && after.value >= 0.0 {
                    left = before;
                    right = after;
                    known = Some(root);
                    continue;
                }
            }
        }
        if left.value < 0.0 && middle.value >= 0.0 {
            right = middle;
        } else if middle.value < 0.0 && right.value >= 0.0 {
            left = middle;
        } else {
            return Ok(None);
        }
    }
    Err(EphemerisError::SearchNotConverged)
}

/// Single root of the parabola through three equally spaced samples, with the
/// nonzero slope there.
#[expect(
    clippy::suboptimal_flops,
    reason = "Preserve the reference non-fused floating-point arithmetic order"
)]
fn interpolate(left: Sample, middle: Sample, right: Sample) -> Option<(f64, f64)> {
    let curve = f64::midpoint(right.value, left.value) - middle.value;
    let slope = (right.value - left.value) / 2.0;
    let inside = |x: &f64| (-1.0..=1.0).contains(x);
    let x = if curve == 0.0 {
        Some(-middle.value / slope).filter(inside)?
    } else {
        let discriminant = slope * slope - 4.0 * curve * middle.value;
        if discriminant <= 0.0 {
            return None;
        }
        let root = discriminant.sqrt();
        let first = Some((-slope + root) / (2.0 * curve)).filter(inside);
        let second = Some((-slope - root) / (2.0 * curve)).filter(inside);
        first.xor(second)?
    };
    let step = right.ut - middle.ut;
    let rate = (2.0 * curve * x + slope) / step;
    (rate != 0.0).then_some((middle.ut + x * step, rate))
}

// Experimental scalar WASM ABI, additive to version 1. Unsupported input and
// computation errors return NaN. Bodies follow the `Body::ALL` order.

/// Field 0 is the quarter (0 new, 1 first, 2 full, 3 last), 1 its Unix time.
#[expect(
    unsafe_code,
    reason = "Stable scalar WASM ABI requires an unmangled export"
)]
#[no_mangle]
pub extern "C" fn astra_next_moon_quarter(unix_ms: f64, field: u32) -> f64 {
    let Ok(found) = EphemerisInstant::from_unix_ms(unix_ms).and_then(next_moon_quarter) else {
        return f64::NAN;
    };
    match field {
        0 => f64::from(found.quarter),
        1 => found.unix_ms,
        _ => f64::NAN,
    }
}

#[expect(
    unsafe_code,
    reason = "Stable scalar WASM ABI requires an unmangled export"
)]
#[no_mangle]
pub extern "C" fn astra_moon_illuminated_fraction(unix_ms: f64) -> f64 {
    EphemerisInstant::from_unix_ms(unix_ms)
        .and_then(moon_illuminated_fraction)
        .unwrap_or(f64::NAN)
}

/// Direction 0 is rise, 1 is set. Returns Unix milliseconds, or positive
/// infinity when the event does not happen within `limit_days`.
#[expect(
    unsafe_code,
    reason = "Stable scalar WASM ABI requires an unmangled export"
)]
#[no_mangle]
pub extern "C" fn astra_next_crossing(
    body: u32,
    latitude: f64,
    longitude: f64,
    height: f64,
    direction: u32,
    unix_ms: f64,
    limit_days: f64,
) -> f64 {
    let crossing = match direction {
        0 => Crossing::Rise,
        1 => Crossing::Set,
        _ => return f64::NAN,
    };
    scalar_event(body, [latitude, longitude, height], unix_ms)
        .and_then(|(body, observer, at)| {
            next_crossing(body, observer, crossing, at, limit_days).ok()
        })
        .map_or(f64::NAN, |found| found.unwrap_or(f64::INFINITY))
}

#[expect(
    unsafe_code,
    reason = "Stable scalar WASM ABI requires an unmangled export"
)]
#[no_mangle]
pub extern "C" fn astra_next_culmination(
    body: u32,
    latitude: f64,
    longitude: f64,
    height: f64,
    unix_ms: f64,
) -> f64 {
    scalar_event(body, [latitude, longitude, height], unix_ms)
        .and_then(|(body, observer, at)| next_culmination(body, observer, at).ok())
        .unwrap_or(f64::NAN)
}

fn scalar_event(
    body: u32,
    [latitude, longitude, height]: [f64; 3],
    unix_ms: f64,
) -> Option<(Body, Observer, EphemerisInstant)> {
    let body = usize::try_from(body)
        .ok()
        .and_then(|index| Body::ALL.get(index).copied())?;
    let position = GeoPosition::new(latitude, longitude).ok()?;
    Some((
        body,
        Observer::new(position, height).ok()?,
        EphemerisInstant::from_unix_ms(unix_ms).ok()?,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    const JUNE_SOLSTICE_2026: f64 = 1_781_956_800_000.0;

    #[test]
    fn midnight_sun_has_no_rise_or_set_but_culminates() -> Result<(), Box<dyn std::error::Error>> {
        let at = EphemerisInstant::from_unix_ms(JUNE_SOLSTICE_2026)
            .map_err(|error| format!("{error:?}"))?;
        let tromso = GeoPosition::new(69.65, 18.96).map_err(|error| error.to_string())?;
        let observer = Observer::new(tromso, 0.0).map_err(|error| format!("{error:?}"))?;
        for crossing in [Crossing::Rise, Crossing::Set] {
            check!(next_crossing(Body::Sun, observer, crossing, at, 10.0) == Ok(None));
            // The search window reaches the end of the midnight sun.
            check!(matches!(
                next_crossing(Body::Sun, observer, crossing, at, 60.0),
                Ok(Some(found)) if found - JUNE_SOLSTICE_2026 > 10.0 * MS_PER_DAY
            ));
        }
        check!(next_culmination(Body::Sun, observer, at)
            .is_ok_and(|found| found - JUNE_SOLSTICE_2026 < MS_PER_DAY));
        Ok(())
    }

    #[test]
    fn unsupported_heights_and_windows_are_rejected() -> Result<(), Box<dyn std::error::Error>> {
        let origin = GeoPosition::new(0.0, 0.0).map_err(|error| error.to_string())?;
        for height in [-500.1, 11_000.1, f64::NAN] {
            check!(Observer::new(origin, height) == Err(EphemerisError::InvalidHeight));
        }
        let observer = Observer::new(origin, 0.0).map_err(|error| format!("{error:?}"))?;
        let at = EphemerisInstant::from_unix_ms(0.0).map_err(|error| format!("{error:?}"))?;
        for window in [-1.0, 366.1, f64::INFINITY, f64::NAN] {
            check!(
                next_crossing(Body::Sun, observer, Crossing::Rise, at, window)
                    == Err(EphemerisError::InvalidWindow)
            );
        }
        Ok(())
    }
}
