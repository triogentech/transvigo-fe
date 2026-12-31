import React, { useState } from 'react';
import { addCashEntry, addCashProof, saveCashStart, type CashStart } from '../api/funds.api';
import { errMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import { formatINR } from '../lib/utils.js';
import { LoadingButton } from './states';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
import * as UIns from './ui.jsx';
const UI = UIns as unknown as Record<string, any>;
const Modal: React.FC<any> = UI.Modal;
const TVSelect: React.FC<any> = UI.TVSelect;

export const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
export const METHOD_OPTIONS = [{ value: 'bank_transfer', label: 'Bank Transfer' }, { value: 'upi', label: 'UPI' }, { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' }, { value: 'netbanking', label: 'Netbanking' }, { value: 'wallet', label: 'Wallet' }];
const CATEGORIES = ['driver_advance', 'extra_advance', 'fuel', 'toll_tax', 'salary', 'incentives', 'maintenance', 'food', 'challan', 'other']
  .map((c) => ({ value: c, label: c.replace(/_/g, ' ') }));

const label: React.CSSProperties = { fontSize: 12, color: 'var(--text-muted)', display: 'block', marginBottom: 4 };

/** Record money coming to RRC, or money RRC spent. It is saved as an ordinary transaction. */
export function EntryDialog({ type, balance, names, onClose, onSaved }: { type: 'received' | 'spent'; balance: number | null; names: string[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const received = type === 'received';
  // one id for this form: pressing Save twice, or a retry, cannot record the money twice
  const [requestId] = useState(() => crypto.randomUUID());
  const [f, setF] = useState({ date: today(), amount: '', party: '', method: 'bank_transfer', bankRef: '', description: '', category: 'other' });
  const [proof, setProof] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const amount = Number(f.amount) || 0;
  const after = balance === null ? null : balance + (received ? amount : -amount);

  const save = async () => {
    setError(null);
    if (!(amount > 0)) return setError('Enter the amount');
    if (!f.party.trim()) return setError(received ? 'Enter who sent the money' : 'Enter who was paid');
    if (!f.description.trim()) return setError('Enter the purpose');
    setBusy(true);
    try {
      const { id } = await addCashEntry({ ...f, amount, requestId, type });
      // the money entry stands even if the file does not upload
      if (proof) await addCashProof(id, proof).catch((e) => toast.error(`Saved, but the proof did not upload: ${errMessage(e)}`));
      toast.success(received ? 'Money received recorded' : 'Spending recorded');
      onSaved();
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onOpenChange={(o: boolean) => { if (!o) onClose(); }} title={received ? 'Add money received' : 'Add spend'} width={560}
      footer={<LoadingButton className="btn-brand px-4 py-1.5" style={{ fontSize: 13 }} loading={busy} onClick={() => void save()}>Save</LoadingButton>}>
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div><label style={label} htmlFor="fund-date">Date</label><input id="fund-date" type="date" className="tv-input w-full" max={today()} value={f.date} onChange={(e) => set('date', e.target.value)} /></div>
          <div><label style={label} htmlFor="fund-amount">Amount (₹)</label><input id="fund-amount" type="number" min="0" step="any" autoFocus className="tv-input w-full font-mono" value={f.amount} onChange={(e) => set('amount', e.target.value)} /></div>
          <div><label style={label} htmlFor="fund-party">{received ? 'Received from' : 'Paid to'}</label><input id="fund-party" className="tv-input w-full" list="fund-names" maxLength={120} value={f.party} onChange={(e) => set('party', e.target.value)} /></div>
          <div><label style={label}>Payment mode</label><TVSelect className="w-full" value={f.method} onValueChange={(v: string) => set('method', v)} options={METHOD_OPTIONS} /></div>
          <div><label style={label} htmlFor="fund-ref">Reference / UTR number</label><input id="fund-ref" className="tv-input w-full" maxLength={80} value={f.bankRef} onChange={(e) => set('bankRef', e.target.value)} /></div>
          {!received && <div><label style={label}>Category</label><TVSelect className="w-full" value={f.category} onValueChange={(v: string) => set('category', v)} options={CATEGORIES} /></div>}
        </div>
        <div><label style={label} htmlFor="fund-desc">Purpose / remarks</label><input id="fund-desc" className="tv-input w-full" maxLength={300} value={f.description} onChange={(e) => set('description', e.target.value)} /></div>
        <div><label style={label} htmlFor="fund-proof">Proof of payment (optional)</label><input id="fund-proof" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" style={{ fontSize: 12 }} onChange={(e) => setProof(e.target.files?.[0] ?? null)} /></div>
        <datalist id="fund-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
        {after !== null && (
          <div data-testid="fund-after" style={{ fontSize: 12, color: after < 0 ? 'var(--warning)' : 'var(--text-muted)' }}>
            {after < 0 ? `This takes the balance below zero (${formatINR(after)}). Check whether a top-up is still to be entered.` : `Balance after this entry: ${formatINR(after)}`}
          </div>
        )}
        {error && <div role="alert" style={{ fontSize: 12, color: 'var(--danger)' }}>{error}</div>}
      </div>
    </Modal>
  );
}

/** The real balance on a chosen day: the cash book counts from there. */
export function StartDialog({ start, onClose, onSaved }: { start: CashStart | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ openingBalance: start ? String(start.openingBalance) : '', openingDate: start?.openingDate ?? today() });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    if (f.openingBalance === '') return setError('Enter the balance (0 if there was none)');
    setBusy(true);
    try {
      await saveCashStart({ openingBalance: Number(f.openingBalance), openingDate: f.openingDate });
      toast.success('Starting balance saved');
      onSaved();
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onOpenChange={(o: boolean) => { if (!o) onClose(); }} title="Starting balance"
      footer={<LoadingButton className="btn-brand px-4 py-1.5" style={{ fontSize: 13 }} loading={busy} onClick={() => void save()}>Save</LoadingButton>}>
      <div className="flex flex-col gap-3">
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>What RRC actually had at the start of a day. The balance is counted from that day.</div>
        <div className="grid grid-cols-2 gap-3">
          <div><label style={label} htmlFor="start-date">Date</label><input id="start-date" type="date" className="tv-input w-full" max={today()} value={f.openingDate} onChange={(e) => setF({ ...f, openingDate: e.target.value })} /></div>
          <div><label style={label} htmlFor="start-balance">Balance at the start of that day (₹)</label><input id="start-balance" type="number" min="0" step="any" className="tv-input w-full font-mono" value={f.openingBalance} onChange={(e) => setF({ ...f, openingBalance: e.target.value })} /></div>
        </div>
        {error && <div role="alert" style={{ fontSize: 12, color: 'var(--danger)' }}>{error}</div>}
      </div>
    </Modal>
  );
}
