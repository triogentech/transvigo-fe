import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Plus, Send, Settings } from 'lucide-react';
import { cancelFundEntry, getFundAccounts, getFundLedger, type FundAccount, type FundAccounts, type FundEntry } from '../api/funds.api';
import { errMessage } from '../api/client';
import { invalidatePageCache } from '../hooks/usePageCache';
import { useToast } from '../context/ToastContext';
import { formatINR } from '../lib/utils.js';
import { AccountDialog, EntryDialog, METHOD_OPTIONS } from '../components/FundDialogs';
import { ColumnFilter, ActiveFilters } from '../components/ColumnFilter';
import { ErrorBanner, LoadingButton, SkeletonTable } from '../components/states';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
import * as UIns from '../components/ui.jsx';
const UI = UIns as unknown as Record<string, any>;
const { PageHeader, DataTable, TVSelect, Modal, Card } = UI as Record<string, React.FC<any>>;

const money = (n: number) => formatINR(n, { paise: !Number.isInteger(n) });
const showDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const methodName = (m: string | null) => METHOD_OPTIONS.find((o) => o.value === m)?.label ?? '—';
const sum = (list: FundEntry[]) => list.reduce((n, e) => n + Math.round(e.amount * 100), 0) / 100;
const NO_FILTERS = { type: '', month: '', from: '', to: '', day: '', name: '', amount: '', balance: '', method: '', ref: '', purpose: '', by: '' };

/** The filtered history as a spreadsheet file. */
function downloadCsv(name: string, rows: FundEntry[]) {
  // a leading =, +, - or @ would run as a formula when the file is opened
  const cell = (v: unknown) => `"${String(v ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const lines = [['Date', 'Type', 'Name', 'Amount', 'Mode', 'Reference', 'Purpose', 'Balance after', 'Recorded by', 'Transaction ID', 'Cancelled because'],
    ...rows.map((e) => [e.date, e.type === 'received' ? 'Received' : 'Paid out', e.party, e.amount, methodName(e.method), e.bankRef, e.description, e.cancelled ? '' : e.balanceAfter, e.recordedBy, e.ref, e.cancelled?.reason ?? ''])];
  const url = URL.createObjectURL(new Blob(['\uFEFF' + lines.map((l) => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url; a.download = `${name}-ledger.csv`; a.click();
  URL.revokeObjectURL(url);
}

/** Money into and out of a fund account: what is left, who was paid, and every entry. */
export default function FundAccountPage() {
  const toast = useToast();
  const [list, setList] = useState<FundAccounts | null>(null);
  const [accountId, setAccountId] = useState('');
  const [data, setData] = useState<{ account: FundAccount; entries: FundEntry[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState(NO_FILTERS);
  const [entry, setEntry] = useState<'received' | 'paid' | null>(null);
  const [settings, setSettings] = useState<'new' | 'edit' | null>(null);
  const [cancel, setCancel] = useState<{ entry: FundEntry; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (wanted?: string) => {
    setError(null);
    try {
      const accounts = await getFundAccounts();
      setList(accounts);
      const id = wanted || accountId || accounts.accounts[0]?.id || '';
      setAccountId(id);
      setData(id ? await getFundLedger(id) : null);
    } catch (e) {
      setError(errMessage(e));
    }
  }, [accountId]);
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const changed = () => { invalidatePageCache('/api/pages/transactions'); invalidatePageCache('/api/pages/dashboard'); void load(); };
  const account = data?.account;
  const set = (k: keyof typeof NO_FILTERS, v: string) => setF((x) => ({ ...x, [k]: v }));

  const from = f.month ? `${f.month}-01` : f.from;
  const to = f.month ? `${f.month}-31` : f.to;
  const inDates = useMemo(() => (data?.entries ?? []).filter((e) => (!from || e.date >= from) && (!to || e.date <= to)), [data, from, to]);
  const has = (text: string, part: string) => text.toLowerCase().includes(part.trim().toLowerCase());
  const same = (value: number, typed: string) => !typed || value === Number(typed.replace(/[₹,\s]/g, ''));
  const shown = inDates.filter((e) => (!f.type || e.type === f.type) && (!f.method || e.method === f.method) && (!f.by || e.recordedBy === f.by)
    && (!f.day || e.date === f.day) && same(e.amount, f.amount) && same(e.balanceAfter, f.balance)
    && has(e.party, f.name) && has(e.description, f.purpose) && has(`${e.bankRef} ${e.ref}`, f.ref)).slice().reverse();

  const live = inDates.filter((e) => !e.cancelled);
  const received = live.filter((e) => e.type === 'received');
  const paid = live.filter((e) => e.type === 'paid');
  const byName = Object.entries(paid.reduce<Record<string, number>>((m, e) => ({ ...m, [e.party]: (m[e.party] ?? 0) + e.amount }), {})).sort((a, b) => b[1] - a[1]);
  const names = [...new Set((data?.entries ?? []).map((e) => e.party))].sort();
  const filtered = JSON.stringify(f) !== JSON.stringify(NO_FILTERS);
  const period = from || to ? 'in these dates' : 'in all';

  const confirmCancel = async () => {
    if (!cancel) return;
    setBusy(true);
    try {
      await cancelFundEntry(cancel.entry.id, cancel.reason);
      toast.success('Entry cancelled');
      setCancel(null);
      changed();
    } catch (e) {
      toast.error(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const filter = (k: keyof typeof NO_FILTERS, label: string, type: 'text' | 'date' | 'select' = 'text', options?: Array<{ value: string; label: string }>) => (
    <ColumnFilter label={label} type={type} options={options} value={f[k]} onChange={(v: string) => set(k, v || '')} />
  );
  const TYPES = [{ value: 'received', label: 'Received' }, { value: 'paid', label: 'Paid out' }];
  const people = [...new Set((data?.entries ?? []).map((e) => e.recordedBy).filter(Boolean))].map((n) => ({ value: n, label: n }));
  const LABELS: Record<string, string> = { day: 'Date', type: 'Type', name: 'From / To', purpose: 'Purpose', amount: 'Amount', balance: 'Balance', method: 'Mode', ref: 'Reference', by: 'Recorded by' };
  const chips = Object.keys(LABELS).filter((k) => f[k as keyof typeof NO_FILTERS]).map((k) => {
    const v = f[k as keyof typeof NO_FILTERS];
    return { key: k, label: LABELS[k]!, value: k === 'type' ? TYPES.find((t) => t.value === v)?.label ?? v : k === 'method' ? methodName(v) : k === 'day' ? showDate(v) : v, onRemove: () => set(k as keyof typeof NO_FILTERS, '') };
  });

  const small: React.CSSProperties = { fontSize: 11, color: 'var(--text-dim)' };
  const columns = [
    { key: 'date', header: 'Date', filter: filter('day', 'Date', 'date'), render: (e: FundEntry) => <span className="whitespace-nowrap" style={{ fontSize: 12 }}>{showDate(e.date)}</span> },
    { key: 'type', header: 'Type', filter: filter('type', 'Type', 'select', TYPES), render: (e: FundEntry) => <span className="whitespace-nowrap" style={{ fontSize: 12, fontWeight: 600, color: e.cancelled ? 'var(--text-dim)' : e.type === 'received' ? 'var(--success)' : 'var(--danger)' }}>{e.cancelled ? 'Cancelled' : e.type === 'received' ? 'Received' : 'Paid out'}</span> },
    {
      key: 'party', header: 'From / To', filter: filter('name', 'From / To'),
      render: (e: FundEntry) => (
        <div style={{ fontSize: 12, maxWidth: 280 }}>
          <div style={{ color: 'var(--text-primary)' }}>{e.party}</div>
          {e.cancelled && <div style={{ ...small, color: 'var(--danger)' }}>Cancelled by {e.cancelled.by}: {e.cancelled.reason}</div>}
        </div>
      ),
    },
    { key: 'purpose', header: 'Purpose', filter: filter('purpose', 'Purpose'), render: (e: FundEntry) => <div style={{ fontSize: 12, maxWidth: 240 }}>{e.description}</div> },
    { key: 'amount', header: 'Amount', align: 'right', filter: filter('amount', 'Amount'), render: (e: FundEntry) => <span className="font-mono whitespace-nowrap" style={{ fontSize: 12, color: e.cancelled ? 'var(--text-dim)' : e.type === 'received' ? 'var(--success)' : 'var(--danger)', textDecoration: e.cancelled ? 'line-through' : 'none' }}>{e.type === 'received' ? '+' : '-'}{money(e.amount)}</span> },
    { key: 'balance', header: 'Balance', align: 'right', filter: filter('balance', 'Balance'), render: (e: FundEntry) => <span className="font-mono whitespace-nowrap" style={{ fontSize: 12, color: e.balanceAfter < 0 ? 'var(--danger)' : 'var(--text-primary)' }}>{e.cancelled ? '—' : money(e.balanceAfter)}</span> },
    { key: 'mode', header: 'Mode', filter: filter('method', 'Mode', 'select', METHOD_OPTIONS), render: (e: FundEntry) => <span style={{ fontSize: 12 }}>{methodName(e.method)}</span> },
    { key: 'ref', header: 'Reference', filter: filter('ref', 'Reference'), render: (e: FundEntry) => <span className="font-mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>{e.bankRef || e.ref.slice(0, 12)}</span> },
    { key: 'by', header: 'Recorded By', filter: filter('by', 'Recorded By', 'select', people), render: (e: FundEntry) => <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{e.recordedBy || '—'}</span> },
    {
      key: 'actions', header: '',
      render: (e: FundEntry) => (
        <div className="flex gap-1 justify-end">
          {e.proofUrl && <a className="btn-ghost px-2 py-1" style={{ fontSize: 11 }} href={e.proofUrl} target="_blank" rel="noopener noreferrer">Proof</a>}
          {list?.manage && !e.cancelled && <button type="button" className="btn-ghost px-2 py-1" style={{ fontSize: 11 }} onClick={() => setCancel({ entry: e, reason: '' })}>Cancel entry</button>}
        </div>
      ),
    },
  ];

  const button = 'flex items-center gap-1.5 px-3 py-1.5';
  const card = (title: string, value: string, note: string, color?: string) => (
    <Card>
      <div className="p-3">
        <div style={{ ...small, textTransform: 'uppercase' }}>{title}</div>
        <div className="font-mono" style={{ fontSize: 20, fontWeight: 700, color: color ?? 'var(--text-primary)' }}>{value}</div>
        <div style={small}>{note}</div>
      </div>
    </Card>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Fund Account" breadcrumbs={['Finance', 'Fund Account']} actions={(
        <>
          {list?.manage && account && <button type="button" className={`btn-ghost ${button}`} style={{ fontSize: 13 }} onClick={() => setSettings('edit')}><Settings size={14} /> Settings</button>}
          {list?.manage && !!list.accounts.length && <button type="button" className={`btn-ghost ${button}`} style={{ fontSize: 13 }} onClick={() => setSettings('new')}><Plus size={14} /> New account</button>}
          {list?.manage && account && <button type="button" className={`btn-ghost ${button}`} style={{ fontSize: 13 }} onClick={() => setEntry('received')}><Plus size={14} /> Add money received</button>}
          {account && <button type="button" className={`btn-brand ${button}`} style={{ fontSize: 13 }} onClick={() => setEntry('paid')}><Send size={14} /> Pay out</button>}
        </>
      )} />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {!list && !error && <SkeletonTable />}
      {list && !list.accounts.length && (
        <Card>
          <div className="p-6 flex flex-col items-start gap-2">
            <strong style={{ fontSize: 15 }}>{list.manage ? 'Set up the first fund account' : 'No account is assigned to you yet'}</strong>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>{list.manage ? 'Enter the balance in the account on the day you start, and choose the cashier.' : 'Ask your admin to add you as its cashier.'}</span>
            {list.manage && <button type="button" className={`btn-brand ${button}`} style={{ fontSize: 13 }} onClick={() => setSettings('new')}><Plus size={14} /> New account</button>}
          </div>
        </Card>
      )}

      {account && (
        <>
          {(list?.accounts.length ?? 0) > 1 && <TVSelect value={accountId} onValueChange={(v: string) => { setF(NO_FILTERS); void load(v); }} options={list!.accounts.map((a) => ({ value: a.id, label: a.name }))} />}
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }} data-testid="fund-summary">
            {card('Available balance', money(account.balance), `${account.name}: started at ${money(account.openingBalance)} on ${showDate(account.openingDate)}`)}
            {card('Money received', money(sum(received)), `${received.length} ${received.length === 1 ? 'entry' : 'entries'} ${period}`, 'var(--success)')}
            {card('Money paid out', money(sum(paid)), `${paid.length} ${paid.length === 1 ? 'entry' : 'entries'} ${period}`, 'var(--danger)')}
          </div>

          <div className="flex flex-wrap items-end gap-2" style={{ fontSize: 12 }}>
            <label>Month<br /><input type="month" className="tv-input" aria-label="Month" value={f.month} onChange={(e) => setF({ ...f, month: e.target.value, from: '', to: '' })} /></label>
            <label>From date<br /><input type="date" className="tv-input" aria-label="From date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value, month: '' })} /></label>
            <label>To date<br /><input type="date" className="tv-input" aria-label="To date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value, month: '' })} /></label>
            {filtered && <button type="button" className="btn-ghost px-2 py-1.5" onClick={() => setF(NO_FILTERS)}>Clear</button>}
            {list?.manage && <button type="button" className={`btn-ghost ${button}`} style={{ marginLeft: 'auto' }} onClick={() => downloadCsv(account.name, shown)}><Download size={13} /> Export</button>}
          </div>

          <ActiveFilters chips={chips} onClearAll={() => setF((x) => ({ ...NO_FILTERS, month: x.month, from: x.from, to: x.to }))} />

          <DataTable columns={columns} data={shown} pageSize={25} dense emptyLabel={filtered ? 'No entries match these filters' : 'No entries yet'} />

          {!!byName.length && (
            <Card>
              <div className="p-3" data-testid="fund-by-name">
                <strong style={{ fontSize: 13 }}>Where the money went ({period})</strong>
                <div className="grid gap-x-6 mt-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
                  {byName.slice(0, 30).map(([name, total]) => (
                    <button type="button" key={name} className="flex justify-between gap-3 py-1 text-left" style={{ fontSize: 12 }} onClick={() => set('name', name)}>
                      <span>{name}</span><span className="font-mono">{money(total)}</span>
                    </button>
                  ))}
                </div>
                {byName.length > 30 && <div style={small}>And {byName.length - 30} more: use Export for the full list.</div>}
              </div>
            </Card>
          )}
        </>
      )}

      {entry && account && <EntryDialog account={account} type={entry} names={names} onClose={() => setEntry(null)} onSaved={() => { setEntry(null); changed(); }} />}
      {settings && list && <AccountDialog account={settings === 'edit' ? list.accounts.find((a) => a.id === accountId) ?? null : null} users={list.users} onClose={() => setSettings(null)} onSaved={(id) => { setSettings(null); void load(id); }} />}
      {cancel && (
        <Modal open onOpenChange={(o: boolean) => { if (!o) setCancel(null); }} title="Cancel this entry"
          footer={<LoadingButton className="btn-brand px-4 py-1.5" style={{ fontSize: 13 }} loading={busy} disabled={cancel.reason.trim().length < 3} onClick={() => void confirmCancel()}>Cancel entry</LoadingButton>}>
          <div className="flex flex-col gap-2" style={{ fontSize: 13 }}>
            <div>{cancel.entry.type === 'received' ? 'Received from' : 'Paid to'} {cancel.entry.party}: {money(cancel.entry.amount)} on {showDate(cancel.entry.date)}. It stays in the history, marked as cancelled, and stops counting.</div>
            <label htmlFor="cancel-reason" style={{ fontSize: 12, color: 'var(--text-muted)' }}>Why is it being cancelled?</label>
            <input id="cancel-reason" className="tv-input w-full" autoFocus maxLength={300} value={cancel.reason} onChange={(e) => setCancel({ ...cancel, reason: e.target.value })} />
          </div>
        </Modal>
      )}
    </div>
  );
}
