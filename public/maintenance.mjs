// This window only changes the display. Availability always uses raw checks.
export const start = Date.parse('2026-12-22T07:30:00Z') / 1000
export const end = start + 2 * 3600
export const phase = (clock) =>
  clock < start ? 'scheduled' : clock < end ? 'active' : 'ended'
export function displayCode(index, measured, clock) {
  return index === 3 && measured === 'o' && phase(clock) === 'active'
    ? 'm'
    : measured
}
export function windowInBar(index, bin, clock) {
  return (
    index === 3 &&
    clock >= start &&
    bin.from < end &&
    bin.to > start &&
    bin.code === 'o'
  )
}
