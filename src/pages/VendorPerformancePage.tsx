import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { errMessage } from '../api/client';
import { getVendorPerformancePage, type VendorPerformancePage as Report, type VendorPerformanceRow, type VendorPerformanceTrip } from '../api/pages.api';
import { ErrorBanner } from '../components/states';
import { SearchInput } from '../components/SearchInput';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
import * as UIns from '../components/ui.jsx';
const UI = UIns as unknown as Record<string, any>;
const PageHeader: React.FC<any> = UI.PageHeader;
const DataTable: React.FC<any> = UI.DataTable;
const StatCard: React.FC<any> = UI.StatCard;

/** Narrow the vendor rows; the totals above still cover every vendor. */
const SHOW = [
  { value: 'all', label: 'All vendors' },
  { value: 'delayed', label: 'With delayed trips' },
  { value: 'clean', label: 'No delayed trips' },
  { value: 'below80', label: 'Below 80% on time' },
  { value: 'penalty', label: 'With penalty' },
  { value: 'novendor', label: 'Trips with no vendor' },
] as const;
type Show = (typeof SHOW)[number]['value'];
function passes(r: VendorPerformanceRow, show: Show): boolean {
  switch (show) {
    case 'delayed': return r.delayed > 0;
    case 'clean': return r.closed > 0 && r.delayed === 0;
    case 'below80': return r.onTimePct !== null && r.onTimePct < 80;
    case 'penalty': return r.penaltyAmount > 0;
    case 'novendor': return r.vendorId === null;
    default: return true;
  }
}

const inr = (v: number): string => `₹${Number(v).toLocaleString('en-IN')}`;
const hm = (min: number): string => (min > 0 ? `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m` : '—');

/** This month on Indian time, as YYYY-MM. */
function thisMonth(): string {
  const d = new Date(Date.now() + 330 * 60_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
function shiftMonth(m: string, by: number): string {
  const [y, mo] = m.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, mo - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
const monthName = (m: string): string => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

/** fast / on time / delayed as one thin bar, so a vendor's mix reads at a glance. */
function Split({ r }: { r: VendorPerformanceRow }) {
  const judged = r.fast + r.onTime + r.delayed;
  if (!judged) return <span style={{ color: 'var(--text-dim)' }}>—</span>;
  const part = (n: number, color: string, label: string) => (n ? <span title={`${label}: ${n}`} style={{ width: `${(n / judged) * 100}%`, background: color }} /> : null);
  return (
    <span role="img" aria-label={`${r.fast} fast, ${r.onTime} on time, ${r.delayed} delayed`} style={{ display: 'flex', width: 120, height: 8, borderRadius: 99, overflow: 'hidden', background: 'var(--bg-sunken)' }}>
      {part(r.fast, 'var(--success)', 'Fast')}
      {part(r.onTime, 'var(--accent-teal)', 'On time')}
      {part(r.delayed, 'var(--danger)', 'Delayed')}
    </span>
  );
}

const RESULT = {
  delayed: { label: 'Delayed', color: 'var(--danger)' },
  fast: { label: 'Fast', color: 'var(--success)' },
  onTime: { label: 'On time', color: 'var(--accent-teal)' },
  notJudged: { label: 'Not judged', color: 'var(--text-muted)' },
  open: { label: 'Not closed yet', color: 'var(--text-muted)' },
} as const;

/** The vehicles behind one vendor's numbers, latest first by how late they were. */
function VendorTrips({ trips }: { trips: VendorPerformanceTrip[] }) {
  const [only, setOnly] = useState<VendorPerformanceTrip['result'] | 'all'>('all');
  const kinds = (Object.keys(RESULT) as VendorPerformanceTrip['result'][]).filter((k) => trips.some((t) => t.result === k));
  const shown = trips.filter((t) => only === 'all' || t.result === only);
  return (
    <div className="flex flex-col gap-2" style={{ fontSize: 12, cursor: 'default' }}>
      <div className="flex gap-2 flex-wrap">
        {(['all', ...kinds] as const).map((k) => (
          <button key={k} type="button" aria-pressed={only === k} className="btn-ghost px-2 py-0.5" onClick={() => setOnly(k)}
            style={{ fontSize: 12, fontWeight: only === k ? 700 : 400, borderColor: only === k ? 'var(--accent-teal)' : undefined }}>
            {k === 'all' ? 'All' : RESULT[k].label} ({k === 'all' ? trips.length : trips.filter((t) => t.result === k).length})
          </button>
        ))}
      </div>
      <div style={{ maxHeight: 300, overflowY: 'auto' }}>
        <table className="w-full border-collapse">
          <thead>
            <tr style={{ color: 'var(--text-dim)', textAlign: 'left' }}>
              {['Vehicle', 'Trip', 'Result', 'Late by', 'Penalty'].map((h) => <th key={h} className="py-1 pr-4 font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {shown.map((t) => (
              <tr key={t.tripId} style={{ borderTop: '1px solid var(--border)' }}>
                <td className="py-1 pr-4 font-mono" style={{ fontWeight: 600 }}>{t.vehicleNumber ?? '—'}</td>
                <td className="py-1 pr-4 font-mono">{t.tripNumber}</td>
                <td className="py-1 pr-4" style={{ color: RESULT[t.result].color }}>{RESULT[t.result].label}</td>
                <td className="py-1 pr-4 font-mono">{hm(t.delayMinutes)}</td>
                <td className="py-1 pr-4 font-mono">{t.penalty ? inr(t.penalty) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function downloadCsv(report: Report): void {
  const head = ['Vendor', 'Vendor code', 'Departed', 'Closed', 'Fast', 'On time', 'Delayed', 'Not judged', 'On time or faster %', 'Average delay (min)', 'Penalty'];
  const lines = [head, ...report.rows.map((r) => [r.vendorName, r.vendorCode ?? '', r.departed, r.closed, r.fast, r.onTime, r.delayed, r.notJudged, r.onTimePct ?? '', r.avgDelayMinutes, r.penaltyAmount])]
    .map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','));
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url; a.download = `vendor-performance-${report.month}.csv`; a.click();
  URL.revokeObjectURL(url);
}

export default function VendorPerformancePage() {
  const [month, setMonth] = useState(thisMonth());
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [open, setOpen] = useState<string | null>(null); // the vendor whose trips are shown
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current; // only the newest month may fill the page
    setLoading(true);
    setError(null);
    try {
      const res = await getVendorPerformancePage(month);
      if (mine === latest.current) setReport(res);
    } catch (e) {
      if (mine === latest.current) setError(errMessage(e));
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }, [month]);
  useEffect(() => { void load(); }, [load]);

  const t = report?.totals;
  const noVendor = report?.rows.find((r) => r.vendorId === null);
  const needle = q.trim().toLowerCase();
  const rows = (report?.rows ?? []).filter((r) => passes(r, show) && (!needle || r.vendorName.toLowerCase().includes(needle) || (r.vendorCode ?? '').toLowerCase().includes(needle)));
  const narrowed = Boolean(needle) || show !== 'all';
  const mono = (v: React.ReactNode) => <span className="font-mono">{v}</span>;
  const keyOf = (r: VendorPerformanceRow) => r.vendorId ?? 'none';
  const toggle = (r: VendorPerformanceRow) => setOpen((o) => (o === keyOf(r) ? null : keyOf(r)));

  const columns = [
    { key: 'vendor', header: 'Vendor', render: (r: VendorPerformanceRow) => (
      <button type="button" aria-expanded={open === keyOf(r)} onClick={(e) => { e.stopPropagation(); toggle(r); }} className="inline-flex items-center gap-1" style={{ background: 'none', border: 0, padding: 0, font: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
        {open === keyOf(r) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        <span><span style={{ fontWeight: 500, color: r.vendorId ? 'var(--text-primary)' : 'var(--text-muted)' }}>{r.vendorName}</span>{r.vendorCode ? <span className="font-mono" style={{ color: 'var(--text-dim)', fontSize: 11 }}> · {r.vendorCode}</span> : null}</span>
      </button>
    ) },
    { key: 'departed', header: 'Departed', align: 'right', render: (r: VendorPerformanceRow) => mono(r.departed) },
    { key: 'closed', header: 'Closed', align: 'right', render: (r: VendorPerformanceRow) => <span className="font-mono" style={{ fontWeight: 600 }}>{r.closed}</span> },
    { key: 'fast', header: 'Fast', align: 'right', render: (r: VendorPerformanceRow) => <span className="font-mono" style={{ color: r.fast ? 'var(--success)' : 'var(--text-dim)' }}>{r.fast}</span> },
    { key: 'onTime', header: 'On time', align: 'right', render: (r: VendorPerformanceRow) => mono(r.onTime) },
    { key: 'delayed', header: 'Delayed', align: 'right', render: (r: VendorPerformanceRow) => <span className="font-mono" style={{ color: r.delayed ? 'var(--danger)' : 'var(--text-dim)', fontWeight: r.delayed ? 600 : 400 }}>{r.delayed}</span> },
    { key: 'split', header: 'Mix', render: (r: VendorPerformanceRow) => <Split r={r} /> },
    { key: 'pct', header: 'On time or faster', align: 'right', render: (r: VendorPerformanceRow) => (r.onTimePct === null ? '—' : <span className="font-mono" style={{ fontWeight: 600 }}>{r.onTimePct}%</span>) },
    { key: 'avg', header: 'Avg delay', align: 'right', render: (r: VendorPerformanceRow) => mono(hm(r.avgDelayMinutes)) },
    { key: 'penalty', header: 'Penalty', align: 'right', render: (r: VendorPerformanceRow) => mono(r.penaltyAmount ? inr(r.penaltyAmount) : '—') },
  ];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Vendor Performance"
        breadcrumbs={['Operations', 'Vendor Performance']}
        actions={
          <div className="flex items-center gap-2">
            <button type="button" className="btn-ghost p-2" aria-label="Previous month" onClick={() => setMonth((m) => shiftMonth(m, -1))}><ChevronLeft size={16} /></button>
            <input className="tv-input" style={{ width: 170 }} type="month" aria-label="Month" value={month} max={thisMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} />
            <button type="button" className="btn-ghost p-2" aria-label="Next month" disabled={month >= thisMonth()} onClick={() => setMonth((m) => shiftMonth(m, 1))}><ChevronRight size={16} /></button>
            <button type="button" className="btn-ghost px-3 py-1.5 flex items-center gap-2" style={{ fontSize: 13 }} disabled={!report || report.rows.length === 0} onClick={() => report && downloadCsv(report)}><Download size={14} /> CSV</button>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="grid grid-cols-4 gap-4">
        <StatCard title={`Departed in ${monthName(month)}`} accent="var(--teal)"><span className="font-display" style={{ fontSize: 22, fontWeight: 700 }}>{t?.departed ?? 0}</span></StatCard>
        <StatCard title="Closed" accent="var(--text-primary)">
          <span className="font-display" style={{ fontSize: 22, fontWeight: 700 }}>{t?.closed ?? 0}</span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 8 }}>{t?.fast ?? 0} fast · {t?.onTime ?? 0} on time · {t?.delayed ?? 0} delayed</span>
        </StatCard>
        <StatCard title="On time or faster" accent="var(--success)"><span className="font-display" style={{ fontSize: 22, fontWeight: 700, color: 'var(--success)' }}>{t?.onTimePct == null ? '—' : `${t.onTimePct}%`}</span></StatCard>
        <StatCard title="Average delay" accent="var(--danger)">
          <span className="font-display" style={{ fontSize: 22, fontWeight: 700 }}>{hm(t?.avgDelayMinutes ?? 0)}</span>
          {t?.penaltyAmount ? <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 8 }}>{inr(t.penaltyAmount)} penalty</span> : null}
        </StatCard>
      </div>

      {report && noVendor && t && t.closed > 0 && noVendor.closed / t.closed >= 0.3 && (
        <div className="tv-card-flat" style={{ padding: '10px 14px', fontSize: 13, color: 'var(--text-muted)' }}>
          {noVendor.closed} of {t.closed} closed trips have no vendor on them, so they are listed under “{noVendor.vendorName}”. Add the vendor on those trips to count them for a vendor.
        </div>
      )}

      <div className="flex items-center gap-3 flex-wrap">
        <SearchInput value={q} onChange={setQ} placeholder="Search vendor or code…" width={260} />
        <select className="tv-input" aria-label="Show vendors" value={show} onChange={(e) => setShow(e.target.value as Show)} style={{ minWidth: 200 }}>
          {SHOW.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        {narrowed && <button type="button" className="btn-ghost px-3 py-1.5" style={{ fontSize: 13 }} onClick={() => { setQ(''); setShow('all'); }}>Clear</button>}
        {narrowed && report && <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>Showing {rows.length} of {report.rows.length} vendors</span>}
      </div>

      <DataTable columns={columns} data={rows} loading={loading} onRowClick={toggle}
        renderExpanded={(r: VendorPerformanceRow) => (open === keyOf(r) ? <VendorTrips key={`${keyOf(r)}-${month}`} trips={r.trips ?? []} /> : null)} emptyLabel={narrowed ? 'No vendors match these filters.' : `No trips departed or closed in ${monthName(month)}.`} paginate={false} />

      <div style={{ fontSize: 12, color: 'var(--text-dim)', maxWidth: 760 }}>
        How a closed trip is judged: time taken = closing time − dispatch time (planned start when there is no dispatch time) − halt at touching points, against its TAT.
        Fast = {Math.round((report?.fastMarginMinutes ?? 60) / 60)}h or more under the TAT, On time = within the TAT, Delayed = over the TAT.
        {t && t.notJudged > 0 ? ` ${t.notJudged} closed ${t.notJudged === 1 ? 'trip has' : 'trips have'} no TAT or closing time and ${t.notJudged === 1 ? 'is' : 'are'} not judged.` : ''}
        {' '}Months run on Indian time.
      </div>
    </div>
  );
}
