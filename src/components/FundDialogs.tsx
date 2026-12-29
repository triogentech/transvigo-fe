import React, { useState } from 'react';
import { addFundEntry, addFundProof, saveFundAccount, type FundAccount, type FundAccounts } from '../api/funds.api';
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

/** Record money coming into the account, or a payment out of it. */
export function EntryDialog({ account, type, names, onClose, onSaved }: { account: FundAccount; type: 'received' | 'paid'; names: string[]; onClose: () => void; onSaved: () => void }) {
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
  const after = account.balance + (received ? amount : -amount);
  const short = !received && after < 0;

  const save = async () => {
    setError(null);
    if (!(amount > 0)) return setError('Enter the amount');
    if (!f.party.trim()) return setError(received ? 'Enter who sent the money' : 'Enter who was paid');
    if (!f.description.trim()) return setError('Enter the purpose');
    setBusy(true);
    try {
      const { id } = await addFundEntry(account.id, { ...f, amount, requestId, type });
      // the money entry stands even if the file does not upload
      if (proof) await addFundProof(id, proof).catch((e) => toast.error(`Saved, but the proof did not upload: ${errMessage(e)}`));
      toast.success(received ? 'Money received recorded' : 'Payment recorded');
      onSaved();
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onOpenChange={(o: boolean) => { if (!o) onClose(); }} title={received ? 'Add money received' : 'Pay out'} width={560}
      footer={<LoadingButton className="btn-brand px-4 py-1.5" style={{ fontSize: 13 }} loading={busy} disabled={short} onClick={() => void save()}>Save</LoadingButton>}>
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div><label style={label} htmlFor="fund-date">Date</label><input id="fund-date" type="date" className="tv-input w-full" min={account.openingDate} max={today()} value={f.date} onChange={(e) => set('date', e.target.value)} /></div>
          <div><label style={label} htmlFor="fund-amount">Amount (₹)</label><input id="fund-amount" type="number" min="0" step="any" autoFocus className="tv-input w-full font-mono" value={f.amount} onChange={(e) => set('amount', e.target.value)} /></div>
          <div><label style={label} htmlFor="fund-party">{received ? 'Received from' : 'Paid to'}</label><input id="fund-party" className="tv-input w-full" list="fund-names" maxLength={120} value={f.party} onChange={(e) => set('party', e.target.value)} /></div>
          <div><label style={label}>Payment mode</label><TVSelect className="w-full" value={f.method} onValueChange={(v: string) => set('method', v)} options={METHOD_OPTIONS} /></div>
          <div><label style={label} htmlFor="fund-ref">Reference / UTR number</label><input id="fund-ref" className="tv-input w-full" maxLength={80} value={f.bankRef} onChange={(e) => set('bankRef', e.target.value)} /></div>
          {!received && <div><label style={label}>Category</label><TVSelect className="w-full" value={f.category} onValueChange={(v: string) => set('category', v)} options={CATEGORIES} /></div>}
        </div>
        <div><label style={label} htmlFor="fund-desc">Purpose / remarks</label><input id="fund-desc" className="tv-input w-full" maxLength={300} value={f.description} onChange={(e) => set('description', e.target.value)} /></div>
        <div><label style={label} htmlFor="fund-proof">Proof of payment (optional)</label><input id="fund-proof" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" style={{ fontSize: 12 }} onChange={(e) => setProof(e.target.files?.[0] ?? null)} /></div>
        <datalist id="fund-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
        <div data-testid="fund-after" style={{ fontSize: 12, color: short ? 'var(--danger)' : 'var(--text-muted)' }}>
          {short ? `Not enough money: ${formatINR(account.balance)} is available, ${formatINR(-after)} short.` : `Balance: ${formatINR(account.balance)} now, ${formatINR(after)} after this entry.`}
        </div>
        {error && <div role="alert" style={{ fontSize: 12, color: 'var(--danger)' }}>{error}</div>}
      </div>
    </Modal>
  );
}

/** Create an account, or change its opening balance and cashiers. */
export function AccountDialog({ account, users, onClose, onSaved }: { account: FundAccount | null; users: FundAccounts['users']; onClose: () => void; onSaved: (id: string) => void }) {
  const toast = useToast();
  const [f, setF] = useState({ name: account?.name ?? 'Road Raman Carriers - Main Account', openingBalance: account ? String(account.openingBalance) : '', openingDate: account?.openingDate ?? today() });
  const [cashiers, setCashiers] = useState<string[]>(account?.cashierIds ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    if (f.openingBalance === '') return setError('Enter the balance on the opening date (0 if empty)');
    setBusy(true);
    try {
      const { id } = await saveFundAccount(account?.id ?? null, { ...f, openingBalance: Number(f.openingBalance), cashierIds: cashiers });
      toast.success('Account saved');
      onSaved(id);
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onOpenChange={(o: boolean) => { if (!o) onClose(); }} title={account ? 'Account settings' : 'New account'}
      footer={<LoadingButton className="btn-brand px-4 py-1.5" style={{ fontSize: 13 }} loading={busy} onClick={() => void save()}>Save account</LoadingButton>}>
      <div className="flex flex-col gap-3">
        <div><label style={label} htmlFor="acc-name">Account name</label><input id="acc-name" className="tv-input w-full" maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label style={label} htmlFor="acc-date">Start date</label><input id="acc-date" type="date" className="tv-input w-full" max={today()} value={f.openingDate} onChange={(e) => setF({ ...f, openingDate: e.target.value })} /></div>
          <div><label style={label} htmlFor="acc-opening">Balance at the start of that day (₹)</label><input id="acc-opening" type="number" min="0" step="any" className="tv-input w-full font-mono" value={f.openingBalance} onChange={(e) => setF({ ...f, openingBalance: e.target.value })} /></div>
        </div>
        <fieldset>
          <legend style={label}>Cashiers (they can see this account and pay from it)</legend>
          <div className="flex flex-col gap-1 overflow-auto" style={{ maxHeight: 180 }}>
            {users.map((u) => (
              <label key={u.id} className="flex items-center gap-2" style={{ fontSize: 13 }}>
                <input type="checkbox" checked={cashiers.includes(u.id)} onChange={(e) => setCashiers((c) => (e.target.checked ? [...c, u.id] : c.filter((x) => x !== u.id)))} />
                {u.username} <span style={{ color: 'var(--text-dim)', fontSize: 11 }}>{u.role}</span>
              </label>
            ))}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 4 }}>A cashier needs the Cashier role (set on the Users page) to open the Fund Account page.</div>
        </fieldset>
        {error && <div role="alert" style={{ fontSize: 12, color: 'var(--danger)' }}>{error}</div>}
      </div>
    </Modal>
  );
}
