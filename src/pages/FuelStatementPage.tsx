import React, { useCallback, useEffect, useState } from 'react';
import { getSelect, type SelectOption } from '../api/select.api';
import { addFuelEntry, addFuelPayment, getFuelStatement, importFuelRows, type FuelStatement, type ImportReport } from '../api/fuel-statement.api';
import { readTab, readWorkbook, type FuelSheet, type Workbook } from '../lib/fuel-excel';
import { useToast } from '../context/ToastContext';
import { errMessage } from '../api/client';
import { formatINR } from '../lib/utils.js';
import { ErrorBanner, LoadingButton } from '../components/states';
import { AsyncSelect } from '../components/AsyncSelect';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
import * as UIns from '../components/ui.jsx';
const UI = UIns as unknown as Record<string, any>;
const PageHeader: React.FC<any> = UI.PageHeader;
const Modal: React.FC<any> = UI.Modal;

const money = (n: number) => formatINR(n, { paise: true });
const dmy = (iso: string) => iso.split('-').reverse().join('/'); // 2026-10-14 -> 14/10/2026, the way the client's sheet writes it
const label = { color: 'var(--text-muted)' } as const;
const th: React.CSSProperties = { textAlign: 'left', padding: '8px 10px', fontSize: 12, fontWeight: 600, color: 'var(--text-dim)', position: 'sticky', top: 0, background: 'var(--bg-surface, #fff)', whiteSpace: 'nowrap' };
const td: React.CSSProperties = { padding: '7px 10px', borderTop: '1px solid var(--border, #e5e7eb)' };
const num: React.CSSProperties = { ...td, textAlign: 'right', fontFamily: 'var(--font-mono)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };

// One figure of the statement. The caption keeps the client's own wording; the plain line under it says what it means.
function Figure({ name, caption, plain, value, litres, tone }: { name: string; caption: string; plain: string; value: number; litres?: boolean; tone?: string }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--text-dim)' }}>{caption}</div>
      <div data-total={name} data-value={value} style={{ fontFamily: 'var(--font-mono)', fontVariantNumeric: 'tabular-nums', fontSize: 24, fontWeight: 700, lineHeight: 1.25, color: tone ?? 'var(--text-primary)' }}>
        {litres ? `${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })} L` : money(value)}
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>{plain}</div>
    </div>
  );
}

const op: React.CSSProperties = { fontSize: 22, color: 'var(--text-dim)', alignSelf: 'center', paddingTop: 14 };

/** The answer first: who owes whom, in a sentence, then the sum that gets there. */
function Verdict({ vendor, data }: { vendor: string; data: FuelStatement }) {
  const owe = data.balance > 0.005, ahead = data.balance < -0.005;
  const tone = owe ? 'var(--warning, #b45309)' : ahead ? 'var(--green-dark, #15803d)' : 'var(--text-primary)';
  const abs = Math.abs(data.balance);
  const text = owe ? `You owe ${vendor}` : ahead ? `${vendor} holds your advance` : 'All settled with';
  return (
    <section className="tv-card" aria-label="Balance" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '18px 22px 14px', borderBottom: '1px solid var(--border, #e5e7eb)' }}>
        <div style={{ fontSize: 14, color: 'var(--text-muted)' }}>{text}{!owe && !ahead ? ` ${vendor}` : ''}</div>
        <div style={{ fontSize: 36, fontWeight: 800, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums', color: tone }}>{owe || ahead ? money(abs) : money(0)}</div>
        <div style={{ fontSize: 13, color: 'var(--text-dim)', maxWidth: '65ch' }}>
          {owe ? 'Fuel taken is more than what you have paid so far.' : ahead ? 'You have paid more than the fuel taken so far, so the vendor owes you this much in fuel.' : 'Fuel taken and payments made are equal.'}
          {data.from ? ` Counted from ${dmy(data.from)}, after an opening balance of ${money(data.openingBalance)}.` : ''}
        </div>
      </div>
      <div className="flex flex-wrap" style={{ gap: '14px 28px', padding: '16px 22px', alignItems: 'flex-start' }}>
        <Figure name="litres" caption="TOTAL LTR" plain="Diesel taken" value={data.totals.litres} litres />
        <Figure name="amount" caption="TOTAL IN AMOUNT" plain="Worth of that fuel" value={data.totals.amount} />
        <span style={op} aria-hidden>−</span>
        <Figure name="paid" caption="TOTAL PAYMENT" plain="Paid to the vendor" value={data.totals.paid} tone="var(--green-dark, #15803d)" />
        <span style={op} aria-hidden>=</span>
        <Figure name="balance" caption="TOTAL BALANCE" plain={owe ? 'Still to pay' : ahead ? 'Paid in advance' : 'Nothing due'} value={data.balance} tone={tone} />
      </div>
    </section>
  );
}

const cardHead = (title: string, note: string) => (
  <div className="flex items-baseline justify-between gap-3" style={{ padding: '12px 14px', borderBottom: '1px solid var(--border, #e5e7eb)' }}>
    <h2 style={{ fontSize: 15, fontWeight: 700 }}>{title}</h2>
    <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>{note}</span>
  </div>
);

export default function FuelStatementPage() {
  const toast = useToast();
  const [stations, setStations] = useState<SelectOption[]>([]);
  const [stationId, setStationId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState<FuelStatement | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [payOpen, setPayOpen] = useState(false);
  const [pay, setPay] = useState({ paidOn: '', amount: '', mode: '', reference: '' });
  const [entryOpen, setEntryOpen] = useState(false);
  const [entry, setEntry] = useState({ date: '', vehicleId: '', vehicleLabel: '', tripId: '', tripLabel: '', litres: '', rate: '', amount: '' });
  const [saving, setSaving] = useState(false);
  const [upOpen, setUpOpen] = useState(false);
  const [book, setBook] = useState<Workbook[]>([]);
  const [tab, setTab] = useState('');
  const [sheet, setSheet] = useState<FuelSheet | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [upError, setUpError] = useState<string | null>(null);

  useEffect(() => { void getSelect('fuel-stations').then(setStations).catch(() => undefined); }, []);

  const load = useCallback(async () => {
    if (!stationId) { setData(null); return; }
    try {
      setError(null);
      setData(await getFuelStatement(stationId, from || undefined, to || undefined));
    } catch (e) {
      setError(errMessage(e));
    }
  }, [stationId, from, to]);
  useEffect(() => { void load(); }, [load]);

  // Read the chosen file in the browser, then ask the server what importing it would do (nothing is saved yet).
  const chooseTab = async (name: string, tabs: Workbook[] = book) => {
    setTab(name); setUpError(null); setSheet(null); setReport(null);
    const found = tabs.find((t) => t.name === name);
    if (!found) return;
    try {
      const parsed = readTab(found.rows);
      setSheet(parsed);
      setReport(parsed.fuel.length ? await importFuelRows(stationId, true, parsed.fuel) : null);
    } catch (e) { setUpError(errMessage(e)); }
  };

  const chooseFile = async (file: File | undefined) => {
    if (!file) return;
    setUpError(null); setSheet(null); setReport(null); setBook([]); setTab('');
    try {
      const tabs = await readWorkbook(file);
      setBook(tabs);
      if (tabs.length === 1) await chooseTab(tabs[0]!.name, tabs);
    } catch (e) { setUpError(errMessage(e)); }
  };

  const runImport = async () => {
    if (!sheet) return;
    setSaving(true);
    try {
      if (sheet.fuel.length) await importFuelRows(stationId, false, sheet.fuel);
      let failed = 0;
      for (const p of sheet.payments) {
        try { await addFuelPayment(stationId, { paidOn: p.paidOn, amount: p.amount, mode: p.mode }); } catch { failed += 1; }
      }
      toast[failed ? 'error' : 'success'](failed ? `Imported, but ${failed} payment(s) could not be saved` : 'Sheet imported');
      setUpOpen(false); setSheet(null); setReport(null); setBook([]); setTab('');
      await load();
    } catch (e) { toast.error(errMessage(e)); } finally { setSaving(false); }
  };

  const savePayment = async () => {
    const amount = Number(pay.amount);
    if (!pay.paidOn) return toast.error('Pick the payment date');
    if (!(amount > 0)) return toast.error('Enter the amount paid');
    setSaving(true);
    try {
      await addFuelPayment(stationId, { paidOn: pay.paidOn, amount, mode: pay.mode || null, reference: pay.reference || null });
      toast.success('Payment saved');
      setPayOpen(false);
      setPay({ paidOn: '', amount: '', mode: '', reference: '' });
      await load();
    } catch (e) { toast.error(errMessage(e)); } finally { setSaving(false); }
  };

  const setEntryField = (k: 'litres' | 'rate' | 'amount', v: string) =>
    setEntry((e) => {
      const next = { ...e, [k]: v };
      if (k !== 'amount') { const a = (Number(next.litres) || 0) * (Number(next.rate) || 0); next.amount = a ? String(Math.round(a * 100) / 100) : ''; }
      return next;
    });

  const saveEntry = async () => {
    const litres = Number(entry.litres), rate = Number(entry.rate), amount = Number(entry.amount);
    if (!entry.date) return toast.error('Pick the date');
    if (!entry.vehicleId) return toast.error('Choose the vehicle');
    if (!(litres > 0) || !(rate > 0)) return toast.error('Enter the litres and the rate');
    setSaving(true);
    try {
      await addFuelEntry({ fuelStationId: stationId, vehicleId: entry.vehicleId, ...(entry.tripId ? { tripId: entry.tripId } : {}), date: entry.date, fuelType: 'diesel', fuelQuantityLtr: litres, rate, amount });
      toast.success('Fuel entry saved');
      setEntryOpen(false);
      setEntry({ date: '', vehicleId: '', vehicleLabel: '', tripId: '', tripLabel: '', litres: '', rate: '', amount: '' });
      await load();
    } catch (e) { toast.error(errMessage(e)); } finally { setSaving(false); }
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Fuel Vendor Statement"
        breadcrumbs={['Operations', 'Fuel Vendor Statement']}
        actions={stationId ? (
          <div className="flex" style={{ gap: 8 }}>
            <button className="btn-brand" onClick={() => { setSheet(null); setReport(null); setUpError(null); setBook([]); setTab(''); setUpOpen(true); }}>Upload sheet</button>
            <button className="btn-brand" onClick={() => setEntryOpen(true)}>+ Add entry</button>
            <button className="btn-brand" onClick={() => setPayOpen(true)}>+ Add payment</button>
          </div>
        ) : undefined}
      />

      <div className="flex gap-3 flex-wrap items-end">
        <div>
          <div className="text-xs mb-1" style={label}>Vendor</div>
          <select className="tv-input" aria-label="Vendor" value={stationId} onChange={(e) => setStationId(e.target.value)} style={{ minWidth: 240 }}>
            <option value="">Choose a vendor</option>
            {stations.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        <div>
          <div className="text-xs mb-1" style={label}>From</div>
          <input type="date" className="tv-input" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <div className="text-xs mb-1" style={label}>To</div>
          <input type="date" className="tv-input" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        {(from || to) && <button className="btn-ghost" onClick={() => { setFrom(''); setTo(''); }}>Clear dates</button>}
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}
      {!stationId && <div className="tv-card" style={{ padding: 28 }}><div style={{ fontSize: 16, fontWeight: 700 }}>Pick a fuel vendor</div><div style={{ color: 'var(--text-dim)', marginTop: 4, maxWidth: '60ch' }}>You will see how much diesel was taken, what was paid, and what is still owed, with every fill and payment listed below.</div></div>}

      {data && (
        <>
          <Verdict vendor={(stations.find((x) => x.value === stationId)?.label ?? 'the vendor').split(' · ')[0]!} data={data} />

          <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 460px), 1fr))', alignItems: 'start' }}>
            <section className="tv-card" style={{ padding: 0, overflow: 'hidden' }}>
              {cardHead('Fuel taken', `${data.fuel.length.toLocaleString('en-IN')} fills · ${data.totals.litres.toLocaleString('en-IN', { maximumFractionDigits: 0 })} L`)}
              <div style={{ maxHeight: 520, overflow: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead><tr>
                    <th style={th}>Date</th><th style={th}>Vehicle no</th><th style={{ ...th, textAlign: 'right' }}>Diesel (ltr)</th>
                    <th style={{ ...th, textAlign: 'right' }}>Rate</th><th style={{ ...th, textAlign: 'right' }}>Amount</th><th style={th}>Trip id</th>
                  </tr></thead>
                  <tbody>
                    {data.fuel.map((f, i) => (
                      <tr key={i} data-row="fuel">
                        <td style={td}>{dmy(f.date)}</td><td style={{ ...td, fontWeight: 600 }}>{f.vehicleNumber || '—'}</td>
                        <td style={num}>{f.litres}</td><td style={num}>{f.rate}</td><td style={{ ...num, fontWeight: 600 }}>{money(f.amount)}</td>
                        <td style={{ ...td, color: 'var(--text-dim)' }}>{f.tripNumber ?? ''}</td>
                      </tr>
                    ))}
                    {data.fuel.length === 0 && <tr><td colSpan={6} style={{ ...td, color: 'var(--text-dim)' }}>No fuel taken in this period.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
            <section className="tv-card" style={{ padding: 0, overflow: 'hidden' }}>
              {cardHead('Payments made', `${data.payments.length.toLocaleString('en-IN')} payments · ${money(data.totals.paid)}`)}
              <div style={{ maxHeight: 520, overflow: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead><tr><th style={th}>Trans date</th><th style={{ ...th, textAlign: 'right' }}>Amount</th><th style={th}>Mode / ref</th></tr></thead>
                  <tbody>
                    {data.payments.map((p, i) => (
                      <tr key={i} data-row="payment">
                        <td style={td}>{dmy(p.paidOn)}</td><td style={{ ...num, fontWeight: 600 }}>{money(p.amount)}</td>
                        <td style={{ ...td, color: 'var(--text-dim)' }}>{[p.mode, p.reference].filter(Boolean).join(' · ')}</td>
                      </tr>
                    ))}
                    {data.payments.length === 0 && <tr><td colSpan={3} style={{ ...td, color: 'var(--text-dim)' }}>No payments in this period.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      )}

      <Modal open={upOpen} onOpenChange={setUpOpen} title="Upload the vendor's sheet" width={640}
        footer={<LoadingButton className="btn-brand" loading={saving} onClick={runImport}>{sheet && (report?.willAdd || sheet.payments.length) ? 'Import' : 'Nothing to import'}</LoadingButton>}>
        <div className="flex flex-col gap-3">
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Choose the Excel file (.xlsx) with DATE, VEHICLE NO, DIESEL QUANTITY, RATE, AMOUNT and, beside it, TRANS DATE and AMOUNT for payments. You will see what it would add before anything is saved.</div>
          <input type="file" aria-label="Sheet file" accept=".xlsx" onChange={(e) => void chooseFile(e.target.files?.[0])} />
          {book.length > 1 && (
            <div>
              <div className="text-xs mb-1" style={label}>Which tab is this vendor's? (a vendor's fuel and its payments may be on separate tabs: import one, then the other)</div>
              <select className="tv-input w-full" aria-label="Sheet tab" value={tab} onChange={(e) => void chooseTab(e.target.value)}>
                <option value="">Choose a tab</option>
                {book.map((t) => <option key={t.name} value={t.name}>{t.name.trim()}</option>)}
              </select>
            </div>
          )}
          {upError && <ErrorBanner message={upError} />}
          {sheet && (
            <div data-report style={{ fontSize: 13 }}>
              <div><b data-report-add>{report?.willAdd ?? 0}</b> fuel entries will be added{report && report.alreadyThere > 0 ? `, of which ${report.alreadyThere} look the same as ones already saved` : ''}.</div>
              <div><b data-report-pay>{sheet.payments.length}</b> payments will be added, {money(sheet.payments.reduce((t, p) => t + p.amount, 0))} in all.</div>
              {report && report.mismatches.length > 0 && <div style={{ marginTop: 8 }}><b>Amount is not litres × rate</b> (added as typed):{report.mismatches.map((m) => <div key={m.rowNo} data-mismatch>Row {m.rowNo}: sheet says {money(m.typed)}, litres × rate is {money(m.expected)}</div>)}</div>}
              {report && report.skipped.length > 0 && <div style={{ marginTop: 8 }}><b>Not added:</b>{report.skipped.slice(0, 50).map((k) => <div key={k.rowNo} data-skipped>Row {k.rowNo}: {k.reason}</div>)}{report.skipped.length > 50 && <div>…and {report.skipped.length - 50} more</div>}</div>}
              {sheet.dateFixes.length > 0 && <div data-datefixes style={{ marginTop: 8 }}><b>{sheet.dateFixes.length} dates were corrected</b> (check them):{sheet.dateFixes.slice(0, 40).map((f) => <div key={f.kind + f.rowNo}>Row {f.rowNo} ({f.kind}): {f.reason === 'swapped' ? `${dmy(f.from)} → ${dmy(f.to)} (day and month were swapped)` : f.reason === 'out-of-order' ? `${dmy(f.from)} is out of order in the sheet, using ${dmy(f.to)} from the row above` : `date "${f.from}" could not be read, using ${dmy(f.to)} from the row above`}</div>)}{sheet.dateFixes.length > 40 && <div>…and {sheet.dateFixes.length - 40} more</div>}</div>}
              {report && report.unknownVehicles.length > 0 && <div data-unknown style={{ marginTop: 8 }}>Add these vehicles first, then upload again: {report.unknownVehicles.join(', ')}</div>}
            </div>
          )}
        </div>
      </Modal>

      <Modal open={payOpen} onOpenChange={setPayOpen} title="Add payment"
        footer={<LoadingButton className="btn-brand" loading={saving} onClick={savePayment}>Save payment</LoadingButton>}>
        <div className="flex flex-col gap-3">
          <div><label className="block text-xs mb-1" style={label}>Payment date</label><input type="date" aria-label="Payment date" className="tv-input w-full" value={pay.paidOn} onChange={(e) => setPay({ ...pay, paidOn: e.target.value })} /></div>
          <div><label className="block text-xs mb-1" style={label}>Amount (₹)</label><input type="number" aria-label="Payment amount" className="tv-input w-full" min="0" step="0.01" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs mb-1" style={label}>Mode (optional)</label><input className="tv-input w-full" placeholder="Bank / cash" value={pay.mode} onChange={(e) => setPay({ ...pay, mode: e.target.value })} /></div>
            <div><label className="block text-xs mb-1" style={label}>Reference (optional)</label><input className="tv-input w-full" placeholder="UTR / cheque no" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></div>
          </div>
        </div>
      </Modal>

      <Modal open={entryOpen} onOpenChange={setEntryOpen} title="Add fuel entry"
        footer={<LoadingButton className="btn-brand" loading={saving} onClick={saveEntry}>Save entry</LoadingButton>}>
        <div className="flex flex-col gap-3">
          <div><label className="block text-xs mb-1" style={label}>Date</label><input type="date" aria-label="Entry date" className="tv-input w-full" value={entry.date} onChange={(e) => setEntry({ ...entry, date: e.target.value })} /></div>
          <div>
            <label className="block text-xs mb-1" style={label}>Vehicle</label>
            <AsyncSelect entity="vehicles" value={entry.vehicleId} valueLabel={entry.vehicleLabel} onChange={(v, o) => setEntry({ ...entry, vehicleId: v, vehicleLabel: o?.label ?? '' })} placeholder="Choose vehicle" emptyLabel="No vehicles found" />
          </div>
          <div>
            <label className="block text-xs mb-1" style={label}>Link to trip (optional)</label>
            <AsyncSelect entity="trips" value={entry.tripId} valueLabel={entry.tripLabel} clearable clearLabel="Not linked to a trip" onChange={(v, o) => setEntry({ ...entry, tripId: v, tripLabel: o?.label ?? '' })} placeholder="Search trip number" emptyLabel="No trips found" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div><label className="block text-xs mb-1" style={label}>Diesel (ltr)</label><input type="number" aria-label="Entry litres" className="tv-input w-full" min="0" step="0.01" value={entry.litres} onChange={(e) => setEntryField('litres', e.target.value)} /></div>
            <div><label className="block text-xs mb-1" style={label}>Rate (₹)</label><input type="number" aria-label="Entry rate" className="tv-input w-full" min="0" step="0.01" value={entry.rate} onChange={(e) => setEntryField('rate', e.target.value)} /></div>
            <div><label className="block text-xs mb-1" style={label}>Amount (₹)</label><input type="number" aria-label="Entry amount" className="tv-input w-full" min="0" step="0.01" value={entry.amount} onChange={(e) => setEntryField('amount', e.target.value)} /></div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
