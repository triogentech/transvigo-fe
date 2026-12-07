/**
 * Reads a time on the 24-hour clock the way office staff type it: "9", "930", "09:30", "11:30", "23:30", "2330".
 * Returns it as "HH:mm", or null for anything it cannot read for certain.
 */
export function readTime(typed: string): string | null {
  const m = /^(\d{1,2})(?:[:.]?(\d{2}))?$/.exec(typed.trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
