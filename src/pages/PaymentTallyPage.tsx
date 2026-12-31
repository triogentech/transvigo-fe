import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '../context/ToastContext';
import { errMessage } from '../api/client';
import { getSelect, type SelectOption } from '../api/select.api';
import { getTripBills, updateTripBill, type TripBillFilters } from '../api/trip-bills.api';
import type { TripBill, TripBillStatus, TripBillSummary } from '../types/api.types';
import { ErrorBanner, LoadingButton } from '../components/states';
import { ColumnFilter, ActiveFilters, rangeLabel } from '../components/ColumnFilter';
import { SearchInput } from '../components/SearchInput';
import { usePermissions } from '../context/PermissionsContext';
import { ExtraCharges } from '../components/ExtraCharges';
import { updateTrip } from '../api/trips.api';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
import * as UIns from '../components/ui.jsx';
const UI = UIns as unknown as Record<string, any>;
const PageHeader: React.FC<any> = UI.PageHeader;
const DataTable: React.FC<any> = UI.DataTable;
const Modal: React.FC<any> = UI.Modal;
const Pill: React.FC<any> = UI.Pill;
const StatCard: React.FC<any> = UI.StatCard;

const inr = (v: number): string => `₹${Number(v).toLocaleString('en-IN')}`;
const day = (v: string | null): string => (v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const isoDay = (v: string | null): string => (v ? new Date(v).toISOString().slice(0, 10) : '');

const STATUS_META: Record<TripBillStatus, { label: string; color: string }> = {
  pending: { label: 'Pending', color: 'var(--danger)' },
  partial: { label: 'Part paid', color: 'var(--warning)' },
  paid: { label: 'Paid', color: 'var(--success)' },
};

interface EditForm {
  invoiceNumber: string; penaltyAmount: string; penaltyRemark: string; transferDate: string;
  rentPaidAmount: string; gstTransferDate: string; gstPaidAmount: string; tdsApplicable: boolean;
}

/** Payment Tally: the bill raised to a company when each trip completes, what it owes and what it has paid. */
export default function PaymentTallyPage() {
  const toast = useToast();
  const { hasPermission } = usePermissions();
  const canEdit = hasPermission('trip-bills', 'canUpdate');
  const canEditFreight = hasPermission('trips', 'canUpdate');
  const [freightDraft, setFreightDraft] = useState<string | null>(null); // null: not being edited
  const [rows, setRows] = useState<TripBill[]>([]);
  const [summary, setSummary] = useState<TripBillSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // most overdue on top unless the reader switches to newest first
  const [filters, setFilters] = useState<TripBillFilters>({ sort: 'overdue' });
  const [companies, setCompanies] = useState<SelectOption[]>([]);
  const [edit, setEdit] = useState<TripBill | null>(null);
  const [form, setForm] = useState<EditForm | null>(null);
  const [saving, setSaving] = useState(false);

  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current; // typing in a filter fires many requests: only the newest one may fill the table
    setLoading(true);
    setError(null);
    try {
      const res = await getTripBills(filters);
      if (mine !== latest.current) return;
      setRows(res.data);
      setSummary(res.summary);
    } catch (e) {
      if (mine === latest.current) setError(errMessage(e));
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }, [filters]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void getSelect('vendors', { status: 'load_provider' }).then(setCompanies).catch(() => undefined); }, []);

  const openEdit = (b: TripBill) => {
    setFreightDraft(null);
    setEdit(b);
    setForm({
      invoiceNumber: b.invoiceNumber, penaltyAmount: String(b.penaltyAmount), penaltyRemark: b.penaltyRemark ?? '',
      transferDate: isoDay(b.transferDate), rentPaidAmount: String(b.rentPaidAmount),
      gstTransferDate: isoDay(b.gstTransferDate), gstPaidAmount: String(b.gstReceived),
      tdsApplicable: b.tdsApplicable,
    });
  };

  const save = async () => {
    if (!edit || !form) return;
    if (!form.invoiceNumber.trim()) return toast.error('Enter the invoice number');
    setSaving(true);
    try {
      await updateTripBill(edit.id, {
        invoiceNumber: form.invoiceNumber.trim(),
        penaltyAmount: Number(form.penaltyAmount) || 0,
        penaltyRemark: form.penaltyRemark.trim() || null,
        transferDate: form.transferDate || null,
        rentPaidAmount: Number(form.rentPaidAmount) || 0,
        gstTransferDate: form.gstTransferDate || null,
        gstPaidAmount: Number(form.gstPaidAmount) || 0,
        tdsApplicable: form.tdsApplicable,
      });
      toast.success(`Bill ${form.invoiceNumber.trim()} updated`);
      setEdit(null);
      await load();
    } catch (e) {
      toast.error(errMessage(e));
    } finally {
      setSaving(false);
    }
  };

  // An extra charge changes the bill's amounts: refresh the open bill, keeping what has been typed in the form.
  const refreshBill = async (bill: TripBill) => {
    try {
      const fresh = (await getTripBills({ invoiceNumber: bill.invoiceNumber })).data.find((b) => b.id === bill.id);
      if (fresh) setEdit((open) => (open?.id === fresh.id ? fresh : open));
      await load();
    } catch (e) {
      toast.error(errMessage(e));
    }
  };

  // The agreed freight lives on the trip; the bill reads it from there.
  const saveFreight = async (bill: TripBill) => {
    const amount = Number(freightDraft);
    if (freightDraft === '' || !Number.isInteger(amount) || amount < 0) return toast.error('Enter the freight in whole rupees');
    setSaving(true);
    try {
      await updateTrip(bill.tripId, { freightTotalAmount: amount });
      toast.success('Freight updated');
      setFreightDraft(null);
      await refreshBill(bill);
    } catch (e) {
      toast.error(errMessage(e));
    } finally {
      setSaving(false);
    }
  };

  // one place to set / clear a filter (an empty value removes it)
  const patch = (o: Partial<Record<keyof TripBillFilters, string | undefined>>) =>
    setFilters((f) => { const n: Record<string, unknown> = { ...f }; for (const [k, v] of Object.entries(o)) { if (v) n[k] = v; else delete n[k]; } return n as TripBillFilters; });
  const PENDING_OPTS = [{ value: '8', label: 'Over 7 days' }, { value: '16', label: 'Over 15 days' }, { value: '31', label: 'Over 30 days' }, { value: '61', label: 'Over 60 days' }];
  const STATUS_OPTS = [{ value: 'pending', label: 'Pending' }, { value: 'partial', label: 'Part paid' }, { value: 'paid', label: 'Paid' }];
  const text = (key: 'invoiceNumber' | 'tripNumber' | 'vehicleNumber', label: string) => (
    <ColumnFilter label={label} type="text" value={filters[key] ?? ''} onChange={(v: string) => patch({ [key]: v })} />
  );
  const days = (from: 'tripStartFrom' | 'tripCloseFrom' | 'transferFrom', to: 'tripStartTo' | 'tripCloseTo' | 'transferTo', label: string) => (
    <ColumnFilter label={label} type="date" value={filters[from] ?? ''} onChange={(d: string) => patch({ [from]: d, [to]: d })} />
  );
  const chips = [
    ...(filters.invoiceNumber ? [{ key: 'inv', label: 'Invoice', value: filters.invoiceNumber, onRemove: () => patch({ invoiceNumber: '' }) }] : []),
    ...(filters.tripNumber ? [{ key: 'trip', label: 'Trip', value: filters.tripNumber, onRemove: () => patch({ tripNumber: '' }) }] : []),
    ...(filters.vehicleNumber ? [{ key: 'veh', label: 'Vehicle', value: filters.vehicleNumber, onRemove: () => patch({ vehicleNumber: '' }) }] : []),
    ...(filters.tripStartFrom || filters.tripStartTo ? [{ key: 'ts', label: 'Trip start', value: rangeLabel({ from: filters.tripStartFrom, to: filters.tripStartTo }), onRemove: () => patch({ tripStartFrom: '', tripStartTo: '' }) }] : []),
    ...(filters.tripCloseFrom || filters.tripCloseTo ? [{ key: 'tc', label: 'Trip close', value: rangeLabel({ from: filters.tripCloseFrom, to: filters.tripCloseTo }), onRemove: () => patch({ tripCloseFrom: '', tripCloseTo: '' }) }] : []),
    ...(filters.transferFrom || filters.transferTo ? [{ key: 'tr', label: 'Transfer date', value: rangeLabel({ from: filters.transferFrom, to: filters.transferTo }), onRemove: () => patch({ transferFrom: '', transferTo: '' }) }] : []),
    ...(filters.loadProviderId ? [{ key: 'ven', label: 'Vendor', value: companies.find((c) => c.value === filters.loadProviderId)?.label ?? 'selected', onRemove: () => patch({ loadProviderId: '' }) }] : []),
    ...(filters.pendingMinDays ? [{ key: 'pd', label: 'Overdue', value: PENDING_OPTS.find((o) => o.value === filters.pendingMinDays)?.label ?? `${filters.pendingMinDays}+ days`, onRemove: () => patch({ pendingMinDays: '' }) }] : []),
    ...(filters.status ? [{ key: 'st', label: 'Payment', value: STATUS_OPTS.find((o) => o.value === filters.status)?.label ?? filters.status, onRemove: () => patch({ status: '' }) }] : []),
  ];

  const mono = (v: React.ReactNode) => <span className="font-mono">{v}</span>;
  const columns = [
    { key: 'invoiceNumber', header: 'Invoice No', filter: text('invoiceNumber', 'Invoice No'), render: (r: TripBill) => <span className="font-mono" style={{ color: 'var(--teal)' }}>{r.invoiceNumber}</span> },
    { key: 'tripNumber', header: 'Trip No', filter: text('tripNumber', 'Trip No'), render: (r: TripBill) => mono(r.tripNumber) },
    { key: 'tripStartDate', header: 'Trip Start', filter: days('tripStartFrom', 'tripStartTo', 'Trip Start'), render: (r: TripBill) => day(r.tripStartDate) },
    { key: 'tripCloseDate', header: 'Trip Close', filter: days('tripCloseFrom', 'tripCloseTo', 'Trip Close'), render: (r: TripBill) => day(r.tripCloseDate) },
    {
      key: 'pendingDays',
      header: (
        <button type="button" aria-pressed={filters.sort === 'overdue'} title={filters.sort === 'overdue' ? 'Longest overdue first. Click for newest first.' : 'Show the longest overdue first'}
          onClick={() => patch({ sort: filters.sort === 'overdue' ? undefined : 'overdue' })}
          style={{ font: 'inherit', textTransform: 'inherit', letterSpacing: 'inherit', background: 'none', border: 0, padding: 0, cursor: 'pointer', color: filters.sort === 'overdue' ? 'var(--teal)' : 'inherit' }}>
          Overdue {filters.sort === 'overdue' ? '↓' : '↕'}
        </button>
      ),
      filter: <ColumnFilter label="Overdue for" type="select" options={PENDING_OPTS} value={filters.pendingMinDays ?? ''} onChange={(v: string) => patch({ pendingMinDays: v })} />,
      render: (r: TripBill) => {
        if (r.pendingDays === null) return <span style={{ color: 'var(--text-dim)' }}>—</span>;
        // waiting longer = louder: quiet up to a week, then warning, then danger
        const color = r.pendingDays > 30 ? 'var(--danger)' : r.pendingDays > 15 ? 'var(--warning)' : r.pendingDays > 7 ? 'var(--text-primary)' : 'var(--text-muted)';
        return <span className="font-mono" style={{ color, fontWeight: r.pendingDays > 15 ? 600 : 400 }} title={`Overdue since the trip ended on ${day(r.tripCloseDate)}`}>{r.pendingDays === 0 ? 'Today' : `${r.pendingDays} ${r.pendingDays === 1 ? 'day' : 'days'}`}</span>;
      },
    },
    { key: 'route', header: 'Route' },
    { key: 'vehicleNumber', header: 'Vehicle', filter: text('vehicleNumber', 'Vehicle'), render: (r: TripBill) => r.vehicleNumber ?? '—' },
    { key: 'vendorName', header: 'Vendor', filter: <ColumnFilter label="Vendor" type="select" options={companies} value={filters.loadProviderId ?? ''} onChange={(v: string) => patch({ loadProviderId: v })} />, render: (r: TripBill) => r.vendorName ?? '—' },
    { key: 'vendorCode', header: 'Vendor Code', render: (r: TripBill) => mono(r.vendorCode ?? '—') },
    { key: 'tds', header: 'TDS', render: (r: TripBill) => (r.tdsApplicable ? <Pill color="var(--accent-teal)">Yes</Pill> : <span style={{ color: 'var(--text-muted)' }}>No</span>) },
    { key: 'freight', header: 'Freight', render: (r: TripBill) => (r.extraCharges ? <span title={`Freight ${inr(r.baseFreight ?? 0)} ${r.extraCharges < 0 ? '− penalty' : '+ extra charges'} ${inr(Math.abs(r.extraCharges))}`}>{mono(inr(r.freight))}<span style={{ color: 'var(--text-dim)', fontSize: 11 }}> {r.extraCharges < 0 ? '−penalty' : '+extra'}</span></span> : mono(inr(r.freight))) },
    { key: 'advance', header: 'Advance', render: (r: TripBill) => mono(inr(r.advance)) },
    { key: 'balance', header: 'Balance', render: (r: TripBill) => mono(inr(r.balance)) },
    { key: 'tdsAmount', header: 'TDS 1%', render: (r: TripBill) => mono(r.tdsApplicable ? `− ${inr(r.tdsAmount)}` : '—') },
    {
      key: 'penalty', header: 'Penalty',
      render: (r: TripBill) => {
        const parts = r.chargePenalties ?? [];
        const total = r.penaltyAmount + parts.reduce((n, v) => n + v, 0);
        if (!total) return '—';
        const note = [parts.length > 1 ? parts.map(inr).join(' + ') : '', parts.length ? 'already off freight' : '', r.penaltyRemark ?? ''].filter(Boolean).join(' · ');
        return <span title={note}>{mono(`− ${inr(total)}`)}{note ? <span style={{ display: 'block', color: 'var(--text-dim)', fontSize: 11 }}>{note.length > 40 ? `${note.slice(0, 40)}…` : note}</span> : null}</span>;
      },
    },
    { key: 'totalToPay', header: 'Total to pay', render: (r: TripBill) => <span className="font-mono" style={{ fontWeight: 600 }}>{inr(r.totalToPay)}</span> },
    { key: 'transferDate', header: 'Transfer Date', filter: days('transferFrom', 'transferTo', 'Transfer Date'), render: (r: TripBill) => day(r.transferDate) },
    { key: 'rentPaidAmount', header: 'Rent Payment', render: (r: TripBill) => mono(inr(r.rentPaidAmount)) },
    { key: 'gstAmount', header: 'GST (separate)', render: (r: TripBill) => (r.gstApplicable ? <span title={`${r.gstRate}% of the freight, received separately`}>{mono(inr(r.gstAmount))}<span style={{ color: 'var(--text-dim)', fontSize: 11 }}> · {r.gstRate}%</span></span> : '—') },
    { key: 'gstTransferDate', header: 'GST Date', render: (r: TripBill) => (r.gstApplicable ? day(r.gstTransferDate) : '—') },
    { key: 'gstReceived', header: 'GST Received', render: (r: TripBill) => (r.gstApplicable ? mono(inr(r.gstReceived)) : '—') },
    { key: 'gstRemaining', header: 'GST Remaining', render: (r: TripBill) => (r.gstApplicable ? <span className="font-mono" style={{ color: r.gstRemaining ? 'var(--danger)' : 'var(--success)' }}>{inr(r.gstRemaining)}</span> : '—') },
    { key: 'amountRemaining', header: 'Remaining', render: (r: TripBill) => <span className="font-mono" style={{ color: r.amountRemaining ? 'var(--danger)' : 'var(--success)' }}>{inr(r.amountRemaining)}</span> },
    { key: 'status', header: 'Status', filter: <ColumnFilter label="Payment" type="select" options={STATUS_OPTS} value={filters.status ?? ''} onChange={(v: string) => patch({ status: v })} />, render: (r: TripBill) => <Pill color={STATUS_META[r.status].color}>{STATUS_META[r.status].label}</Pill> },
    {
      key: 'actions', header: '',
      render: (r: TripBill) => (canEdit ? <button className="btn-ghost" onClick={(e) => { e.stopPropagation(); openEdit(r); }}>Update</button> : null),
    },
  ];

  const set = <K extends keyof EditForm>(k: K, v: EditForm[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  // live preview of the tally while editing
  const preview = edit && form ? (() => {
    const tds = form.tdsApplicable ? Math.round(edit.freight * 0.01) : 0;
    const total = Math.max(0, edit.balance - tds - (Number(form.penaltyAmount) || 0));
    return { tds, total, remaining: Math.max(0, total - (Number(form.rentPaidAmount) || 0)), gstRemaining: Math.max(0, edit.gstAmount - (Number(form.gstPaidAmount) || 0)) };
  })() : null;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Payment Tally" breadcrumbs={['Finance', 'Payment Tally']} />

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="grid grid-cols-5 gap-4">
        <StatCard title="Total billed" accent="var(--teal)"><span className="font-display" style={{ fontSize: 22, fontWeight: 700 }}>{inr(summary?.totalBilled ?? 0)}</span></StatCard>
        <StatCard title="Received" accent="var(--success)"><span className="font-display" style={{ fontSize: 22, fontWeight: 700, color: 'var(--success)' }}>{inr(summary?.totalReceived ?? 0)}</span></StatCard>
        <StatCard title="Remaining to receive" accent="var(--danger)"><span className="font-display" style={{ fontSize: 22, fontWeight: 700, color: (summary?.totalRemaining ?? 0) > 0 ? 'var(--danger)' : 'var(--text-primary)' }}>{inr(summary?.totalRemaining ?? 0)}</span></StatCard>
        <StatCard title="GST to receive (separate)" accent="var(--warning)"><span className="font-display" style={{ fontSize: 22, fontWeight: 700 }}>{inr(summary?.gstRemaining ?? 0)}</span><span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 8 }}>of {inr(summary?.gstBilled ?? 0)}</span></StatCard>
        <StatCard title="Bills" accent="var(--text-primary)">
          <span className="font-display" style={{ fontSize: 22, fontWeight: 700 }}>{summary?.bills ?? 0}</span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 8 }}>{summary?.pending ?? 0} pending · {summary?.partial ?? 0} part · {summary?.paid ?? 0} paid</span>
        </StatCard>
      </div>

      {summary && summary.aging.some((g) => g.bills > 0) && (
        <div className="tv-card-flat" style={{ padding: '12px 16px' }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>Overdue: still to receive, by days since the trip ended</div>
          <div className="grid grid-cols-5 gap-3">
            {summary.aging.map((g, i) => (
              <div key={g.key} style={{ opacity: g.bills ? 1 : 0.45 }}>
                <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>{g.toDays === null ? `${g.fromDays}+ days` : `${g.fromDays}–${g.toDays} days`}</div>
                <div className="font-display" style={{ fontSize: 17, fontWeight: 700, color: g.bills && i >= 3 ? 'var(--danger)' : g.bills && i === 2 ? 'var(--warning)' : 'var(--text-primary)' }}>{inr(g.amount)}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{g.bills} {g.bills === 1 ? 'bill' : 'bills'}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex gap-3 flex-wrap items-center">
        <SearchInput width={320} value={filters.search ?? ''} onChange={(v: string) => patch({ search: v })} placeholder="Search invoice, trip, vehicle or vendor…" />
        <ActiveFilters chips={chips} onClearAll={() => setFilters((f) => ({ sort: f.sort, search: f.search }))} />
      </div>

      <div style={{ overflowX: 'auto' }}>
        <div style={{ minWidth: 2750 }}>
        <DataTable key={filters.sort ?? 'recent'} columns={columns} data={rows} loading={loading} emptyLabel="No bills yet. A bill is raised automatically when a trip is completed." pageSize={12} />
        </div>
      </div>

      <Modal
        open={!!edit}
        onOpenChange={(o: boolean) => { if (!o) setEdit(null); }}
        title={edit ? `Bill ${edit.invoiceNumber}` : 'Bill'}
        footer={canEdit ? <LoadingButton className="btn-brand" loading={saving} onClick={save}>Save</LoadingButton> : undefined}
      >
        {edit && form && preview && (
          <div className="flex flex-col gap-3">
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {edit.tripNumber} · {edit.route} · {edit.vendorName ?? 'No vendor'} {edit.vendorCode ? `(${edit.vendorCode})` : ''} · {edit.vehicleNumber ?? '—'}
            </div>
            <div className="tv-card-flat" style={{ padding: 12, fontSize: 13, display: 'grid', gridTemplateColumns: '1fr auto', rowGap: 4 }}>
              <span>Freight{edit.extraCharges ? <span style={{ color: 'var(--text-dim)' }}> ({inr(edit.baseFreight ?? 0)} {edit.extraCharges < 0 ? '− penalty' : '+ extra charges'} {inr(Math.abs(edit.extraCharges))})</span> : null}</span>
              <span className="font-mono flex items-center gap-2 justify-end">
                {inr(edit.freight)}
                {canEditFreight && freightDraft === null && <button type="button" className="btn-ghost px-1.5 py-0.5" style={{ fontSize: 11 }} onClick={() => setFreightDraft(String(edit.baseFreight ?? edit.freight))}>Edit</button>}
              </span>
              {freightDraft !== null && (
                <div className="flex items-center gap-2" style={{ gridColumn: '1 / -1', margin: '4px 0' }}>
                  <label htmlFor="bill-freight" style={{ fontSize: 12, color: 'var(--text-muted)' }}>Agreed freight (₹)</label>
                  <input id="bill-freight" type="number" min="0" step="1" autoFocus className="tv-input flex-1 font-mono" value={freightDraft} onChange={(e) => setFreightDraft(e.target.value)} />
                  <button type="button" className="btn-brand" disabled={saving} onClick={() => void saveFreight(edit)}>Update freight</button>
                  <button type="button" className="btn-ghost" onClick={() => setFreightDraft(null)}>Cancel</button>
                </div>
              )}
              <span>Advance</span><span className="font-mono">− {inr(edit.advance)}</span>
              <span>Balance</span><span className="font-mono">{inr(edit.balance)}</span>
              <span>TDS 1% on freight</span><span className="font-mono">− {inr(preview.tds)}</span>
              {edit.penaltyAmount > 0 && <><span>Penalty (on payment)</span><span className="font-mono">− {inr(Number(form.penaltyAmount) || 0)}</span></>}
              <span style={{ fontWeight: 600 }}>Total to pay</span><span className="font-mono" style={{ fontWeight: 600 }}>{inr(preview.total)}</span>
              <span>Received</span><span className="font-mono">− {inr(Number(form.rentPaidAmount) || 0)}</span>
              <span style={{ fontWeight: 600, color: preview.remaining ? 'var(--danger)' : 'var(--success)' }}>Freight remaining</span>
              <span className="font-mono" style={{ fontWeight: 600, color: preview.remaining ? 'var(--danger)' : 'var(--success)' }}>{inr(preview.remaining)}</span>
              {edit.gstApplicable && <>
                <span style={{ borderTop: '1px solid var(--border)', paddingTop: 6, marginTop: 4 }}>GST {edit.gstRate}% on freight <span style={{ color: 'var(--text-dim)' }}>(separate payment)</span></span><span className="font-mono" style={{ borderTop: '1px solid var(--border)', paddingTop: 6, marginTop: 4 }}>{inr(edit.gstAmount)}</span>
                <span>GST received</span><span className="font-mono">− {inr(Number(form.gstPaidAmount) || 0)}</span>
                <span style={{ fontWeight: 600, color: preview.gstRemaining ? 'var(--danger)' : 'var(--success)' }}>GST remaining</span>
                <span className="font-mono" style={{ fontWeight: 600, color: preview.gstRemaining ? 'var(--danger)' : 'var(--success)' }}>{inr(preview.gstRemaining)}</span>
              </>}
            </div>
            <ExtraCharges tripId={edit.tripId} baseFreight={edit.baseFreight ?? edit.freight} onChanged={() => void refreshBill(edit)} />
            <Field label="Invoice number"><input className="tv-input w-full font-mono" value={form.invoiceNumber} onChange={(e) => set('invoiceNumber', e.target.value)} /></Field>
            <div className="flex gap-3">
              <Field label="Transfer date"><input className="tv-input w-full" type="date" value={form.transferDate} onChange={(e) => set('transferDate', e.target.value)} /></Field>
              <Field label="Rent payment received (₹)"><input className="tv-input w-full" type="number" min="0" value={form.rentPaidAmount} onChange={(e) => set('rentPaidAmount', e.target.value)} /></Field>
            </div>
            {edit.gstApplicable && (
              <div className="flex gap-3">
                <Field label="GST transfer date"><input className="tv-input w-full" type="date" value={form.gstTransferDate} onChange={(e) => set('gstTransferDate', e.target.value)} /></Field>
                <Field label="GST received (₹)"><input className="tv-input w-full" type="number" min="0" value={form.gstPaidAmount} onChange={(e) => set('gstPaidAmount', e.target.value)} /></Field>
              </div>
            )}
            {edit.penaltyAmount > 0 && (
              <div className="flex gap-3">
              <Field label="Penalty (₹)"><input className="tv-input w-full" type="number" min="0" value={form.penaltyAmount} onChange={(e) => set('penaltyAmount', e.target.value)} /></Field>
              <Field label="Penalty remark"><input className="tv-input w-full" value={form.penaltyRemark} onChange={(e) => set('penaltyRemark', e.target.value)} placeholder="e.g. late delivery" /></Field>
            </div>
            )}
            <div className="flex gap-4 items-center" style={{ fontSize: 13 }}>
              <label><input type="checkbox" checked={form.tdsApplicable} onChange={(e) => set('tdsApplicable', e.target.checked)} /> TDS applies</label>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex-1">
      <label className="block text-xs mb-1" style={{ color: 'var(--text-muted)' }}>{label}</label>
      {children}
    </div>
  );
}
