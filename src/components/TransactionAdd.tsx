import React, { useEffect, useRef, useState } from 'react';
import { checkTransaction, createTransaction, type TransactionCheck } from '../api/transactions.api';
import { errMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import type { SelectOption } from '../api/select.api';
import { LoadingButton } from './states';
import { addFundEntry } from '../api/funds.api';
import { useMyFundAccounts } from '../hooks/useMyFundAccounts';
import { formatINR } from '../lib/utils.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
import * as UIns from './ui.jsx';
const UI = UIns as unknown as Record<string, any>;
const Modal: React.FC<any> = UI.Modal;
const TVSelect: React.FC<any> = UI.TVSelect;

const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const METHODS = [{ value: 'none', label: 'Not recorded' }, { value: 'upi', label: 'UPI' }, { value: 'cash', label: 'Cash' }, { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank Transfer' }, { value: 'wallet', label: 'Wallet' }, { value: 'netbanking', label: 'Netbanking' }];

const blank = () => ({ date: today(), type: 'debit', description: '', amount: '', from: '', to: '', category: '', method: 'none', tripId: '', accountId: '', requestId: crypto.randomUUID() });

interface Props {
  open: boolean; onClose: () => void; onSaved: () => void;
  categories: SelectOption[]; trips: SelectOption[]; fromNames: string[]; toNames: string[];
}

/** Add a transaction: suggests the category and trip from the details, and warns about likely mistakes. */
export function TransactionAdd({ open, onClose, onSaved, categories, trips, fromNames, toNames }: Props) {
  const toast = useToast();
  const [f, setF] = useState(blank);
  const [picked, setPicked] = useState(false); // once the category is chosen by hand, stop suggesting it
  const [check, setCheck] = useState<TransactionCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);
  const { accounts, manage } = useMyFundAccounts(open);
  const set = (k: keyof ReturnType<typeof blank>, v: string) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    const mine = ++latest.current;
    setCheck(null);
    if (!open || !f.description.trim()) return undefined;
    const wait = setTimeout(() => {
      checkTransaction({ description: f.description, to: f.to, date: f.date, ...(Number(f.amount) > 0 ? { amount: Number(f.amount) } : {}) })
        .then((r) => {
          if (mine !== latest.current) return; // only the newest answer counts
          setCheck(r);
          if (!picked && r.category) setF((x) => ({ ...x, category: r.category! }));
        })
        .catch(() => undefined); // suggestions are optional: the entry can still be saved
    }, 400);
    return () => clearTimeout(wait);
  }, [open, f.description, f.to, f.amount, f.date, picked]);

  // only an admin records money coming into an account
  const offered = f.type === 'debit' || manage ? accounts : [];
  const account = offered.find((a) => a.id === f.accountId) ?? null;
  const received = !!account && f.type === 'credit';
  const after = account ? account.balance + (received ? 1 : -1) * (Number(f.amount) || 0) : 0;
  const short = !!account && !received && after < 0;

  const close = () => { setF(blank()); setPicked(false); setCheck(null); onClose(); };

  const save = async (another: boolean) => {
    if (!f.date) return toast.error('Enter the date');
    if (!f.description.trim()) return toast.error('Enter the details');
    if (!(Number(f.amount) > 0)) return toast.error('Enter the amount');
    if (!received && !f.category) return toast.error('Choose a category');
    const party = (received ? f.from : f.to).trim();
    if (account && !party) return toast.error(received ? 'Enter who sent the money' : 'Enter who was paid');
    setBusy(true);
    try {
      if (account) {
        await addFundEntry(account.id, {
          requestId: f.requestId, type: received ? 'received' : 'paid', date: f.date, amount: Number(f.amount), party,
          method: f.method === 'none' ? undefined : f.method, description: f.description.trim(),
          category: received ? undefined : f.category, tripId: f.tripId || null,
        });
      } else await createTransaction({
        type: f.type, txnTowards: f.category, amount: Number(f.amount), description: f.description.trim(),
        method: f.method === 'none' ? undefined : f.method,
        transactionFrom: { account: f.from.trim() }, transactionTo: { account: f.to.trim() },
        tripId: f.tripId || undefined, isTxnAddedManually: true, transactionStatus: 'success', currency: 'INR',
        // today keeps the actual time of entry; an earlier day is filed at noon
        ...(f.date === today() ? {} : { createdAt: `${f.date}T12:00:00+05:30` }),
      } as never);
      toast.success('Transaction added');
      onSaved();
      if (another) {
        // the date, payer and method usually stay the same for a stack of slips
        setF((x) => ({ ...blank(), date: x.date, type: x.type, from: x.from, method: x.method, accountId: x.accountId }));
        setPicked(false); setCheck(null);
      } else close();
    } catch (e) {
      toast.error(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const label: React.CSSProperties = { fontSize: 12, color: 'var(--text-muted)', display: 'block', marginBottom: 4 };
  const trip = check?.trip && check.trip.id !== f.tripId ? check.trip : null;
  const tripOptions = [{ value: 'none', label: 'No trip linked' },
    ...(f.tripId && check?.trip?.id === f.tripId && !trips.some((t) => t.value === f.tripId) ? [{ value: f.tripId, label: check.trip.tripNumber }] : []), ...trips];

  return (
    <Modal open={open} onOpenChange={(o: boolean) => { if (!o) close(); }} title="Add Transaction" width={560}
      footer={
        <>
          <button type="button" className="btn-ghost px-4 py-1.5" style={{ fontSize: 13 }} disabled={busy} onClick={() => void save(true)}>Save and add another</button>
          <LoadingButton className="btn-brand px-4 py-1.5" style={{ fontSize: 13 }} loading={busy} disabled={short} onClick={() => void save(false)}>Save</LoadingButton>
        </>
      }>
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div><label style={label} htmlFor="txn-date">Date</label><input id="txn-date" type="date" className="tv-input w-full" max={today()} value={f.date} onChange={(e) => set('date', e.target.value)} /></div>
          <div><label style={label}>Type</label><TVSelect className="w-full" value={f.type} onValueChange={(v: string) => set('type', v)} options={[{ value: 'debit', label: 'Debit (paid)' }, { value: 'credit', label: 'Credit (received)' }]} /></div>
        </div>
        {!!offered.length && (
          <div>
            <label style={label}>{f.type === 'credit' ? 'Received into account' : 'Paid from account'}</label>
            <TVSelect className="w-full" value={f.accountId || 'none'} onValueChange={(v: string) => set('accountId', v === 'none' ? '' : v)}
              options={[{ value: 'none', label: 'No fund account' }, ...offered.map((a) => ({ value: a.id, label: `${a.name} (${formatINR(a.balance)})` }))]} />
            {account && (
              <div data-testid="txn-account-balance" style={{ fontSize: 12, marginTop: 4, color: short ? 'var(--danger)' : 'var(--text-muted)' }}>
                {short ? `Not enough money: ${formatINR(account.balance)} is available.` : `Balance after this entry: ${formatINR(after)}`}
              </div>
            )}
          </div>
        )}
        <div><label style={label} htmlFor="txn-details">Details</label><input id="txn-details" className="tv-input w-full" autoFocus maxLength={300} placeholder="e.g. 4438 ADV" value={f.description} onChange={(e) => set('description', e.target.value)} /></div>
        {trip && (
          <button type="button" className="btn-ghost px-2 py-1 self-start" style={{ fontSize: 12 }} onClick={() => set('tripId', trip.id)}>Link trip {trip.tripNumber} ({trip.vehicleNumber})</button>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div><label style={label} htmlFor="txn-amount">Amount (₹)</label><input id="txn-amount" type="number" min="0" step="any" className="tv-input w-full font-mono" value={f.amount} onChange={(e) => set('amount', e.target.value)} /></div>
          <div><label style={label}>Category</label><TVSelect className="w-full" placeholder="Select category…" value={f.category} onValueChange={(v: string) => { setPicked(true); set('category', v); }} options={categories} /></div>
          <div><label style={label} htmlFor="txn-from">Transferred by</label><input id="txn-from" className="tv-input w-full" list="txn-from-names" value={account && !received ? account.name : f.from} disabled={!!account && !received} onChange={(e) => set('from', e.target.value)} /></div>
          <div><label style={label} htmlFor="txn-to">Transferred to</label><input id="txn-to" className="tv-input w-full" list="txn-to-names" value={received ? account!.name : f.to} disabled={received} onChange={(e) => set('to', e.target.value)} /></div>
          <div><label style={label}>Payment method</label><TVSelect className="w-full" value={f.method} onValueChange={(v: string) => set('method', v)} options={METHODS} /></div>
          <div><label style={label}>Linked to trip</label><TVSelect className="w-full" value={f.tripId || 'none'} onValueChange={(v: string) => set('tripId', v === 'none' ? '' : v)} options={tripOptions} /></div>
        </div>
        <datalist id="txn-from-names">{fromNames.map((n) => <option key={n} value={n} />)}</datalist>
        <datalist id="txn-to-names">{toNames.map((n) => <option key={n} value={n} />)}</datalist>
        {!!check?.warnings.length && (
          <div role="alert" data-testid="txn-warnings" className="flex flex-col gap-1" style={{ color: 'var(--warning)', fontSize: 12 }}>
            {check.warnings.map((w) => <span key={w}>Check this: {w}</span>)}
          </div>
        )}
      </div>
    </Modal>
  );
}
