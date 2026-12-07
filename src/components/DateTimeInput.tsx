import React, { useEffect, useRef, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { dayPart, readTime } from '../lib/time-text';

type Half = 'am' | 'pm' | '';
const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-12-07T23:30" -> { date: '2026-12-07', text: '11:30', half: 'pm' } */
function split(v: string): { date: string; text: string; half: Half } {
  if (!v) return { date: '', text: '', half: '' };
  const [h, m] = v.slice(11, 16).split(':').map(Number) as [number, number];
  return { date: v.slice(0, 10), text: `${h % 12 || 12}:${pad(m)}`, half: h >= 12 ? 'pm' : 'am' };
}

/**
 * A calendar for the date, a box to type the time on the 12-hour clock (never 23:30), and AM / PM buttons that say
 * what they mean. Nothing is assumed: a new time needs AM or PM chosen. The value is a local "YYYY-MM-DDTHH:mm"
 * string, or '' until date, time and AM / PM are all there; such a field is marked data-time-bad so a form can
 * refuse to save it.
 */
export function DateTimeInput({ value, onChange, style, label = 'Date and time' }: {
  value: string;
  onChange: (v: string) => void;
  style?: React.CSSProperties;
  label?: string;
}) {
  const [{ date, text, half }, setParts] = useState(() => split(value));
  const [left, setLeft] = useState(false); // complain about an unreadable time only once the user has moved on
  const sent = useRef(value);

  // take over a value set from outside (a dialog opening) without losing a half-filled field
  useEffect(() => {
    if (value === sent.current) return;
    sent.current = value;
    setParts(split(value));
    setLeft(false);
  }, [value]);

  const time = readTime(text);
  const chosen: Half = time?.half ?? half;
  const hour24 = time && chosen ? (time.hour % 12) + (chosen === 'pm' ? 12 : 0) : null;

  const update = (next: { date: string; text: string; half: Half }) => {
    setParts(next);
    const t = readTime(next.text);
    const h = t?.half ?? next.half;
    const out = next.date && t && h ? `${next.date}T${pad((t.hour % 12) + (h === 'pm' ? 12 : 0))}:${pad(t.minute)}` : '';
    sent.current = out;
    onChange(out);
  };
  // leaving the box tidies it to h:mm and keeps whatever the typing said about AM / PM
  const tidy = () => {
    setLeft(true);
    if (time) setParts((p) => ({ ...p, text: `${time.hour}:${pad(time.minute)}`, half: time.half ?? p.half }));
  };
  const pickHalf = (h: Half) => update({ date, text: time ? `${time.hour}:${pad(time.minute)}` : text, half: h });
  const now = () => {
    const d = new Date();
    update({ date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, text: `${d.getHours() % 12 || 12}:${pad(d.getMinutes())}`, half: d.getHours() >= 12 ? 'pm' : 'am' });
  };

  const started = !!(date || text);
  const bad = started && !(date && time && chosen);
  const problem = text && !time && left ? 'Type the time like 11:30' : null;
  const missing = !bad || problem ? null : !date ? 'Pick the date' : !time ? 'Type the time' : 'Choose AM (morning) or PM (night)';

  const halfButton = (h: 'am' | 'pm') => {
    const on = chosen === h;
    const Icon = h === 'am' ? Sun : Moon;
    return (
      <button
        type="button"
        aria-label={`${label}: ${h === 'am' ? 'AM, morning' : 'PM, night'}`}
        aria-pressed={on}
        onClick={() => pickHalf(h)}
        style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '5px 8px', borderRadius: 6, cursor: 'pointer', fontSize: 12, whiteSpace: 'nowrap', border: `1px solid ${on ? 'var(--accent-teal)' : 'var(--border)'}`, background: on ? 'var(--accent-teal)' : 'transparent', color: on ? '#fff' : 'var(--text-muted)' }}
      >
        <Icon size={13} />
        <strong>{h.toUpperCase()}</strong>
        <span>{h === 'am' ? 'Morning' : 'Night'}</span>
      </button>
    );
  };

  return (
    <div data-time-bad={bad ? 'true' : 'false'}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <input type="date" aria-label={`${label}: date`} style={{ ...style, flex: '1 1 140px', width: 'auto', minWidth: 0 }} value={date} onChange={(e) => update({ date: e.target.value, text, half })} />
        <input
          type="text"
          inputMode="numeric"
          aria-label={`${label}: time`}
          aria-invalid={problem ? true : undefined}
          placeholder="11:30"
          autoComplete="off"
          style={{ ...style, flex: '0 1 84px', width: 84, ...(problem ? { borderColor: 'var(--danger)' } : {}) }}
          value={text}
          onChange={(e) => { setLeft(false); update({ date, text: e.target.value, half }); }}
          onBlur={tidy}
        />
      </div>
      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
        {halfButton('am')}
        {halfButton('pm')}
        <button type="button" onClick={now} style={{ fontSize: 12, padding: '5px 8px', borderRadius: 6, cursor: 'pointer', border: '1px solid var(--border)', background: 'transparent', color: 'var(--accent-teal)' }}>Now</button>
      </div>
      {hour24 !== null && time && (
        <div style={{ fontSize: 12, marginTop: 4, color: 'var(--text-primary)' }}>
          <strong>{time.hour}:{pad(time.minute)} {chosen.toUpperCase()}</strong> is in the <strong>{dayPart(hour24) === 'night' ? 'night' : dayPart(hour24)}</strong>
        </div>
      )}
      {(problem || missing) && <div role="alert" style={{ fontSize: 11, color: problem ? 'var(--danger)' : 'var(--warning)', marginTop: 3 }}>{problem ?? missing}</div>}
    </div>
  );
}
