import React, { useState } from 'react';
import { Download } from 'lucide-react';
import readXlsxFile from 'read-excel-file/browser';
import { importTransactions, type TransactionImportReport } from '../api/transactions.api';
import { errMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import { parseTxnRows, splitCsv, splitPasted, type TxnRowIn } from '../lib/txn-sheet-parse';
import { formatINR } from '../lib/utils.js';
import { LoadingButton } from './states';
import { useMyFundAccounts } from '../hooks/useMyFundAccounts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
import * as UIns from './ui.jsx';
const Modal: React.FC<any> = (UIns as unknown as Record<string, any>).Modal;

/** A blank sheet with just the headings (no example row, so nothing made-up can be imported). Opens in Excel. */
function downloadTemplate() {
  const url = URL.createObjectURL(new Blob(['\uFEFFDATE,PARTICULAR,AMOUNT,TRANSFERRED BY,TRANSFERRED TO\r\n'], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'transactions-template.csv'; a.click();
  URL.revokeObjectURL(url);
}

/** How a sheet is likely to write an account: its name, and the initials of a long one ("Road Raman Carriers" → RRC). */
function sheetNames(accountName: string): string {
  const base = accountName.split(' - ')[0]!.trim();
  const words = base.split(/\s+/);
  return words.length > 2 ? `${words.map((w) => w[0]).join('').toUpperCase()}, ${base}` : base;
}

/** Upload or paste the payment sheet, see what it would add, then import. */
export function TransactionUpload({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [tabs, setTabs] = useState<{ name: string; rows: unknown[][] }[]>([]);
  const [tab, setTab] = useState('');
  const [pasted, setPasted] = useState('');
  const [rows, setRows] = useState<TxnRowIn[]>([]);
  const [report, setReport] = useState<TransactionImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { accounts } = useMyFundAccounts(open);
  const [accountId, setAccountId] = useState('');
  const [names, setNames] = useState('');
  const chosen = () => (accountId ? { accountId, accountNames: names.split(',').map((n) => n.trim()).filter(Boolean) } : undefined);

  const reset = () => { setTabs([]); setTab(''); setPasted(''); setRows([]); setReport(null); setError(null); setAccountId(''); setNames(''); };
  const close = () => { reset(); onClose(); };

  // Ask the server what importing these rows would do; nothing is saved yet.
  const preview = async (cells: unknown[][]) => {
    setError(null); setReport(null); setRows([]); setBusy(true);
    try {
      const parsed = parseTxnRows(cells);
      if (!parsed.length) throw new Error('No rows under the header.');
      setRows(parsed);
      setReport(await importTransactions(true, parsed, chosen()));
    } catch (e) { setError(errMessage(e)); } finally { setBusy(false); }
  };

  const chooseFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null); setReport(null); setTabs([]);
    try {
      const found: { name: string; rows: unknown[][] }[] = /\.csv$/i.test(file.name)
        ? [{ name: file.name, rows: splitCsv(await file.text()) }]
        : (await readXlsxFile(file)).map((s) => ({ name: s.sheet, rows: s.data as unknown[][] }));
      setTabs(found);
      setTab(found[0]?.name ?? '');
      if (found[0]) await preview(found[0].rows);
    } catch (e) { setError(errMessage(e)); }
  };

  const run = async () => {
    setBusy(true);
    try {
      const done = await importTransactions(false, rows, chosen());
      toast.success(`${done.willAdd} transactions added`);
      close();
      onDone();
    } catch (e) { setError(errMessage(e)); } finally { setBusy(false); }
  };

  // the preview depends on the account, so a change asks for it again
  const recheck = async (next: { accountId: string; names: string }) => {
    setAccountId(next.accountId); setNames(next.names);
    if (!rows.length) return;
    setError(null); setReport(null); setBusy(true);
    try {
      const account = next.accountId ? { accountId: next.accountId, accountNames: next.names.split(',').map((n) => n.trim()).filter(Boolean) } : undefined;
      setReport(await importTransactions(true, rows, account));
    } catch (e) { setError(errMessage(e)); } finally { setBusy(false); }
  };

  const muted = { color: 'var(--text-muted)', fontSize: 12 };
  return (
    <Modal open={open} onOpenChange={(o: boolean) => { if (!o) close(); }} title="Bulk upload transactions" width={620}
      footer={<LoadingButton className="btn-brand px-4 py-1.5" style={{ fontSize: 13 }} loading={busy} disabled={!report?.willAdd || !!report.account?.shortBy} onClick={run}>{report?.willAdd ? `Import ${report.willAdd}` : 'Nothing to import'}</LoadingButton>}>
      <div className="flex flex-col gap-3" style={{ fontSize: 13 }}>
        <div style={muted}>Excel (.xlsx) or CSV file. Columns needed: DATE, PARTICULAR, AMOUNT, TRANSFERRED BY, TRANSFERRED TO. Dates as day/month/year. You will see what it would add before anything is saved.</div>
        <button type="button" className="btn-ghost px-3 py-1.5 self-start flex items-center gap-1.5" style={{ fontSize: 12 }} onClick={downloadTemplate}><Download size={13} /> Download template</button>
        {!!accounts.length && (
          <div className="flex flex-col gap-2">
            <label style={muted}>Paid from account{' '}
              <select className="tv-input" aria-label="Paid from account" value={accountId} onChange={(e) => { const a = accounts.find((x) => x.id === e.target.value); void recheck({ accountId: e.target.value, names: a ? sheetNames(a.name) : '' }); }}>
                <option value="">No fund account</option>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
            {accountId && (
              <label style={muted}>How your sheet writes this account (separate with commas){' '}
                <input className="tv-input w-full" aria-label="Names in the sheet" value={names} onChange={(e) => setNames(e.target.value)} onBlur={() => void recheck({ accountId, names })} />
              </label>
            )}
          </div>
        )}
        <input type="file" aria-label="Transaction sheet file" accept=".xlsx,.csv" onClick={(e) => { e.currentTarget.value = ''; }} onChange={(e) => void chooseFile(e.target.files?.[0])} />
        {tabs.length > 1 && (
          <label style={muted}>Sheet tab{' '}
            <select className="tv-input" value={tab} onChange={(e) => { setTab(e.target.value); const t = tabs.find((x) => x.name === e.target.value); if (t) void preview(t.rows); }}>
              {tabs.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
            </select>
          </label>
        )}
        <label style={muted} htmlFor="txn-paste">Or copy the rows from Excel or Google Sheets, with the header, and paste them here</label>
        <textarea id="txn-paste" className="tv-input font-mono" rows={4} style={{ fontSize: 11 }} value={pasted} onChange={(e) => setPasted(e.target.value)} />
        <button type="button" className="btn-ghost px-3 py-1.5 self-start" style={{ fontSize: 12 }} disabled={!pasted.trim() || busy} onClick={() => { setTabs([]); void preview(splitPasted(pasted)); }}>Check pasted rows</button>

        {error && <div role="alert" style={{ color: 'var(--danger)' }}>{error}</div>}
        {report && (
          <div className="tv-card-flat flex flex-col gap-1" style={{ padding: 12 }} data-testid="txn-report">
            <div><b>{report.willAdd}</b> to add{report.alreadyThere > 0 && <> · <b>{report.alreadyThere}</b> already saved, skipped</>}</div>
            <div>Spending {formatINR(report.spent)} · Moved money (office cash, card top-ups) {formatINR(report.moved)}, not counted as spending</div>
            {report.account && (
              <div data-testid="txn-ledger" style={{ marginTop: 6 }}>
                <b>{report.account.name}:</b> {report.account.paidCount} payments ({formatINR(report.account.paid)}), {report.account.receivedCount} received ({formatINR(report.account.received)}). Balance {formatINR(report.account.balanceNow)} now, {formatINR(report.account.balanceAfter)} after.
                <div style={muted}>Other rows, and rows from before the account’s start date, are saved as ordinary transactions.</div>
                {report.account.shortBy > 0 && <div style={{ color: 'var(--danger)' }}>Not enough money in the account: {formatINR(report.account.shortBy)} short. Nothing can be imported until this is fixed.</div>}
              </div>
            )}
            {report.flagged.length > 0 && (
              <div style={{ color: 'var(--danger)', marginTop: 6 }}>
                <b>{report.flagged.length} will be marked “Needs fix”</b>
                <div style={{ maxHeight: 140, overflowY: 'auto', fontSize: 12 }}>
                  {report.flagged.map((f) => <div key={f.row}>Row {f.row}: {f.particular} ({formatINR(f.amount)}) · {f.reason}</div>)}
                </div>
              </div>
            )}
            {report.skipped.length > 0 && (
              <div style={{ marginTop: 6 }}>
                <b>{report.skipped.length} cannot be added</b>
                <div style={{ maxHeight: 100, overflowY: 'auto', ...muted }}>{report.skipped.map((s) => <div key={s.row}>Row {s.row}: {s.reason}</div>)}</div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
