import React, { useEffect, useRef, useState } from 'react';
import * as PopoverP from '@radix-ui/react-popover';
import { Clock, Minus, Plus } from 'lucide-react';

const pad = (n: number) => String(n).padStart(2, '0');
const split = (v: string) => ({ date: v ? v.slice(0, 10) : '', time: v ? v.slice(11, 16) : '' });
const parts = (time: string) => {
  const [h, m] = time.split(':').map(Number) as [number, number];
  return { hour: h % 12 || 12, minute: m, pm: h >= 12 };
};
const join = (hour: number, minute: number, pm: boolean) => `${pad((hour % 12) + (pm ? 12 : 0))}:${pad(minute)}`;
/** "21:30" -> "9:30 PM". */
const show = (time: string) => { const p = parts(time); return `${p.hour}:${pad(p.minute)} ${p.pm ? 'PM' : 'AM'}`; };
const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

const FACE = 224;
const RING = 90;

/** A round clock: first click picks the hour, the next the minute (fives on the face, - / + for exact minutes). */
function ClockFace({ time, onPick, onDone }: { time: string; onPick: (t: string) => void; onDone: () => void }) {
  const [mode, setMode] = useState<'hour' | 'minute'>('hour');
  const { hour, minute, pm } = parts(time || (new Date().getHours() >= 12 ? '12:00' : '00:00'));
  const marks = Array.from({ length: 12 }, (_, i) => (mode === 'hour' ? i || 12 : i * 5));
  const angle = mode === 'hour' ? (hour % 12) * 30 : minute * 6;
  const pickMark = (n: number) => {
    if (mode === 'hour') { onPick(join(n, time ? minute : 0, pm)); setMode('minute'); }
    else onPick(join(hour, n, pm));
  };
  const head = (on: boolean): React.CSSProperties => ({ fontSize: 28, fontWeight: 700, border: 0, borderRadius: 6, padding: '0 6px', cursor: 'pointer', background: on ? 'var(--teal-glow)' : 'transparent', color: on ? 'var(--accent-teal)' : 'var(--text-primary)' });
  const half = (on: boolean): React.CSSProperties => ({ fontSize: 12, fontWeight: 600, padding: '3px 10px', borderRadius: 6, cursor: 'pointer', border: '1px solid var(--border)', background: on ? 'var(--accent-teal)' : 'transparent', color: on ? '#fff' : 'var(--text-muted)' });
  const small: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 28, height: 28, borderRadius: 6, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-primary)', cursor: 'pointer' };

  return (
    <div style={{ width: FACE }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <div className="font-mono">
          <button type="button" aria-label="Choose the hour" aria-pressed={mode === 'hour'} style={head(mode === 'hour')} onClick={() => setMode('hour')}>{hour}</button>
          <span style={{ fontSize: 24, color: 'var(--text-muted)' }}>:</span>
          <button type="button" aria-label="Choose the minute" aria-pressed={mode === 'minute'} style={head(mode === 'minute')} onClick={() => setMode('minute')}>{pad(minute)}</button>
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          <button type="button" aria-pressed={!pm} style={half(!pm)} onClick={() => onPick(join(hour, minute, false))}>AM</button>
          <button type="button" aria-pressed={pm} style={half(pm)} onClick={() => onPick(join(hour, minute, true))}>PM</button>
        </div>
      </div>

      <div role="group" aria-label={mode === 'hour' ? 'Hours' : 'Minutes'} style={{ position: 'relative', width: FACE, height: FACE, borderRadius: '50%', background: 'var(--bg-sunken)' }}>
        <span aria-hidden style={{ position: 'absolute', left: FACE / 2 - 1, top: FACE / 2 - RING + 16, width: 2, height: RING - 16, background: 'var(--accent-teal)', transformOrigin: '50% 100%', transform: `rotate(${angle}deg)` }} />
        <span aria-hidden style={{ position: 'absolute', left: FACE / 2 - 4, top: FACE / 2 - 4, width: 8, height: 8, borderRadius: 99, background: 'var(--accent-teal)' }} />
        {marks.map((n, i) => {
          const on = mode === 'hour' ? n === hour : n === minute;
          const rad = (i * 30 * Math.PI) / 180;
          return (
            <button
              key={`${mode}-${n}`}
              type="button"
              aria-label={mode === 'hour' ? `${n} o'clock` : `${n} minutes`}
              aria-pressed={on}
              onClick={() => pickMark(n)}
              style={{ position: 'absolute', left: FACE / 2 + RING * Math.sin(rad) - 17, top: FACE / 2 - RING * Math.cos(rad) - 17, width: 34, height: 34, borderRadius: 99, border: 0, cursor: 'pointer', fontSize: 13, fontWeight: on ? 700 : 500, background: on ? 'var(--accent-teal)' : 'transparent', color: on ? '#fff' : 'var(--text-primary)' }}
            >
              {mode === 'hour' ? n : pad(n)}
            </button>
          );
        })}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
        <button type="button" className="btn-ghost px-2 py-1" style={{ fontSize: 12 }} onClick={() => onPick(nowTime())}>Now</button>
        {mode === 'minute' && (
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" aria-label="One minute less" style={small} onClick={() => onPick(join(hour, (minute + 59) % 60, pm))}><Minus size={13} /></button>
            <button type="button" aria-label="One minute more" style={small} onClick={() => onPick(join(hour, (minute + 1) % 60, pm))}><Plus size={13} /></button>
          </div>
        )}
        <button type="button" className="btn-brand px-3 py-1" style={{ fontSize: 12 }} onClick={onDone}>Done</button>
      </div>
    </div>
  );
}

/**
 * A calendar for the date and a clock face for the time - nothing to type or scroll. The value is a local
 * "YYYY-MM-DDTHH:mm" string, or '' while either part is missing; such a field is marked data-time-bad so a form
 * can refuse to save it.
 */
export function DateTimeInput({ value, onChange, style, label = 'Date and time' }: {
  value: string;
  onChange: (v: string) => void;
  style?: React.CSSProperties;
  label?: string;
}) {
  const [{ date, time }, setParts] = useState(() => split(value));
  const [open, setOpen] = useState(false);
  const sent = useRef(value);

  // take over a value set from outside (a dialog opening) without losing a half-filled field
  useEffect(() => {
    if (value === sent.current) return;
    sent.current = value;
    setParts(split(value));
  }, [value]);

  const update = (d: string, t: string) => {
    setParts({ date: d, time: t });
    const out = d && t ? `${d}T${t}` : '';
    sent.current = out;
    onChange(out);
  };
  const bad = (!!date || !!time) && !(date && time);

  return (
    <div data-time-bad={bad ? 'true' : 'false'}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <input type="date" aria-label={`${label}: date`} style={{ ...style, flex: '1 1 140px', width: 'auto', minWidth: 0 }} value={date} onChange={(e) => update(e.target.value, time)} />
        <PopoverP.Root open={open} onOpenChange={setOpen}>
          <PopoverP.Trigger asChild>
            <button type="button" aria-label={`${label}: time`} style={{ ...style, flex: '0 1 118px', width: 118, display: 'inline-flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, cursor: 'pointer', color: time ? 'var(--text-primary)' : 'var(--text-dim)' }}>
              {time ? show(time) : 'Set time'}
              <Clock size={14} />
            </button>
          </PopoverP.Trigger>
          <PopoverP.Portal>
            <PopoverP.Content align="end" sideOffset={6} collisionPadding={12} className="tv-panel z-[70] p-3">
              <ClockFace time={time} onPick={(t) => update(date, t)} onDone={() => setOpen(false)} />
            </PopoverP.Content>
          </PopoverP.Portal>
        </PopoverP.Root>
      </div>
      {bad && <div style={{ fontSize: 11, color: 'var(--warning)', marginTop: 3 }}>{date ? 'Set the time' : 'Pick the date'}</div>}
    </div>
  );
}
