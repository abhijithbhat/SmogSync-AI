const formatters = new Map<string, Intl.DateTimeFormat>();

export function validTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function locationTime(epochMs: number, timeZone: string): string {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('sv-SE', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    if (formatters.size >= 128) formatters.delete(formatters.keys().next().value!);
    formatters.set(timeZone, formatter);
  }
  return formatter.format(epochMs).replace(' ', 'T');
}

export function calendarDayDifference(day: string, anchor: string): number {
  return (Date.parse(`${day.slice(0, 10)}T00:00Z`) - Date.parse(`${anchor.slice(0, 10)}T00:00Z`)) / 86_400_000;
}

/** Supports older ISO-local cache entries. A folded or nonexistent local hour is ambiguous. */
export function unambiguousLocalEpoch(timestamp: string, timeZone: string): number | null {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(timestamp)) return null;
  const civil = Date.parse(`${timestamp}Z`);
  if (!Number.isFinite(civil) || new Date(civil).toISOString().slice(0, 16) !== timestamp) return null;
  const offsets = new Set([-86_400_000, 0, 86_400_000].map((delta) => {
    const probe = civil + delta;
    return Date.parse(`${locationTime(probe, timeZone)}Z`) - probe;
  }));
  const matches = [...offsets].map((offset) => civil - offset).filter((epoch) => locationTime(epoch, timeZone) === timestamp);
  return matches.length === 1 ? matches[0] : null;
}

export function coordinateKey(location: { latitude: number; longitude: number; timezone: string }): string {
  return JSON.stringify([location.latitude, location.longitude, location.timezone]);
}
