import React, { useEffect, useRef, useState } from 'react';
import { readTime } from '../lib/time-text';

const pad = (n: number) => String(n).padStart(2, '0');
const split = (v: string) => ({ date: v ? v.slice(0, 10) : '', text: v ? v.slice(11, 16) : '' });

/**
 * A calendar for the date and a box to type the time into on the 24-hour clock ("11:30" or "23:30"), plus "Now".
 * The value is a local "YYYY-MM-DDTHH:mm" string, or '' until both date and time are there; such a field is marked
 * data-time-bad so a form can refuse to save it.
 */
export function DateTimeInput({ value, onChange, style, label = 'Date and time' }: {
  value: string;
  onChange: (v: string) => void;
  style?: React.CSSProperties;
  label?: string;
}) {
  const [{ date, text }, setParts] = useState(() => split(value));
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
  const update = (d: string, t: string) => {
    setParts({ date: d, text: t });
    const parsed = readTime(t);
    const out = d && parsed ? `${d}T${parsed}` : '';
    sent.current = out;
    onChange(out);
  };
  const now = () => {
    const d = new Date();
    update(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, `${pad(d.getHours())}:${pad(d.getMinutes())}`);
  };
  const bad = (!!date || !!text) && !(date && time);
  const problem = text && !time && left ? 'Type the time like 11:30 or 23:30' : null;
  const missing = !bad || problem ? null : !date ? 'Pick the date' : !time ? 'Type the time' : null;

  return (
    <div data-time-bad={bad ? 'true' : 'false'}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <input type="date" aria-label={`${label}: date`} style={{ ...style, flex: '1 1 140px', width: 'auto', minWidth: 0 }} value={date} onChange={(e) => update(e.target.value, text)} />
        <input
          type="text"
          inputMode="numeric"
          aria-label={`${label}: time`}
          aria-invalid={problem ? true : undefined}
          placeholder="23:30"
          autoComplete="off"
          style={{ ...style, flex: '0 1 84px', width: 84, ...(problem ? { borderColor: 'var(--danger)' } : {}) }}
          value={text}
          onChange={(e) => { setLeft(false); update(date, e.target.value); }}
          onBlur={() => { setLeft(true); if (time) setParts((p) => ({ ...p, text: time })); }}
        />
        <button type="button" onClick={now} style={{ fontSize: 12, padding: '0 10px', borderRadius: 6, cursor: 'pointer', border: '1px solid var(--border)', background: 'transparent', color: 'var(--accent-teal)' }}>Now</button>
      </div>
      {(problem || missing) && <div role="alert" style={{ fontSize: 11, color: problem ? 'var(--danger)' : 'var(--warning)', marginTop: 3 }}>{problem ?? missing}</div>}
    </div>
  );
}
