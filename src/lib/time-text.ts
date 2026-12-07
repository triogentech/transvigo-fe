/**
 * Reads a time on the 12-hour clock the way office staff type it: "11", "1130", "11:30", "11:30 pm".
 * `half` is set only when what was typed says which half of the day it is (am / pm, or a 24-hour hour such as 23,
 * which is turned into 11 PM). Returns null for anything it cannot read for certain.
 */
export function readTime(typed: string): { hour: number; minute: number; half?: 'am' | 'pm' } | null {
  const t = typed.trim().toLowerCase().replace(/\s+/g, '').replace(/\.m\.?$/, 'm');
  const m = /^(\d{1,2})(?:[:.]?(\d{2}))?(a|am|p|pm)?$/.exec(t);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  const said = m[3] ? (m[3][0] === 'a' ? 'am' : 'pm') : undefined;
  if (minute > 59 || hour > 23 || (said && (hour < 1 || hour > 12))) return null;
  if (hour === 0) return { hour: 12, minute, half: 'am' };
  if (hour > 12) return { hour: hour - 12, minute, half: 'pm' };
  return { hour, minute, half: said };
}

/** The everyday word for a time of day, so AM / PM cannot be misread. */
export function dayPart(hour24: number): 'night' | 'morning' | 'afternoon' | 'evening' {
  if (hour24 >= 20 || hour24 < 4) return 'night';
  if (hour24 < 12) return 'morning';
  if (hour24 < 17) return 'afternoon';
  return 'evening';
}
