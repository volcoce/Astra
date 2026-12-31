/** First and last instants of a civil day.
 *
 * Some zones change clocks at midnight, so 00:00 can be missing or repeated.
 * Bisect outward from noon instead of converting a wall time that may not exist.
 */
export function civilDayEdges(E, day, zone) {
  const noon = +E.localToUtc(day, '12:00', zone)
  const edge = direction => {
    let inside = noon, outside = noon + direction * 15 * 3600000
    while (Math.abs(outside - inside) > 1) {
      const middle = Math.trunc((inside + outside) / 2)
      if (E.isoDay(new Date(middle), zone) === day) inside = middle
      else outside = middle
    }
    return new Date(inside)
  }
  return [edge(-1), edge(1)]
}
