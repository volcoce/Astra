//! Geocentric longitudes of the ten application bodies and sidereal time.
//!
//! Port of the Astronomy Engine 2.1.19 paths used by `astro/runtime.mjs`
//! (MIT License, Don Cross; full notice in `ephemeris_probe.rs`).
//! It reproduces the active JavaScript model, including its approximations,
//! so a difference between the two engines is a porting defect. It is not an
//! independent accuracy reference and is not connected to the application.

use crate::analytical_tables::{
    PlutoState, Vsop, JUPITER, MARS, MERCURY, NEPTUNE, PLUTO_STATES, SATURN, URANUS, VENUS,
};
use crate::contract::Body;
use crate::ephemeris_probe::{
    earth_j2000_tt, ecliptic_of_date, lunar_longitude, mean_obliquity, nutation_longitude,
    terrestrial_days, vsop, vsop_to_equatorial, ARCSEC, LIGHT_AU_PER_DAY,
};
use crate::{normalize_angle, zodiac_longitude, Zodiac, J2000_UNIX_MS, MS_PER_DAY};
use std::f64::consts::TAU;
use std::sync::OnceLock;

pub(crate) type Vector = [f64; 3];

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum EphemerisError {
    /// Fractional, nonfinite or outside the supported search domain.
    InstantOutOfRange,
    /// The light-time iteration did not converge.
    LightTimeNotConverged,
    /// The requested model has no value for this instant.
    Unavailable,
    /// An event search did not converge.
    SearchNotConverged,
    /// Observer height outside the supported range.
    InvalidHeight,
    /// Search window that is negative, nonfinite or too long.
    InvalidWindow,
}

/// UTC instant including the application's documented search margins.
///
/// This is wider than `UtcInstant`: a civil date accepted by the application
/// can need samples beyond the 1900–2100 bounds. See
/// `docs/rust-astronomical-envelope.md`, section 4.
#[derive(Clone, Copy, Debug, PartialEq, PartialOrd)]
pub struct EphemerisInstant(f64);

impl EphemerisInstant {
    /// 1897-12-30T23:00:00.000Z.
    pub const MIN_MS: f64 = -2_272_150_800_000.0;
    /// 2103-01-02T00:59:59.999Z.
    pub const MAX_MS: f64 = 4_197_142_799_999.0;

    /// Constructs an instant from integral Unix milliseconds.
    ///
    /// # Errors
    /// Returns `InstantOutOfRange` for a fractional, nonfinite or unsupported value.
    pub fn from_unix_ms(value: f64) -> Result<Self, EphemerisError> {
        if !(Self::MIN_MS..=Self::MAX_MS).contains(&value) || value.fract() != 0.0 {
            return Err(EphemerisError::InstantOutOfRange);
        }
        Ok(Self(value))
    }

    #[must_use]
    pub const fn unix_ms(self) -> f64 {
        self.0
    }

    /// Civil days from J2000 noon, treated as UT like the JavaScript engine.
    pub(crate) fn days(self) -> f64 {
        (self.0 - J2000_UNIX_MS) / MS_PER_DAY
    }
}

/// Apparent geocentric longitude in degrees, in `[0, 360)`.
///
/// # Errors
/// Returns the reason when the position cannot be computed; there is no fallback.
pub fn longitude(at: EphemerisInstant, body: Body, zodiac: Zodiac) -> Result<f64, EphemerisError> {
    let ut = at.days();
    let t = terrestrial_days(ut) / 36525.0;
    let nutation = nutation_longitude(t);
    let tropical = if body == Body::Moon {
        lunar_longitude(t, nutation)
    } else {
        ecliptic_of_date(apparent_vector(ut, body)?, t, nutation)
    };
    finite(zodiac_longitude(
        normalize_angle(tropical),
        at.unix_ms(),
        zodiac,
    ))
}

/// Moon minus Sun longitude in degrees, matching the JavaScript `MoonPhase`.
///
/// # Errors
/// Returns the reason when the angle cannot be computed.
pub fn moon_phase(at: EphemerisInstant) -> Result<f64, EphemerisError> {
    finite(moon_phase_at(at.days()))
}

pub(crate) fn moon_phase_at(ut: f64) -> f64 {
    let tt = terrestrial_days(ut);
    let t = tt / 36525.0;
    let nutation = nutation_longitude(t);
    // The original convention uses the geometric Sun here, without light time.
    let sun = ecliptic_of_date(earth_j2000_tt(tt).map(|v| -v), t, nutation);
    normalize_angle(lunar_longitude(t, nutation) - sun)
}

/// Greenwich apparent sidereal time in hours, in `[0, 24)`.
///
/// # Errors
/// Returns the reason when the time cannot be computed.
pub fn sidereal_time(at: EphemerisInstant) -> Result<f64, EphemerisError> {
    finite(sidereal_hours(at.days()))
}

#[expect(
    clippy::suboptimal_flops,
    reason = "Preserve the reference non-fused floating-point arithmetic order"
)]
pub(crate) fn sidereal_hours(ut: f64) -> f64 {
    let t = terrestrial_days(ut) / 36525.0;
    let equinoxes = nutation_longitude(t) / ARCSEC * mean_obliquity(t).cos();
    let rotation = 0.779_057_273_264 + 0.002_737_811_911_354_48 * ut + ut % 1.0;
    let theta = 360.0 * rotation.rem_euclid(1.0);
    let precession = equinoxes
        + 0.014_506
        + ((((-368e-10 * t - 29_956e-9) * t - 44e-8) * t + 1.391_581_7) * t + 4_612.156_534) * t;
    (precession / 3600.0 + theta).rem_euclid(360.0) / 15.0
}

pub(crate) const fn finite(value: f64) -> Result<f64, EphemerisError> {
    if value.is_finite() {
        Ok(value)
    } else {
        Err(EphemerisError::Unavailable)
    }
}

/// Geocentric J2000 vector with light time. Both bodies are moved back to the
/// emission instant, which is how the reference model includes aberration.
pub(crate) fn apparent_vector(ut: f64, body: Body) -> Result<Vector, EphemerisError> {
    let mut sample = ut;
    for _ in 0..10 {
        let tt = terrestrial_days(sample);
        let vector = sub(heliocentric(body, tt)?, earth_j2000_tt(tt));
        let next = ut - square(vector).sqrt() / LIGHT_AU_PER_DAY;
        if (terrestrial_days(next) - tt).abs() < 1e-9 {
            return Ok(vector);
        }
        sample = next;
    }
    Err(EphemerisError::LightTimeNotConverged)
}

fn heliocentric(body: Body, tt: f64) -> Result<Vector, EphemerisError> {
    let model = match body {
        Body::Sun => return Ok([0.0; 3]),
        Body::Pluto => return pluto_position(tt).ok_or(EphemerisError::Unavailable),
        Body::Mercury => &MERCURY,
        Body::Venus => &VENUS,
        Body::Mars => &MARS,
        Body::Jupiter => &JUPITER,
        Body::Saturn => &SATURN,
        Body::Uranus => &URANUS,
        Body::Neptune => &NEPTUNE,
        // The Moon has its own geocentric series.
        Body::Moon => return Err(EphemerisError::Unavailable),
    };
    let t = tt / 365_250.0;
    let [lon, lat, radius] = model.map(|series| vsop(series, t));
    Ok(vsop_to_equatorial(lon % TAU, lat, radius))
}

pub(crate) fn add([ax, ay, az]: Vector, [bx, by, bz]: Vector) -> Vector {
    [ax + bx, ay + by, az + bz]
}

pub(crate) fn sub([ax, ay, az]: Vector, [bx, by, bz]: Vector) -> Vector {
    [ax - bx, ay - by, az - bz]
}

fn scale(vector: Vector, factor: f64) -> Vector {
    vector.map(|v| v * factor)
}

fn mix(first: Vector, second: Vector, ramp: f64) -> Vector {
    add(scale(first, 1.0 - ramp), scale(second, ramp))
}

pub(crate) fn square(vector: Vector) -> f64 {
    vector.iter().map(|v| v * v).sum()
}

// Pluto: numerical integration between tabulated states, accelerated by the
// Sun and the four giant planets, as in the reference model.

const SUN_GM: f64 = 0.000_295_912_208_285_591_1;
const GIANTS: [(&Vsop, f64); 4] = [
    (&JUPITER, 2.825_345_909_524_226e-7),
    (&SATURN, 8.459_715_185_680_659e-8),
    (&URANUS, 1.292_024_916_781_969e-8),
    (&NEPTUNE, 1.524_358_900_784_276e-8),
];
const PLUTO_STEP_DAYS: f64 = 146.0;
const PLUTO_STEPS: u8 = 200;
const PLUTO_SEGMENTS: usize = PLUTO_STATES.len().saturating_sub(1);

/// Barycentric state of the integrated body.
#[derive(Clone, Copy)]
struct Motion {
    tt: f64,
    r: Vector,
    v: Vector,
    a: Vector,
}

/// Barycentric attracting bodies at one instant.
struct Attractors {
    sun: Vector,
    sun_velocity: Vector,
    giants: [(Vector, f64); 4],
}

#[expect(
    clippy::suboptimal_flops,
    reason = "Preserve the reference non-fused floating-point arithmetic order"
)]
fn vsop_derivative(series: &[&[[f64; 3]]], t: f64) -> f64 {
    let mut derivative = 0.0;
    let mut power = 1.0;
    // d(t^s)/dt, updated together with t^s.
    let mut power_derivative = 0.0;
    for group in series {
        let mut sine = 0.0;
        let mut cosine = 0.0;
        for [amplitude, phase, frequency] in *group {
            let angle = phase + t * frequency;
            sine += amplitude * frequency * angle.sin();
            cosine += amplitude * angle.cos();
        }
        derivative += power_derivative * cosine - power * sine;
        power_derivative = power_derivative * t + power;
        power *= t;
    }
    derivative
}

#[expect(
    clippy::suboptimal_flops,
    reason = "Preserve the reference non-fused floating-point arithmetic order"
)]
fn giant_state(model: &Vsop, tt: f64) -> (Vector, Vector) {
    let t = tt / 365_250.0;
    let [lon, lat, radius] = model.map(|series| vsop(series, t));
    let [dlon, dlat, dradius] = model.map(|series| vsop_derivative(series, t) / 365_250.0);
    let (sin_lon, cos_lon) = (lon % TAU).sin_cos();
    let (sin_lat, cos_lat) = lat.sin_cos();
    let velocity = [
        dradius * cos_lat * cos_lon
            - radius * sin_lat * cos_lon * dlat
            - radius * cos_lat * sin_lon * dlon,
        dradius * cos_lat * sin_lon - radius * sin_lat * sin_lon * dlat
            + radius * cos_lat * cos_lon * dlon,
        dradius * sin_lat + radius * cos_lat * dlat,
    ];
    (
        vsop_to_equatorial(lon % TAU, lat, radius),
        crate::ephemeris_probe::rotate_to_equatorial(velocity),
    )
}

impl Attractors {
    fn at(tt: f64) -> Self {
        let mut center = [0.0; 3];
        let mut center_velocity = [0.0; 3];
        let heliocentric = GIANTS.map(|(model, gm)| {
            let (r, v) = giant_state(model, tt);
            let share = gm / (gm + SUN_GM);
            center = add(center, scale(r, share));
            center_velocity = add(center_velocity, scale(v, share));
            (r, gm)
        });
        Self {
            sun: scale(center, -1.0),
            sun_velocity: scale(center_velocity, -1.0),
            giants: heliocentric.map(|(r, gm)| (sub(r, center), gm)),
        }
    }

    fn acceleration(&self, position: Vector) -> Vector {
        std::iter::once(&(self.sun, SUN_GM))
            .chain(&self.giants)
            .fold([0.0; 3], |total, &(attractor, gm)| {
                let delta = sub(attractor, position);
                let r2 = square(delta);
                add(total, scale(delta, gm / (r2 * r2.sqrt())))
            })
    }
}

impl Motion {
    fn from_state((tt, r, v): PlutoState) -> Self {
        let attractors = Attractors::at(tt);
        let r = add(r, attractors.sun);
        Self {
            tt,
            r,
            v: add(v, attractors.sun_velocity),
            a: attractors.acceleration(r),
        }
    }

    fn position_after(&self, dt: f64, acceleration: Vector) -> Vector {
        add(
            self.r,
            scale(add(self.v, scale(acceleration, dt / 2.0)), dt),
        )
    }

    fn step(&self, dt: f64) -> Self {
        let tt = self.tt + dt;
        let attractors = Attractors::at(tt);
        let estimate = attractors.acceleration(self.position_after(dt, self.a));
        let mean = scale(add(estimate, self.a), 0.5);
        let r = self.position_after(dt, mean);
        Self {
            tt,
            r,
            v: add(self.v, scale(mean, dt)),
            a: attractors.acceleration(r),
        }
    }
}

/// Integrate from both exact endpoints and blend, avoiding a discontinuity.
fn integrate_segment(start: PlutoState, end: PlutoState) -> Vec<Motion> {
    let run = |state, dt| {
        std::iter::successors(Some(Motion::from_state(state)), move |last: &Motion| {
            Some(last.step(dt))
        })
        .take(usize::from(PLUTO_STEPS))
    };
    let mut backward: Vec<Motion> = run(end, -PLUTO_STEP_DAYS).collect();
    let last = backward.first().copied();
    // Align both runs on 0..PLUTO_STEPS; the forward start is exact.
    backward.reverse();
    let forward = run(start, PLUTO_STEP_DAYS);
    let opposite = std::iter::once(None).chain(backward.into_iter().map(Some));
    let mut motions: Vec<Motion> = forward
        .zip(opposite)
        .zip(0_u8..)
        .map(|((ahead, behind), index)| {
            let Some(behind) = behind else { return ahead };
            let ramp = f64::from(index) / f64::from(PLUTO_STEPS);
            Motion {
                tt: ahead.tt,
                r: mix(ahead.r, behind.r, ramp),
                v: mix(ahead.v, behind.v, ramp),
                a: mix(ahead.a, behind.a, ramp),
            }
        })
        .collect();
    motions.extend(last);
    motions
}

/// Integration results are reused: one segment covers eighty years.
fn pluto_segment(index: usize) -> Option<&'static [Motion]> {
    static SEGMENTS: [OnceLock<Vec<Motion>>; PLUTO_SEGMENTS] =
        [const { OnceLock::new() }; PLUTO_SEGMENTS];
    let start = *PLUTO_STATES.get(index)?;
    let end = *PLUTO_STATES.get(index.checked_add(1)?)?;
    Some(
        SEGMENTS
            .get(index)?
            .get_or_init(|| integrate_segment(start, end)),
    )
}

/// Heliocentric Pluto vector, `None` outside the tabulated states.
fn pluto_position(tt: f64) -> Option<Vector> {
    let index = PLUTO_STATES
        .iter()
        .skip(1)
        .position(|&(end, ..)| tt <= end)?;
    let pair = pluto_segment(index)?
        .windows(2)
        .find(|pair| matches!(pair, [first, second] if first.tt <= tt && tt <= second.tt))?;
    let [first, second] = pair else { return None };
    let mean = scale(add(first.a, second.a), 0.5);
    let position = mix(
        first.position_after(tt - first.tt, mean),
        second.position_after(tt - second.tt, mean),
        (tt - first.tt) / PLUTO_STEP_DAYS,
    );
    Some(sub(position, Attractors::at(tt).sun))
}

// Experimental scalar WASM ABI, additive to version 1. Bodies follow the
// `Body::ALL` order; zodiac codes match `astra_zodiac_longitude`. Unsupported
// input and computation errors return NaN.

/// Identifies the model and conventions of the exports below.
#[expect(
    unsafe_code,
    reason = "Stable scalar WASM ABI requires an unmangled export"
)]
#[no_mangle]
pub const extern "C" fn astra_ephemeris_version() -> u32 {
    1
}

#[expect(
    unsafe_code,
    reason = "Stable scalar WASM ABI requires an unmangled export"
)]
#[no_mangle]
pub extern "C" fn astra_body_longitude(body: u32, unix_ms: f64, mode: u32) -> f64 {
    let body = usize::try_from(body)
        .ok()
        .and_then(|index| Body::ALL.get(index).copied());
    let zodiac = match mode {
        0 => Zodiac::Tropical,
        1 => Zodiac::Sidereal,
        _ => return f64::NAN,
    };
    let (Some(body), Ok(at)) = (body, EphemerisInstant::from_unix_ms(unix_ms)) else {
        return f64::NAN;
    };
    longitude(at, body, zodiac).unwrap_or(f64::NAN)
}

#[expect(
    unsafe_code,
    reason = "Stable scalar WASM ABI requires an unmangled export"
)]
#[no_mangle]
pub extern "C" fn astra_moon_phase(unix_ms: f64) -> f64 {
    EphemerisInstant::from_unix_ms(unix_ms)
        .and_then(moon_phase)
        .unwrap_or(f64::NAN)
}

#[expect(
    unsafe_code,
    reason = "Stable scalar WASM ABI requires an unmangled export"
)]
#[no_mangle]
pub extern "C" fn astra_sidereal_time(unix_ms: f64) -> f64 {
    EphemerisInstant::from_unix_ms(unix_ms)
        .and_then(sidereal_time)
        .unwrap_or(f64::NAN)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn domain_covers_search_margins_and_nothing_else() {
        for valid in [EphemerisInstant::MIN_MS, 0.0, EphemerisInstant::MAX_MS] {
            assert!(EphemerisInstant::from_unix_ms(valid).is_ok());
            for body in 0..10 {
                let value = astra_body_longitude(body, valid, 0);
                assert!((0.0..360.0).contains(&value), "{body} {valid}: {value}");
            }
            assert!((0.0..24.0).contains(&astra_sidereal_time(valid)));
            assert!((0.0..360.0).contains(&astra_moon_phase(valid)));
        }
        for invalid in [
            EphemerisInstant::MIN_MS - 1.0,
            EphemerisInstant::MAX_MS + 1.0,
            0.5,
            f64::NAN,
            f64::INFINITY,
        ] {
            assert_eq!(
                EphemerisInstant::from_unix_ms(invalid),
                Err(EphemerisError::InstantOutOfRange)
            );
            assert!(astra_body_longitude(0, invalid, 0).is_nan());
            assert!(astra_moon_phase(invalid).is_nan());
            assert!(astra_sidereal_time(invalid).is_nan());
        }
        assert!(astra_body_longitude(10, 0.0, 0).is_nan());
        assert!(astra_body_longitude(0, 0.0, 2).is_nan());
        assert_eq!(astra_ephemeris_version(), 1);
    }

    #[test]
    fn pluto_is_exact_at_tabulated_states_and_absent_outside(
    ) -> Result<(), Box<dyn std::error::Error>> {
        for (tt, expected, _) in PLUTO_STATES {
            let actual = pluto_position(tt).ok_or("missing tabulated Pluto state")?;
            check!(square(sub(actual, expected)).sqrt() < 1e-12, "{tt}");
        }
        check!(pluto_position(-58_400.1).is_none());
        check!(pluto_position(58_400.1).is_none());
        Ok(())
    }
}
