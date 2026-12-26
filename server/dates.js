// Real timezone-aware date helpers (zero hardcoded/mock dates)

export function isValidTimezone(tz) {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimezone(tz) {
  return isValidTimezone(tz) ? tz : 'UTC';
}

/**
 * Returns { date: 'YYYY-MM-DD', time: 'HH:MM', dayOfWeek: 0..6 (0=Sun), hour, minute }
 * for the given Date instant in the specified IANA timezone.
 */
export function getLocalParts(instant = new Date(), timezone = 'UTC') {
  const tz = normalizeTimezone(timezone);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  });
  const parts = formatter.formatToParts(instant);
  const map = {};
  for (const p of parts) map[p.type] = p.value;

  const hourNum = map.hour === '24' ? 0 : Number(map.hour);
  const minuteNum = Number(map.minute);
  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

  return {
    date: `${map.year}-${map.month}-${map.day}`,
    time: `${String(hourNum).padStart(2, '0')}:${String(minuteNum).padStart(2, '0')}`,
    dayOfWeek: weekdayMap[map.weekday] ?? instant.getUTCDay(),
    hour: hourNum,
    minute: minuteNum,
  };
}

export function todayInTimezone(timezone = 'UTC') {
  return getLocalParts(new Date(), timezone).date;
}

/** Adds `deltaDays` to a 'YYYY-MM-DD' date string using UTC calendar arithmetic. */
export function addDaysToDateStr(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

/** Day difference (a - b) in whole calendar days between two 'YYYY-MM-DD' strings. */
export function diffDays(dateA, dateB) {
  const [ya, ma, da] = dateA.split('-').map(Number);
  const [yb, mb, db] = dateB.split('-').map(Number);
  const a = Date.UTC(ya, ma - 1, da);
  const b = Date.UTC(yb, mb - 1, db);
  return Math.round((a - b) / 86400000);
}

/** Returns true if HH:MM is inside [start, end) quiet hours window (supports overnight wrap). */
export function isWithinQuietHours(currentTime, start, end) {
  const toMin = (t) => {
    const [h, m] = String(t || '00:00').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const cur = toMin(currentTime);
  const s = toMin(start);
  const e = toMin(end);
  if (s === e) return false;
  if (s < e) return cur >= s && cur < e;
  return cur >= s || cur < e; // crosses midnight (e.g., 22:00 -> 07:00)
}

/** Returns weekday (0=Sun..6=Sat) for a 'YYYY-MM-DD' string. */
export function getWeekdayOfDateStr(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
