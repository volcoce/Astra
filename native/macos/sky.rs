//! Native preview ABI. Degrees are tropical, geocentric and apparent.
//! Pass UTC milliseconds only. The caller owns the returned value.
use astra_core::{
    angular_distance,
    aspects::{match_aspect, OrbLimit},
    contract::UtcInstant,
    ephemeris_probe::solar_lunar_position,
};

#[repr(C)]
#[derive(Clone, Copy, Default)]
pub struct Sky {
    sun: f64,
    moon: f64,
    phase: f64,
    separation: f64,
    aspect: i32,
    orb: i32,
    status: i32,
}

#[no_mangle]
pub extern "C" fn astra_sky_v1(unix_ms: i64) -> Sky {
    let Ok(at) = UtcInstant::new(unix_ms) else {
        return Sky { status: 1, ..Sky::default() };
    };
    let (Ok(body), Ok(limit)) = (solar_lunar_position(at), OrbLimit::new(1.0)) else {
        return Sky { status: 2, ..Sky::default() };
    };
    let contact = match_aspect(body.sun, body.moon, limit);
    let sun = body.sun.degrees();
    let moon = body.moon.degrees();
    Sky {
        sun,
        moon,
        phase: body.phase.degrees(),
        separation: angular_distance(sun, moon),
        aspect: contact.map_or(-1, |hit| hit.aspect.angle() as i32),
        orb: contact.map_or(-1, |hit| i32::from(hit.orb_hundredths)),
        status: 0,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn date_bounds() {
        for t in [UtcInstant::MIN_MS, UtcInstant::MAX_MS] {
            assert_eq!(astra_sky_v1(t).status, 0);
        }
        assert_eq!(astra_sky_v1(UtcInstant::MIN_MS - 1).status, 1);
        assert_eq!(astra_sky_v1(UtcInstant::MAX_MS + 1).status, 1);
    }

    #[test]
    fn javascript_reference_at_fixed_utc_instants() {
        // Sample regression checks only. The full parity suite stays independent.
        for (t, sun, moon, phase) in [
            (946728000000, 280.36873864, 223.32389113, 302.94936322),
            (1712599200000, 19.38616923, 19.18340742, 359.79155258),
            (1798632000000, 278.79166181, 185.27121384, 266.47376457),
        ] {
            let got = astra_sky_v1(t);
            assert_eq!(got.status, 0);
            for (a, b) in [(got.sun, sun), (got.moon, moon), (got.phase, phase)] {
                assert!(angular_distance(a, b) < 0.00001, "{t}: {a} vs {b}");
            }
        }
        let eclipse = astra_sky_v1(1712599200000);
        assert_eq!((eclipse.aspect, eclipse.orb), (0, 20));
    }
}
