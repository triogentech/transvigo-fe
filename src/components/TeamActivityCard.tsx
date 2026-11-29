import React, { useCallback, useEffect, useRef, useState } from 'react';
import { errMessage } from '../api/client';
import { getTeamActivityPage, type TeamActivityPage } from '../api/pages.api';
import { ErrorBanner } from './states';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
import * as UIns from './ui.jsx';
const UI = UIns as unknown as Record<string, any>;
const Card: React.FC<any> = UI.Card;
const DataTable: React.FC<any> = UI.DataTable;

type Row = TeamActivityPage['rows'][number];
type Preset = 'today' | 'yesterday' | '7d' | '30d' | 'month' | 'custom';

const PRESETS: Array<{ value: Preset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'month', label: 'This month' },
  { value: 'custom', label: 'Custom range' },
];

/** A calendar day as YYYY-MM-DD on the user's own clock. */
const iso = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysAgo = (n: number): string => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };

function rangeOf(preset: Exclude<Preset, 'custom'>): { from: string; to: string } {
  const today = iso(new Date());
  switch (preset) {
    case 'today': return { from: today, to: today };
    case 'yesterday': return { from: daysAgo(1), to: daysAgo(1) };
    case '7d': return { from: daysAgo(6), to: today };
    case 'month': { const d = new Date(); d.setDate(1); return { from: iso(d), to: today }; }
    default: return { from: daysAgo(29), to: today };
  }
}
const pretty = (d: string): string => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

const num = (n: number) => <span className="font-mono" style={{ fontSize: 13 }}>{n || '—'}</span>;
const COLUMNS = [
  { key: 'username', header: 'Person', render: (r: Row) => <span style={{ fontSize: 13, color: 'var(--text-primary)' }}>{r.username}</span> },
  { key: 'tripsCreated', header: 'Trips created', align: 'right', render: (r: Row) => num(r.tripsCreated) },
  { key: 'tripsClosed', header: 'Trips closed', align: 'right', render: (r: Row) => num(r.tripsClosed) },
  { key: 'ticketsClosed', header: 'Tickets closed', align: 'right', render: (r: Row) => num(r.ticketsClosed) },
];

/** Who is creating and closing trips and closing tickets, for a range of days the user picks. */
export function TeamActivityCard() {
  const [preset, setPreset] = useState<Preset>('30d');
  const [custom, setCustom] = useState<{ from: string; to: string }>({ from: daysAgo(6), to: iso(new Date()) });
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const range = preset === 'custom' ? custom : rangeOf(preset);
  const valid = !!range.from && !!range.to && range.from <= range.to;

  const load = useCallback(async () => {
    if (!valid) return;
    const mine = ++latest.current; // only the newest choice may fill the table
    setLoading(true);
    setError(null);
    try {
      const res = await getTeamActivityPage(range.from, range.to);
      if (mine === latest.current) setRows(res.rows);
    } catch (e) {
      if (mine === latest.current) setError(errMessage(e));
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }, [range.from, range.to, valid]);
  useEffect(() => { void load(); }, [load]);

  const label = range.from === range.to ? pretty(range.from) : `${pretty(range.from)} – ${pretty(range.to)}`;
  return (
    <Card className="p-0 overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2 flex-wrap">
        <span className="font-display font-bold uppercase" style={{ fontSize: 13, color: 'var(--text-muted)', letterSpacing: '0.06em' }}>
          Team Activity{valid ? ` · ${label}` : ''}
        </span>
        <div className="flex items-center gap-2 flex-wrap">
          {preset === 'custom' && (
            <>
              <input className="tv-input" style={{ width: 150 }} type="date" aria-label="From" value={custom.from} max={custom.to || undefined} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>to</span>
              <input className="tv-input" style={{ width: 150 }} type="date" aria-label="To" value={custom.to} min={custom.from || undefined} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
            </>
          )}
          <select className="tv-input" style={{ width: 150 }} aria-label="Period" value={preset} onChange={(e) => setPreset(e.target.value as Preset)}>
            {PRESETS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </div>
      </div>
      {error && <div className="px-4 pb-2"><ErrorBanner message={error} onRetry={load} /></div>}
      {!valid ? (
        <div style={{ padding: '24px 16px', fontSize: 13, color: 'var(--text-muted)' }}>Choose a start date that is on or before the end date.</div>
      ) : (
        <DataTable columns={COLUMNS} data={rows} loading={loading} paginate={false} emptyLabel={`No trips or tickets created or closed in this period`} />
      )}
    </Card>
  );
}
