//! Keep the existing UTC offset and millisecond/microsecond/nanosecond precision.
pub fn now_rfc3339() -> String {
    format_rfc3339(jiff::Timestamp::now())
}

fn format_rfc3339(now: jiff::Timestamp) -> String {
    let nanos = now.subsec_nanosecond();
    let pattern = if nanos == 0 {
        "%Y-%m-%dT%H:%M:%S+00:00"
    } else if nanos % 1_000_000 == 0 {
        "%Y-%m-%dT%H:%M:%S.%3f+00:00"
    } else if nanos % 1_000 == 0 {
        "%Y-%m-%dT%H:%M:%S.%6f+00:00"
    } else {
        "%Y-%m-%dT%H:%M:%S.%9f+00:00"
    };
    now.strftime(pattern).to_string()
}

pub fn local_day(at: jiff::Timestamp, zone: jiff::tz::TimeZone) -> jiff::civil::Date {
    at.to_zoned(zone).date()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::streaks::StreakEngine;

    #[test]
    fn legacy_utc_precision() {
        for fraction in ["", ".120", ".123400", ".123456789"] {
            let text = format!("2026-03-08T06:59:59{fraction}+00:00");
            assert_eq!(format_rfc3339(text.parse().unwrap()), text);
        }
    }

    #[test]
    fn streak_uses_local_midnights_across_both_dst_transitions() {
        let zone = jiff::tz::TimeZone::get("America/New_York").unwrap();
        let day = |s: &str| local_day(s.parse().unwrap(), zone.clone()).to_string();
        for (start, end) in [
            ("2026-03-08T05:00:00Z", "2026-03-09T04:00:00Z"),
            ("2026-11-01T04:00:00Z", "2026-11-02T05:00:00Z"),
        ] {
            assert_eq!(
                StreakEngine::compute_streak(3, 5, Some(&day(start)), &day(end)),
                (4, 5, true)
            );
        }
        assert_eq!(day("2026-03-08T04:59:59Z"), "2026-03-07");
        assert_eq!(day("2026-11-01T05:30:00Z"), day("2026-11-01T06:30:00Z"));
    }
}
