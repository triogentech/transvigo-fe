import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Plus, Send, Settings } from 'lucide-react';
import { cancelCashEntry, getCashBook, type CashBook, type CashEntry, type CashKind } from '../api/funds.api';
import { errMessage } from '../api/client';
import { invalidatePageCache } from '../hooks/usePageCache';
import { useToast } from '../context/ToastContext';
import { formatINR } from '../lib/utils.js';
import { EntryDialog, StartDialog, METHOD_OPTIONS, today } from '../components/FundDialogs';
import { ColumnFilter, ActiveFilters } from '../components/ColumnFilter';
import { ErrorBanner, LoadingButton, SkeletonTable } from '../components/states';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
import * as UIns from '../components/ui.jsx';
const UI = UIns as unknown as Record<string, any>;
const { PageHeader, DataTable, Modal, Card } = UI as Record<string, React.FC<any>>;

const money = (n: number) => formatINR(n, { paise: !Number.isInteger(n) });
const showDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const showMonth = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const methodName = (m: string | null) => METHOD_OPTIONS.find((o) => o.value === m)?.label ?? '—';
const KINDS: Record<CashKind, string> = { received: 'Received', spent: 'Spent', davender_direct: 'Davender paid direct', card: 'HPCL card' };
const KIND_OPTIONS = Object.entries(KINDS).map(([value, label]) => ({ value, label }));
const NO_FILTERS = { day: '', kind: '', party: '', purpose: '', amount: '', method: '', ref: '', by: '' };
type Filters = typeof NO_FILTERS;

/** Money is added up in paise so that decimals never drift. */
const add = (list: CashEntry[]) => list.reduce((n, e) => n + Math.round(e.amount * 100), 0) / 100;

interface Row { key: string; label: string; davender: number; others: number; spent: number; balance: number | null }

/** One line per day, month or for everything, newest first. The balance is what was left at the end of it. */
function summarise(counted: CashEntry[], by: 'day' | 'month' | 'total', start: CashBook['start']): Row[] {
  const groups = new Map<string, CashEntry[]>();
  for (const e of counted) {
    const key = by === 'day' ? e.date : by === 'month' ? e.date.slice(0, 7) : 'all';
    const g = groups.get(key);
    if (g) g.push(e); else groups.set(key, [e]);
  }
  let paise = start ? Math.round(start.openingBalance * 100) : 0;
  return [...groups.keys()].sort().map((key) => {
    const g = groups.get(key)!;
    // the balance counts only what happened on or after the start date
    const since = start ? g.filter((e) => e.date >= start.openingDate) : [];
    for (const e of since) paise += (e.kind === 'received' ? 1 : -1) * Math.round(e.amount * 100);
    return {
      key,
      label: by === 'day' ? showDate(key) : by === 'month' ? showMonth(key) : 'All dates',
      davender: add(g.filter((e) => e.kind === 'received' && e.fromDavender)),
      others: add(g.filter((e) => e.kind === 'received' && !e.fromDavender)),
      spent: add(g.filter((e) => e.kind === 'spent')),
      balance: since.length ? paise / 100 : null,
    };
  }).reverse();
}

/** The filtered entries as a spreadsheet file. */
function downloadCsv(rows: CashEntry[]) {
  // a leading =, +, - or @ would run as a formula when the file is opened
  const cell = (v: unknown) => `"${String(v ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const lines = [['Date', 'Type', 'From / To', 'Amount', 'Mode', 'Reference', 'Purpose', 'Recorded by', 'Transaction ID', 'Cancelled because'],
    ...rows.map((e) => [e.date, KINDS[e.kind], e.party, e.amount, methodName(e.method), e.bankRef, e.description, e.recordedBy, e.ref, e.cancelled?.reason ?? ''])];
  const url = URL.createObjectURL(new Blob(['\uFEFF' + lines.map((l) => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'rrc-cash-book.csv'; a.click();
  URL.revokeObjectURL(url);
}

/** What RRC received, what it spent and what is left. */
export default function FundAccountPage() {
  const toast = useToast();
  const [book, setBook] = useState<CashBook | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'day' | 'month' | 'total' | 'entries'>('day');
  const [period, setPeriod] = useState({ month: '', from: '', to: '' });
  const [f, setF] = useState<Filters>(NO_FILTERS);
  const [entry, setEntry] = useState<'received' | 'spent' | null>(null);
  const [startOpen, setStartOpen] = useState(false);
  const [cancel, setCancel] = useState<{ entry: CashEntry; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try { setBook(await getCashBook()); } catch (e) { setError(errMessage(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const changed = () => { invalidatePageCache('/api/pages/transactions'); invalidatePageCache('/api/pages/dashboard'); void load(); };

  const entries = book?.entries ?? [];
  const counted = useMemo(() => entries.filter((e) => !e.cancelled && (e.kind === 'received' || e.kind === 'spent')), [book]); // eslint-disable-line react-hooks/exhaustive-deps
  const from = period.month ? `${period.month}-01` : period.from;
  const to = period.month ? `${period.month}-31` : period.to;
  const inPeriod = (e: CashEntry) => (!from || e.date >= from) && (!to || e.date <= to);
  const allRows = useMemo(() => summarise(counted, view === 'entries' ? 'day' : view, book?.start ?? null), [counted, view, book]);
  // the balance runs over the whole history, so the period only chooses which lines are shown
  const rows = view === 'total' ? summarise(counted.filter(inPeriod), 'total', book?.start ?? null) : allRows.filter((r) => (!from || r.key >= from.slice(0, r.key.length)) && (!to || r.key <= to.slice(0, r.key.length)));

  const balanceNow = book?.start ? (summarise(counted, 'total', book.start)[0]?.balance ?? book.start.openingBalance) : null;
  const periodEntries = counted.filter(inPeriod);
  const davender = add(periodEntries.filter((e) => e.kind === 'received' && e.fromDavender));
  const others = add(periodEntries.filter((e) => e.kind === 'received' && !e.fromDavender));
  const spent = add(periodEntries.filter((e) => e.kind === 'spent'));
  const beside = (kind: CashKind) => add(entries.filter((e) => e.kind === kind && !e.cancelled && inPeriod(e)));

  const has = (text: string, part: string) => text.toLowerCase().includes(part.trim().toLowerCase());
  const shown = entries.filter((e) => inPeriod(e) && (!f.day || e.date === f.day) && (!f.kind || e.kind === f.kind) && (!f.method || e.method === f.method)
    && (!f.by || e.recordedBy === f.by) && (!f.amount || e.amount === Number(f.amount.replace(/[₹,\s]/g, '')))
    && has(e.party, f.party) && has(e.description, f.purpose) && has(`${e.bankRef} ${e.ref}`, f.ref)).slice().reverse();
  const names = useMemo(() => [...new Set(entries.map((e) => e.party))].sort(), [book]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: keyof Filters, v: string) => setF((x) => ({ ...x, [k]: v }));
  const filter = (k: keyof Filters, label: string, type: 'text' | 'date' | 'select' = 'text', options?: Array<{ value: string; label: string }>) => (
    <ColumnFilter label={label} type={type} options={options} value={f[k]} onChange={(v: string) => set(k, v || '')} />
  );
  const people = [...new Set(entries.map((e) => e.recordedBy).filter(Boolean))].map((n) => ({ value: n, label: n }));
  const LABELS: Record<keyof Filters, string> = { day: 'Date', kind: 'Type', party: 'From / To', purpose: 'Purpose', amount: 'Amount', method: 'Mode', ref: 'Reference', by: 'Recorded by' };
  const chips = (Object.keys(LABELS) as Array<keyof Filters>).filter((k) => f[k]).map((k) => ({
    key: k, label: LABELS[k], value: k === 'kind' ? KINDS[f[k] as CashKind] : k === 'method' ? methodName(f[k]) : k === 'day' ? showDate(f[k]) : f[k], onRemove: () => set(k, ''),
  }));

  const confirmCancel = async () => {
    if (!cancel) return;
    setBusy(true);
    try {
      await cancelCashEntry(cancel.entry.id, cancel.reason);
      toast.success('Entry cancelled');
      setCancel(null);
      changed();
    } catch (e) { toast.error(errMessage(e)); } finally { setBusy(false); }
  };

  /** A click on a day or month shows its entries. */
  const open = (key: string) => {
    if (key.length === 10) { setF({ ...NO_FILTERS, day: key }); } else { setF(NO_FILTERS); if (key.length === 7) setPeriod({ month: key, from: '', to: '' }); }
    setView('entries');
  };

  const small: React.CSSProperties = { fontSize: 11, color: 'var(--text-dim)' };
  const num = (v: number, color?: string) => <span className="font-mono whitespace-nowrap" style={{ fontSize: 12, color }}>{money(v)}</span>;
  const summaryColumns = [
    { key: 'label', header: view === 'month' ? 'Month' : view === 'total' ? 'Period' : 'Date', render: (r: Row) => <button type="button" className="whitespace-nowrap underline" style={{ fontSize: 12 }} onClick={() => open(r.key)}>{r.label}</button> },
    { key: 'davender', header: 'From Davender Sir', align: 'right', render: (r: Row) => num(r.davender, 'var(--success)') },
    { key: 'others', header: 'From others', align: 'right', render: (r: Row) => num(r.others, 'var(--success)') },
    { key: 'spent', header: 'Spent', align: 'right', render: (r: Row) => num(r.spent, 'var(--danger)') },
    { key: 'diff', header: 'Difference', align: 'right', render: (r: Row) => num(Math.round((r.davender + r.others - r.spent) * 100) / 100) },
    { key: 'balance', header: 'Balance', align: 'right', render: (r: Row) => (r.balance === null ? <span style={small}>—</span> : num(r.balance, r.balance < 0 ? 'var(--danger)' : undefined)) },
  ];

  const entryColumns = [
    { key: 'date', header: 'Date', filter: filter('day', 'Date', 'date'), render: (e: CashEntry) => <span className="whitespace-nowrap" style={{ fontSize: 12 }}>{showDate(e.date)}</span> },
    { key: 'kind', header: 'Type', filter: filter('kind', 'Type', 'select', KIND_OPTIONS), render: (e: CashEntry) => <span className="whitespace-nowrap" style={{ fontSize: 12, fontWeight: 600, color: e.cancelled ? 'var(--text-dim)' : e.kind === 'received' ? 'var(--success)' : e.kind === 'spent' ? 'var(--danger)' : 'var(--text-muted)' }}>{e.cancelled ? 'Cancelled' : KINDS[e.kind]}</span> },
    {
      key: 'party', header: 'From / To', filter: filter('party', 'From / To'),
      render: (e: CashEntry) => (
        <div style={{ fontSize: 12, maxWidth: 220 }}>
          {e.party}
          {e.cancelled && <div style={{ ...small, color: 'var(--danger)' }}>Cancelled by {e.cancelled.by}: {e.cancelled.reason}</div>}
        </div>
      ),
    },
    { key: 'purpose', header: 'Purpose', filter: filter('purpose', 'Purpose'), render: (e: CashEntry) => <div style={{ fontSize: 12, maxWidth: 260 }}>{e.description}</div> },
    { key: 'amount', header: 'Amount', align: 'right', filter: filter('amount', 'Amount'), render: (e: CashEntry) => <span style={{ textDecoration: e.cancelled ? 'line-through' : 'none' }}>{num(e.amount)}</span> },
    { key: 'mode', header: 'Mode', filter: filter('method', 'Mode', 'select', METHOD_OPTIONS), render: (e: CashEntry) => <span style={{ fontSize: 12 }}>{methodName(e.method)}</span> },
    { key: 'ref', header: 'Reference', filter: filter('ref', 'Reference'), render: (e: CashEntry) => <span className="font-mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>{e.bankRef || e.ref.slice(0, 16)}</span> },
    { key: 'by', header: 'Recorded By', filter: filter('by', 'Recorded By', 'select', people), render: (e: CashEntry) => <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{e.recordedBy || '—'}</span> },
    {
      key: 'actions', header: '',
      render: (e: CashEntry) => (
        <div className="flex gap-1 justify-end">
          {e.proofUrl && <a className="btn-ghost px-2 py-1" style={{ fontSize: 11 }} href={e.proofUrl} target="_blank" rel="noopener noreferrer">Proof</a>}
          {book?.manage && !e.cancelled && <button type="button" className="btn-ghost px-2 py-1" style={{ fontSize: 11 }} onClick={() => setCancel({ entry: e, reason: '' })}>Cancel entry</button>}
        </div>
      ),
    },
  ];

  const button = 'flex items-center gap-1.5 px-3 py-1.5';
  const card = (title: string, value: string, note: string, color?: string) => (
    <Card>
      <div className="p-3">
        <div style={{ ...small, textTransform: 'uppercase' }}>{title}</div>
        <div className="font-mono" style={{ fontSize: 19, fontWeight: 700, color: color ?? 'var(--text-primary)' }}>{value}</div>
        <div style={small}>{note}</div>
      </div>
    </Card>
  );
  const inWords = from || to ? 'in these dates' : 'in all';

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="RRC Cash Book" breadcrumbs={['Finance', 'RRC Cash Book']} actions={book && (
        <>
          {book.manage && <button type="button" className={`btn-ghost ${button}`} style={{ fontSize: 13 }} onClick={() => setStartOpen(true)}><Settings size={14} /> Starting balance</button>}
          {book.manage && <button type="button" className={`btn-ghost ${button}`} style={{ fontSize: 13 }} onClick={() => setEntry('received')}><Plus size={14} /> Add money received</button>}
          <button type="button" className={`btn-brand ${button}`} style={{ fontSize: 13 }} onClick={() => setEntry('spent')}><Send size={14} /> Add spend</button>
        </>
      )} />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {!book && !error && <SkeletonTable />}
      {book && (
        <>
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }} data-testid="fund-summary">
            {book.start
              ? card('Balance now', money(balanceNow!), `From ${money(book.start.openingBalance)} on ${showDate(book.start.openingDate)}`, balanceNow! < 0 ? 'var(--danger)' : undefined)
              : card('Balance now', 'Not set', book.manage ? 'Set the starting balance' : 'Ask your admin to set the starting balance')}
            {card('From Davender Sir', money(davender), inWords, 'var(--success)')}
            {card('From others', money(others), inWords, 'var(--success)')}
            {card('Spent', money(spent), inWords, 'var(--danger)')}
            {card('Difference', money(Math.round((davender + others - spent) * 100) / 100), 'received less spent')}
          </div>
          <div style={small}>
            Not part of RRC’s balance: Davender Sir paid others directly {money(beside('davender_direct'))} · HPCL card spending {money(beside('card'))}
            {book.needsFix > 0 && <> · <a href="/transactions" style={{ color: 'var(--danger)' }}>{book.needsFix} entries need fixing and are not counted</a></>}
          </div>

          <div className="flex flex-wrap items-end gap-2" style={{ fontSize: 12 }}>
            <div role="group" aria-label="View" className="flex gap-1">
              {(['day', 'month', 'total', 'entries'] as const).map((v) => (
                <button key={v} type="button" aria-pressed={view === v} className={view === v ? 'btn-brand px-3 py-1.5' : 'btn-ghost px-3 py-1.5'} onClick={() => setView(v)}>
                  {{ day: 'Daily', month: 'Monthly', total: 'Total', entries: 'Entries' }[v]}
                </button>
              ))}
            </div>
            <label>Month<br /><input type="month" className="tv-input" aria-label="Month" value={period.month} onChange={(e) => setPeriod({ month: e.target.value, from: '', to: '' })} /></label>
            <label>From date<br /><input type="date" className="tv-input" aria-label="From date" value={period.from} onChange={(e) => setPeriod({ ...period, from: e.target.value, month: '' })} /></label>
            <label>To date<br /><input type="date" className="tv-input" aria-label="To date" max={today()} value={period.to} onChange={(e) => setPeriod({ ...period, to: e.target.value, month: '' })} /></label>
            {(from || to) && <button type="button" className="btn-ghost px-2 py-1.5" onClick={() => setPeriod({ month: '', from: '', to: '' })}>Clear dates</button>}
            {view === 'entries' && book.manage && <button type="button" className={`btn-ghost ${button}`} style={{ marginLeft: 'auto' }} onClick={() => downloadCsv(shown)}><Download size={13} /> Export</button>}
          </div>

          {view === 'entries' ? (
            <>
              <ActiveFilters chips={chips} onClearAll={() => setF(NO_FILTERS)} />
              <DataTable key="entries" columns={entryColumns} data={shown} pageSize={25} dense emptyLabel={chips.length || from || to ? 'No entries match these filters' : 'No entries yet'} />
            </>
          ) : (
            <DataTable key={view} columns={summaryColumns} data={rows} pageSize={50} emptyLabel="Nothing in these dates" />
          )}
        </>
      )}

      {entry && <EntryDialog type={entry} balance={balanceNow} names={names} onClose={() => setEntry(null)} onSaved={() => { setEntry(null); changed(); }} />}
      {startOpen && book && <StartDialog start={book.start} onClose={() => setStartOpen(false)} onSaved={() => { setStartOpen(false); changed(); }} />}
      {cancel && (
        <Modal open onOpenChange={(o: boolean) => { if (!o) setCancel(null); }} title="Cancel this entry"
          footer={<LoadingButton className="btn-brand px-4 py-1.5" style={{ fontSize: 13 }} loading={busy} disabled={cancel.reason.trim().length < 3} onClick={() => void confirmCancel()}>Cancel entry</LoadingButton>}>
          <div className="flex flex-col gap-2" style={{ fontSize: 13 }}>
            <div>{KINDS[cancel.entry.kind]}: {cancel.entry.party}, {money(cancel.entry.amount)} on {showDate(cancel.entry.date)}. It stays in the history, marked as cancelled, and stops counting.</div>
            <label htmlFor="cancel-reason" style={{ fontSize: 12, color: 'var(--text-muted)' }}>Why is it being cancelled?</label>
            <input id="cancel-reason" className="tv-input w-full" autoFocus maxLength={300} value={cancel.reason} onChange={(e) => setCancel({ ...cancel, reason: e.target.value })} />
          </div>
        </Modal>
      )}
    </div>
  );
}
