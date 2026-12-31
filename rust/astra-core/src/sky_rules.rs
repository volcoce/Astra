//! Astrological rules applied to computed positions: retrograde motion, zodiac
//! signs, exact aspects and house membership.
//!
//! Port of the rules formerly written in `astro/` and in the interface. Searches
//! sample at the same steps and stop at the same precision, so a difference from
//! `tests/reference-rules.mjs` is a porting defect.

use crate::analytical_ephemeris::{longitude, EphemerisError, EphemerisInstant};
use crate::aspects::{closest_aspect, Aspect};
use crate::contract::{Body, Longitude};
use crate::{normalize_angle, signed_angle, Zodiac, MS_PER_DAY};
use std::cell::RefCell;

const HOUR_MS: f64 = 3_600_000.0;
/// The Moon needs more than two days per sign, the Sun more than 29.
const SIGN_STEP_MS: f64 = 6.0 * HOUR_MS;
/// Bisections of exact aspects stop at ten milliseconds.
const ASPECT_PRECISION_MS: f64 = 10.0;
/// An hourly search over a longer window would be needlessly slow.
const MAX_ASPECT_WINDOW_MS: f64 = 32.0 * MS_PER_DAY;
/// Steps searched on each side of an instant for the exact aspect.
const EXACTNESS_STEPS: u8 = 60;
/// Directed angles from the second body to the first, in display order.
const TARGETS: [f64; 8] = [0.0, 60.0, 90.0, 120.0, 180.0, 240.0, 270.0, 300.0];

/// The second end of an aspect: a moving body or a fixed natal position.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum AspectPoint {
    Body(Body),
    Fixed(Longitude),
}

/// An aspect becoming exact between two moving bodies.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ExactAspect {
    pub first: usize,
    pub second: usize,
    /// Directed angle, 0 to 300 degrees; 240 is a trine seen from the other side.
    pub angle: f64,
    pub unix_ms: f64,
}

/// JavaScript dates drop the fraction of a millisecond.
fn tropical(body: Body, unix_ms: f64) -> Result<f64, EphemerisError> {
    let at = EphemerisInstant::from_unix_ms(unix_ms.trunc())?;
    longitude(at, body, Zodiac::Tropical)
}

/// Whether the geocentric longitude decreases over the two hours around an instant.
///
/// # Errors
/// Returns the reason when a position cannot be computed.
pub fn is_retrograde(body: Body, at: EphemerisInstant) -> Result<bool, EphemerisError> {
    let after = tropical(body, at.unix_ms() + HOUR_MS)?;
    let before = tropical(body, at.unix_ms() - HOUR_MS)?;
    Ok(signed_angle(after - before) < 0.0)
}

/// Zodiac sign as a whole number, 0 for Aries to 11 for Pisces.
#[must_use]
pub fn sign_of(longitude: f64) -> f64 {
    (normalize_angle(longitude) / 30.0).floor()
}

/// First millisecond in another sign, from an instant to an inclusive limit.
/// `None` when the body stays in the same sign.
///
/// # Errors
/// Returns `InvalidWindow` when the limit precedes the start, or the reason
/// when a position cannot be computed.
#[expect(
    clippy::float_cmp,
    reason = "Signs are whole numbers from 0 to 11, exactly representable"
)]
pub fn next_sign_change(
    body: Body,
    zodiac: Zodiac,
    from: EphemerisInstant,
    until: EphemerisInstant,
) -> Result<Option<f64>, EphemerisError> {
    if until < from {
        return Err(EphemerisError::InvalidWindow);
    }
    let sign = |unix_ms: f64| -> Result<f64, EphemerisError> {
        let at = EphemerisInstant::from_unix_ms(unix_ms)?;
        longitude(at, body, zodiac).map(sign_of)
    };
    let current = sign(from.unix_ms())?;
    let mut left = from.unix_ms();
    loop {
        if left >= until.unix_ms() {
            return Ok(None);
        }
        let mut right = (left + SIGN_STEP_MS).min(until.unix_ms());
        if sign(right)? == current {
            left = right;
            continue;
        }
        loop {
            if right - left <= 1.0 {
                return Ok(Some(right));
            }
            let middle = f64::midpoint(left, right).floor();
            if sign(middle)? == current {
                left = middle;
            } else {
                right = middle;
            }
        }
    }
}

/// Halve a bracket until it is precise enough; the later end is the answer.
fn bisect(
    offset: &impl Fn(f64) -> Result<f64, EphemerisError>,
    mut left: f64,
    mut right: f64,
    negative: bool,
) -> Result<f64, EphemerisError> {
    loop {
        if right - left <= ASPECT_PRECISION_MS {
            return Ok(right.trunc());
        }
        let middle = f64::midpoint(left, right);
        if (offset(middle)? < 0.0) == negative {
            left = middle;
        } else {
            right = middle;
        }
    }
}

/// Every aspect that becomes exact between two bodies in a window, in order.
///
/// # Errors
/// Returns `InvalidWindow` for a reversed window or one above 32 days, or the
/// reason when a position cannot be computed.
pub fn exact_aspects(
    from: EphemerisInstant,
    until: EphemerisInstant,
) -> Result<Vec<ExactAspect>, EphemerisError> {
    if !(0.0..=MAX_ASPECT_WINDOW_MS).contains(&(until.unix_ms() - from.unix_ms())) {
        return Err(EphemerisError::InvalidWindow);
    }
    let mut times = Vec::new();
    let mut time = from.unix_ms();
    loop {
        if time >= until.unix_ms() {
            times.push(until.unix_ms());
            break;
        }
        times.push(time);
        time += HOUR_MS;
    }
    let mut tracks = Vec::new();
    for body in Body::ALL {
        let track: Result<Vec<f64>, _> = times.iter().map(|&at| tropical(body, at)).collect();
        tracks.push((body, track?));
    }
    let mut found = Vec::new();
    for (first, (a, track_a)) in tracks.iter().enumerate() {
        for (second, (b, track_b)) in tracks.iter().enumerate().skip(first).skip(1) {
            for angle in TARGETS {
                let offset =
                    |at: f64| Ok(signed_angle(tropical(*a, at)? - tropical(*b, at)? - angle));
                let gaps: Vec<f64> = track_a
                    .iter()
                    .zip(track_b)
                    .map(|(x, y)| signed_angle(x - y - angle))
                    .collect();
                for (gap, at) in gaps.windows(2).zip(times.windows(2)) {
                    let (&[before, after], &[left, right]) = (gap, at) else {
                        continue;
                    };
                    let negative = before < 0.0;
                    // A jump across 180 degrees is the opposite point, not an aspect.
                    if negative == (after < 0.0) || (before - after).abs() > 180.0 {
                        continue;
                    }
                    found.push(ExactAspect {
                        first,
                        second,
                        angle,
                        unix_ms: bisect(&offset, left, right, negative)?,
                    });
                }
            }
        }
    }
    found.sort_by(|a, b| a.unix_ms.total_cmp(&b.unix_ms));
    Ok(found)
}

/// Exact instant of an aspect nearest to an instant, on either side.
///
/// `ahead` tells whether the body is ahead of the point. The search covers 60
/// steps each way: 15 days for the Moon, 60 days for other bodies.
///
/// # Errors
/// Returns the reason when a position cannot be computed.
pub fn nearest_exact_aspect(
    body: Body,
    point: AspectPoint,
    aspect: Aspect,
    ahead: bool,
    at: EphemerisInstant,
) -> Result<Option<f64>, EphemerisError> {
    let angle = if ahead {
        aspect.angle()
    } else {
        -aspect.angle()
    };
    let offset = |unix_ms: f64| {
        let other = match point {
            AspectPoint::Body(other) => tropical(other, unix_ms)?,
            AspectPoint::Fixed(fixed) => fixed.degrees(),
        };
        Ok(signed_angle(tropical(body, unix_ms)? - other - angle))
    };
    let step = if body == Body::Moon {
        SIGN_STEP_MS
    } else {
        MS_PER_DAY
    };
    let here = (at.unix_ms(), offset(at.unix_ms())?);
    // The last sample on each side: later, then earlier.
    let mut edges = [(step, here), (-step, here)];
    for _ in 0..EXACTNESS_STEPS {
        for (direction, edge) in &mut edges {
            let near = *edge;
            let time = near.0 + *direction;
            let far = (time, offset(time)?);
            *edge = far;
            if (far.1 < 0.0) == (near.1 < 0.0) || (far.1 - near.1).abs() >= 180.0 {
                continue;
            }
            let (left, right) = if *direction > 0.0 {
                (near, far)
            } else {
                (far, near)
            };
            return bisect(&offset, left.0, right.0, left.1 < 0.0).map(Some);
        }
    }
    Ok(None)
}

/// Whether a longitude is in the house from its cusp to the next one. The start
/// belongs to the house; the end does not.
#[must_use]
pub fn in_house(longitude: f64, cusp: f64, next: f64) -> bool {
    let start = normalize_angle(cusp);
    let distance = normalize_angle(longitude - start);
    let width = normalize_angle(normalize_angle(next) - start);
    distance < width || (width == 0.0 && distance == 0.0)
}

// Experimental scalar WASM ABI, additive to version 1. Unsupported input and
// computation errors return NaN. Bodies follow the `Body::ALL` order.

thread_local! {
    /// Result of the last `astra_find_exact_aspects`, read back field by field.
    static FOUND: RefCell<Vec<ExactAspect>> = const { RefCell::new(Vec::new()) };
}

fn body_at(index: u32) -> Option<Body> {
    let index = usize::try_from(index).ok()?;
    Body::ALL.get(index).copied()
}

fn count(value: usize) -> f64 {
    u32::try_from(value).map_or(f64::NAN, f64::from)
}

/// 1 when the body is retrograde, 0 when it is direct.
#[expect(
    unsafe_code,
    reason = "Stable scalar WASM ABI requires an unmangled export"
)]
#[no_mangle]
pub extern "C" fn astra_is_retrograde(body: u32, unix_ms: f64) -> f64 {
    let (Some(body), Ok(at)) = (body_at(body), EphemerisInstant::from_unix_ms(unix_ms)) else {
        return f64::NAN;
    };
    is_retrograde(body, at).map_or(f64::NAN, |value| f64::from(u8::from(value)))
}

/// Zodiac sign, 0 to 11.
#[expect(
    unsafe_code,
    reason = "Stable scalar WASM ABI requires an unmangled export"
)]
#[no_mangle]
pub extern "C" fn astra_sign_of(longitude: f64) -> f64 {
    sign_of(longitude)
}

/// First millisecond in another sign, or positive infinity when there is none
/// up to `until_ms`. `zodiac` is 0 for tropical, 1 for approximate sidereal.
#[expect(
    unsafe_code,
    reason = "Stable scalar WASM ABI requires an unmangled export"
)]
#[no_mangle]
pub extern "C" fn astra_next_sign_change(
    body: u32,
    zodiac: u32,
    from_ms: f64,
    until_ms: f64,
) -> f64 {
    let zodiac = match zodiac {
        0 => Zodiac::Tropical,
        1 => Zodiac::Sidereal,
        _ => return f64::NAN,
    };
    let (Some(body), Ok(from), Ok(until)) = (
        body_at(body),
        EphemerisInstant::from_unix_ms(from_ms),
        EphemerisInstant::from_unix_ms(until_ms),
    ) else {
        return f64::NAN;
    };
    next_sign_change(body, zodiac, from, until)
        .map_or(f64::NAN, |change| change.unwrap_or(f64::INFINITY))
}

/// Search a window and keep the result; returns how many aspects were found.
#[expect(
    unsafe_code,
    reason = "Stable scalar WASM ABI requires an unmangled export"
)]
#[no_mangle]
pub extern "C" fn astra_find_exact_aspects(from_ms: f64, until_ms: f64) -> f64 {
    let found = EphemerisInstant::from_unix_ms(from_ms)
        .and_then(|from| exact_aspects(from, EphemerisInstant::from_unix_ms(until_ms)?));
    let total = found
        .as_ref()
        .map_or(f64::NAN, |aspects| count(aspects.len()));
    FOUND.replace(found.unwrap_or_default());
    total
}

/// Aspect from the last search. Field 0 is the first body, 1 the second, 2 the
/// directed angle, 3 the Unix time.
#[expect(
    unsafe_code,
    reason = "Stable scalar WASM ABI requires an unmangled export"
)]
#[no_mangle]
pub extern "C" fn astra_exact_aspect_value(index: u32, field: u32) -> f64 {
    let found = FOUND.with_borrow(|aspects| {
        usize::try_from(index)
            .ok()
            .and_then(|index| aspects.get(index).copied())
    });
    match (found, field) {
        (Some(aspect), 0) => count(aspect.first),
        (Some(aspect), 1) => count(aspect.second),
        (Some(aspect), 2) => aspect.angle,
        (Some(aspect), 3) => aspect.unix_ms,
        _ => f64::NAN,
    }
}

/// Aspect nearest to the angle between two longitudes. Field 0 is the aspect
/// (0 conjunction to 4 opposition), 1 its orb in degrees, 2 whether the first
/// longitude is ahead (1) or behind (0).
#[expect(
    unsafe_code,
    reason = "Stable scalar WASM ABI requires an unmangled export"
)]
#[no_mangle]
pub extern "C" fn astra_closest_aspect(first: f64, second: f64, field: u32) -> f64 {
    let difference = signed_angle(first - second);
    if !difference.is_finite() {
        return f64::NAN;
    }
    let (aspect, orb) = closest_aspect(difference.abs());
    match field {
        0 => f64::from(aspect.code()),
        1 => orb,
        2 => f64::from(u8::from(difference >= 0.0)),
        _ => f64::NAN,
    }
}

/// Exact instant nearest to `unix_ms`, or positive infinity outside the search.
/// `other` is a body index, or 10 for the fixed longitude `point`.
#[expect(
    unsafe_code,
    reason = "Stable scalar WASM ABI requires an unmangled export"
)]
#[no_mangle]
pub extern "C" fn astra_nearest_exact_aspect(
    body: u32,
    other: u32,
    point: f64,
    aspect: u32,
    ahead: u32,
    unix_ms: f64,
) -> f64 {
    let point = match other {
        10 => Longitude::new(point).ok().map(AspectPoint::Fixed),
        _ => body_at(other).map(AspectPoint::Body),
    };
    let aspect = usize::try_from(aspect)
        .ok()
        .and_then(|index| Aspect::ALL.get(index).copied());
    let (Some(body), Some(point), Some(aspect), Ok(at), 0 | 1) = (
        body_at(body),
        point,
        aspect,
        EphemerisInstant::from_unix_ms(unix_ms),
        ahead,
    ) else {
        return f64::NAN;
    };
    nearest_exact_aspect(body, point, aspect, ahead == 1, at)
        .map_or(f64::NAN, |exact| exact.unwrap_or(f64::INFINITY))
}

/// 1 when the longitude is in the house between two cusps, otherwise 0.
#[expect(
    unsafe_code,
    reason = "Stable scalar WASM ABI requires an unmangled export"
)]
#[no_mangle]
pub extern "C" fn astra_in_house(longitude: f64, cusp: f64, next: f64) -> f64 {
    if !(longitude.is_finite() && cusp.is_finite() && next.is_finite()) {
        return f64::NAN;
    }
    f64::from(u8::from(in_house(longitude, cusp, next)))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 2026-01-01T00:00:00Z.
    const START: f64 = 1_767_225_600_000.0;

    fn at(unix_ms: f64) -> Result<EphemerisInstant, String> {
        EphemerisInstant::from_unix_ms(unix_ms).map_err(|error| format!("{error:?}"))
    }

    #[test]
    fn signs_and_houses_include_their_start_only() {
        assert!(sign_of(-0.001).total_cmp(&11.0).is_eq());
        assert!(sign_of(29.999).total_cmp(&0.0).is_eq());
        assert!(sign_of(30.0).total_cmp(&1.0).is_eq());
        assert!(in_house(350.0, 350.0, 20.0));
        assert!(in_house(19.999, 350.0, 20.0));
        assert!(!in_house(20.0, 350.0, 20.0));
        assert!(in_house(40.0, 40.0, 40.0));
        assert!(!in_house(41.0, 40.0, 40.0));
    }

    #[test]
    fn sun_changes_sign_once_a_month_and_is_never_retrograde(
    ) -> Result<(), Box<dyn std::error::Error>> {
        let mut from = START;
        for _ in 0_u8..12 {
            check!(!is_retrograde(Body::Sun, at(from)?).map_err(|error| format!("{error:?}"))?);
            let until = at(33.0_f64.mul_add(MS_PER_DAY, from))?;
            let change = next_sign_change(Body::Sun, Zodiac::Tropical, at(from)?, until)
                .map_err(|error| format!("{error:?}"))?
                .ok_or("no sign change within 33 days")?;
            check!(astra_sign_of(astra_body_longitude_at(change)?)
                .total_cmp(&astra_sign_of(astra_body_longitude_at(change - 1.0)?))
                .is_ne());
            from = change;
        }
        Ok(())
    }

    fn astra_body_longitude_at(unix_ms: f64) -> Result<f64, String> {
        longitude(at(unix_ms)?, Body::Sun, Zodiac::Tropical).map_err(|error| format!("{error:?}"))
    }

    #[test]
    fn exact_aspects_are_sorted_and_close_to_their_angle() -> Result<(), Box<dyn std::error::Error>>
    {
        let found = exact_aspects(at(START)?, at(START + MS_PER_DAY)?)
            .map_err(|error| format!("{error:?}"))?;
        check!(!found.is_empty());
        check!(found.is_sorted_by(|a, b| a.unix_ms <= b.unix_ms));
        for aspect in found {
            let (Some(first), Some(second)) =
                (Body::ALL.get(aspect.first), Body::ALL.get(aspect.second))
            else {
                return Err("unknown body".into());
            };
            let gap = tropical(*first, aspect.unix_ms).map_err(|error| format!("{error:?}"))?
                - tropical(*second, aspect.unix_ms).map_err(|error| format!("{error:?}"))?;
            check!(signed_angle(gap - aspect.angle).abs() < 1e-6);
        }
        Ok(())
    }

    #[test]
    fn scalar_exports_reject_unsupported_input() {
        assert!(astra_is_retrograde(10, 0.0).is_nan());
        assert!(astra_is_retrograde(0, EphemerisInstant::MAX_MS).is_nan());
        assert!(astra_sign_of(f64::NAN).is_nan());
        assert!(astra_next_sign_change(1, 2, 0.0, 1.0).is_nan());
        assert!(astra_next_sign_change(1, 0, 1.0, 0.0).is_nan());
        assert!(astra_next_sign_change(1, 0, 0.0, 0.0).is_infinite());
        assert!(astra_find_exact_aspects(0.0, 33.0 * MS_PER_DAY).is_nan());
        assert!(astra_exact_aspect_value(0, 0).is_nan());
        assert!(astra_closest_aspect(f64::INFINITY, 0.0, 0).is_nan());
        assert!(astra_closest_aspect(0.0, 0.0, 3).is_nan());
        assert!(astra_nearest_exact_aspect(1, 11, 0.0, 0, 1, 0.0).is_nan());
        assert!(astra_nearest_exact_aspect(1, 10, f64::NAN, 0, 1, 0.0).is_nan());
        assert!(astra_nearest_exact_aspect(1, 0, 0.0, 5, 1, 0.0).is_nan());
        assert!(astra_nearest_exact_aspect(1, 0, 0.0, 0, 2, 0.0).is_nan());
        assert!(astra_in_house(f64::NAN, 0.0, 30.0).is_nan());
    }
}
