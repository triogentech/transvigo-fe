// API CALLS: 1 (GET /api/pages/transactions) + lazy detail + mutations
// ── SECTION: Transactions Page ──
import React, { useState, useMemo } from 'react';
import {
  PenLine,
  Filter, Plus, Flag, Upload,
} from 'lucide-react';
import {
  Card, PageHeader, DataTable, Modal, TVSelect,
  Popover, Pill,
} from '../components/ui.jsx';
import { ErrorBanner, LoadingButton } from '../components/states.tsx';
import { SearchInput } from '../components/SearchInput';
import { ColumnFilter, ActiveFilters, rangeLabel } from '../components/ColumnFilter';
import { cx } from '../lib/utils.js';
import { formatINR } from '../lib/utils.js';
import { useTransactionsPage } from '../hooks/pages/useTransactionsPage';
import { TransactionUpload } from '../components/TransactionUpload';
import { TransactionAdd } from '../components/TransactionAdd';
import { invalidatePageCache } from '../hooks/usePageCache';
import { useTransactionsActions } from '../hooks/actions/useTransactionsActions';
import { useToast } from '../context/ToastContext';
import { usePermissions } from '../context/PermissionsContext';
import { errMessage } from '../api/client.ts';

// ── Category color map — keys match API txnTowards (underscore) ──
const CAT_COLOR = {
  'fuel':           { bg: '#F0F9FF', text: '#0369A1', border: '#BAE6FD' },
  'driver_advance': { bg: '#F5F3FF', text: '#6D28D9', border: '#DDD6FE' },
  'extra_advance':  { bg: '#FAF5FF', text: '#7C3AED', border: '#E9D5FF' },
  'incentives':     { bg: '#F0FDF4', text: '#166534', border: '#BBF7D0' },
  'food':           { bg: '#FFFBEB', text: '#92400E', border: '#FDE68A' },
  'challan':        { bg: '#FFF1F2', text: '#9F1239', border: '#FECDD3' },
  'maintenance':    { bg: '#F8FAFC', text: '#475569', border: '#CBD5E1' },
  'salary':         { bg: '#EEF2FF', text: '#3730A3', border: '#C7D2FE' },
  'toll_tax':       { bg: '#FFF7ED', text: '#9A3412', border: '#FED7AA' },
  'cash_transfer':  { bg: '#F1F5F9', text: '#334155', border: '#CBD5E1' },
  'card_topup':     { bg: '#ECFEFF', text: '#155E75', border: '#A5F3FC' },
  'other':          { bg: '#F8FAFC', text: '#475569', border: '#CBD5E1' },
};

// ── All txnTowards values ──
const TXN_TOWARDS_OPTIONS = [
  'fuel', 'driver_advance', 'extra_advance', 'incentives', 'food', 'challan', 'maintenance',
  'salary', 'toll_tax', 'cash_transfer', 'card_topup', 'other',
];

// The calendar day in India, as YYYY-MM-DD.
const istDay = (v) => new Date(new Date(v).getTime() + 330 * 60_000).toISOString().slice(0, 10);

// ── Input style helper ──
const inputStyle = {
  background: 'var(--navy-base)',
  border: '1px solid var(--border)',
  borderRadius: 4,
  padding: '8px 12px',
  color: 'var(--text-primary)',
  fontSize: 13,
  outline: 'none',
  width: '100%',
};

const labelStyle = {
  fontSize: 11,
  color: 'var(--text-dim)',
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
  marginBottom: 4,
  display: 'block',
};

export default function Transactions() {
  const toast = useToast();

  const {
    transactions, meta, summary, filterOptions, loading, error, filters, setFilters, refetch,
  } = useTransactionsPage();

  const { updateTransaction } = useTransactionsActions();
  const { hasPermission } = usePermissions();
  const canEdit = hasPermission('transactions', 'canUpdate');
  const canCreate = hasPermission('transactions', 'canCreate');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [fix, setFix] = useState(null); // the flagged row being corrected
  const flaggedCount = summary?.flaggedCount ?? 0;

  async function saveFix() {
    const amount = Number(fix.amount);
    if (!(amount > 0)) return toast.error('Enter the amount');
    if (!fix.date) return toast.error('Enter the date');
    if (!fix.description.trim()) return toast.error('Enter the details');
    setSubmitting(true);
    try {
      await updateTransaction(fix.id, {
        amount,
        description: fix.description.trim(),
        txnTowards: fix.txnTowards,
        transactionFrom: { ...fix.fromObj, account: fix.from.trim() },
        transactionTo: { ...fix.toObj, account: fix.to.trim() },
        tripId: fix.tripId || null,
        // an unchanged date keeps its original time
        ...(fix.date !== fix.wasDate ? { createdAt: `${fix.date}T12:00:00+05:30` } : {}),
        flagReason: null,
      });
      refetch();
      toast.success(fix.reason ? 'Fixed, and now counted in the totals' : 'Transaction updated');
      setFix(null);
    } catch (e) {
      toast.error(errMessage(e, 'Could not save the changes'));
    } finally {
      setSubmitting(false);
    }
  }

  // ── Modal state ──
  const [addOpen, setAddOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState('');

  // ── Summary from server (no client-side recompute) ──
  const totalDebit  = summary?.totalDebits  ?? 0;
  const totalCredit = summary?.totalCredits ?? 0;
  const netFlow     = summary?.netFlow      ?? 0;
  const manualCount = summary?.manualCount  ?? 0;

  // ── Active filter indicator ──
  const hasFilters = !!(filters.type || filters.transactionStatus);

  // ── Column filters (same funnel-in-the-header as Trips) ──
  const patch = (o) => setFilters({ ...o, page: 1 });
  const columnFilter = (key, label, type = 'text', options) => (
    <ColumnFilter label={label} type={type} options={options} value={filters[key] === undefined ? '' : String(filters[key])} onChange={(v) => patch({ [key]: v || undefined })} />
  );
  const day = filters.dateFrom ? String(filters.dateFrom).slice(0, 10) : '';
  const setDay = (d) => patch({ dateFrom: d ? `${d}T00:00:00+05:30` : undefined, dateTo: d ? `${d}T23:59:59+05:30` : undefined });
  const users = filterOptions?.users ?? [];
  const categories = TXN_TOWARDS_OPTIONS.map((c) => ({ value: c, label: c.replace(/_/g, ' ') }));
  const person = (u) => <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{u?.username ?? '—'}</span>;
  const account = (v) => <span style={{ fontSize: 12, color: 'var(--text-primary)' }}>{v || '—'}</span>;

  const openEdit = (row) => setFix({
    id: row.id, reason: row.flagReason, amount: Number(row.amount) || '', date: istDay(row.createdAt), wasDate: istDay(row.createdAt),
    description: row.description, from: row.transactionFrom?.account ?? '', to: row.transactionTo?.account ?? '',
    fromObj: row.transactionFrom ?? {}, toObj: row.transactionTo ?? {}, txnTowards: row.txnTowards, tripId: row.tripId ?? '', trip: row.trip,
  });

  // ── Table columns ──
  const columns = [
    {
      key: 'createdAt',
      header: 'Date',
      filter: <ColumnFilter label="Date" type="date" value={day} onChange={setDay} />,
      render: (row) => (
        <span className="whitespace-nowrap" style={{ fontSize: 12, color: 'var(--text-muted)' }}>{new Date(row.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
      ),
    },
    {
      key: 'description',
      header: 'Details',
      filter: columnFilter('details', 'Details'),
      render: (row) => (
        <div style={{ fontSize: 12, maxWidth: 280 }}>
          <div style={{ color: 'var(--text-primary)' }}>{row.description}</div>
          {row.cancelledAt && <div style={{ color: 'var(--danger)', fontSize: 11 }}>Cancelled: {row.cancelReason}</div>}
          {row.flagReason && (
            <div className="flex items-start gap-1.5 mt-1" style={{ color: 'var(--danger)', fontSize: 11 }}>
              <Flag size={12} style={{ marginTop: 2, flexShrink: 0 }} />
              <span>Needs fix: {row.flagReason}</span>
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      filter: columnFilter('amount', 'Amount'),
      render: (row) => (
        <span className="font-mono whitespace-nowrap" style={{ fontSize: 12, color: row.type === 'debit' ? 'var(--danger)' : 'var(--success)' }}>
          {row.type === 'debit' ? '-' : '+'}{formatINR(row.amount)}
        </span>
      ),
    },
    { key: 'from', header: 'Transferred By', filter: columnFilter('from', 'Transferred By', 'select', filterOptions?.from ?? []), render: (row) => account(row.transactionFrom?.account) },
    { key: 'to', header: 'Transferred To', filter: columnFilter('to', 'Transferred To', 'select', filterOptions?.to ?? []), render: (row) => account(row.transactionTo?.account) },
    {
      key: 'txnTowards',
      header: 'Category',
      filter: columnFilter('txnTowards', 'Category', 'select', categories),
      render: (row) => (
        <Pill {...(CAT_COLOR[row.txnTowards] || {})}>
          {row.txnTowards?.replace(/_/g, ' ') || '—'}
        </Pill>
      ),
    },
    {
      key: 'tripId',
      header: 'Linked to Trip',
      filter: columnFilter('tripId', 'Linked to Trip', 'select', filterOptions?.trips ?? []),
      render: (row) => row.tripId ? (
        <span className="font-mono" style={{ fontSize: 11, color: 'var(--teal)' }}>
          {row.trip?.tripNumber || row.tripId.slice(0, 8) + '…'}
        </span>
      ) : (
        <span style={{ color: 'var(--text-dim)', fontSize: 12 }}>—</span>
      ),
    },
    ...(canEdit ? [{
      key: 'edit',
      header: 'Edit Entry',
      render: (row) => row.accountId ? (
        <a href="/fund-account" style={{ fontSize: 11, color: 'var(--text-dim)' }}>Fund account</a>
      ) : (
        <button type="button" className="btn-ghost px-2 py-1 inline-flex items-center gap-1" style={{ fontSize: 11, ...(row.flagReason ? { color: 'var(--danger)' } : {}) }} onClick={() => openEdit(row)}>
          <PenLine size={12} /> {row.flagReason ? 'Fix' : 'Edit'}
        </button>
      ),
    }] : []),
    { key: 'createdBy', header: 'Created By', filter: columnFilter('createdBy', 'Created By', 'select', users), render: (row) => person(row.createdByUser) },
    { key: 'updatedBy', header: 'Updated By', filter: columnFilter('updatedBy', 'Updated By', 'select', users), render: (row) => person(row.updatedByUser) },
  ];

  const labelOf = (list, v) => list.find((o) => o.value === v)?.label ?? v;
  const chip = (key, label, value) => (filters[key] !== undefined ? [{ key, label, value: value ?? String(filters[key]), onRemove: () => patch({ [key]: undefined }) }] : []);
  const chips = [
    ...(day ? [{ key: 'day', label: 'Date', value: rangeLabel({ from: day, to: day }), onRemove: () => setDay('') }] : []),
    ...chip('details', 'Details'),
    ...chip('amount', 'Amount'),
    ...chip('from', 'By'),
    ...chip('to', 'To'),
    ...chip('txnTowards', 'Category', filters.txnTowards?.replace(/_/g, ' ')),
    ...chip('tripId', 'Trip', labelOf(filterOptions?.trips ?? [], filters.tripId)),
    ...chip('createdBy', 'Created by', labelOf(users, filters.createdBy)),
    ...chip('updatedBy', 'Updated by', labelOf(users, filters.updatedBy)),
    ...chip('type', 'Type'),
    ...chip('transactionStatus', 'Status'),
  ];
  const clearAll = () => patch(Object.fromEntries(['dateFrom', 'dateTo', 'details', 'amount', 'from', 'to', 'txnTowards', 'tripId', 'createdBy', 'updatedBy', 'type', 'transactionStatus'].map((k) => [k, undefined])));

  // ── Filter popover content ──
  const filterPopoverContent = (
    <div className="flex flex-col gap-3" style={{ minWidth: 260 }}>
      <div className="font-display font-bold" style={{ fontSize: 14, color: 'var(--text-primary)', marginBottom: 4 }}>
        Filters
      </div>

      <div>
        <label style={labelStyle}>Type</label>
        <TVSelect
          value={filters.type || 'all'}
          onValueChange={(v) => setFilters({ type: v === 'all' ? undefined : v, page: 1 })}
          options={[
            { value: 'all', label: 'All Types' },
            { value: 'debit', label: 'Debit' },
            { value: 'credit', label: 'Credit' },
          ]}
          className="w-full"
        />
      </div>

      <div>
        <label style={labelStyle}>Status</label>
        <TVSelect
          value={filters.transactionStatus || 'all'}
          onValueChange={(v) => setFilters({ transactionStatus: v === 'all' ? undefined : v, page: 1 })}
          options={[
            { value: 'all', label: 'All Statuses' },
            { value: 'success', label: 'Success' },
            { value: 'pending', label: 'Pending' },
            { value: 'failed', label: 'Failed' },
          ]}
          className="w-full"
        />
      </div>

      <div className="flex gap-2 justify-end pt-1">
        <button
          className="btn-ghost px-3 py-1.5"
          style={{ fontSize: 12 }}
          onClick={() => patch({ type: undefined, transactionStatus: undefined })}
        >
          Reset
        </button>
      </div>
    </div>
  );

  // ── Page actions ──
  const pageActions = (
    <>
      <Popover
        trigger={
          <button className="btn-ghost flex items-center gap-1.5 px-3 py-1.5" style={{ fontSize: 13 }}>
            <Filter size={14} />
            Filter
            {hasFilters && (
              <span
                className="font-mono"
                style={{
                  fontSize: 9,
                  background: 'var(--accent-teal)',
                  color: '#fff',
                  borderRadius: 99,
                  padding: '1px 5px',
                  marginLeft: 2,
                }}
              >
                •
              </span>
            )}
          </button>
        }
        align="end"
        width={300}
      >
        {filterPopoverContent}
      </Popover>

      {canCreate && (
        <button className="btn-ghost flex items-center gap-1.5 px-3 py-1.5" style={{ fontSize: 13 }} onClick={() => setUploadOpen(true)}>
          <Upload size={14} />
          Bulk upload
        </button>
      )}

      {canCreate && (
        <button
          className="btn-brand flex items-center gap-1.5 px-3 py-1.5"
          style={{ fontSize: 13 }}
          onClick={() => setAddOpen(true)}
        >
          <Plus size={14} />
          Add Transaction
        </button>
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-5 animate-fadeIn">
      {/* 1 ── Page Header */}
      <PageHeader
        title="TRANSACTIONS"
        breadcrumbs={['Finance', 'Transactions']}
        actions={pageActions}
      />

      {/* Error banner */}
      {error && <ErrorBanner message={error} onRetry={refetch} />}

      {/* Search (server-side: ref / description) */}
      <SearchInput
        value={search}
        onChange={(v) => { setSearch(v); setFilters({ search: v === '' ? undefined : v, page: 1 }); }}
        placeholder="Search transactions…"
      />

      {(flaggedCount > 0 || filters.flagged) && (
        <div className="tv-card-flat flex items-center justify-between gap-3 flex-wrap" style={{ padding: '10px 14px', borderColor: 'var(--danger)' }}>
          <span className="inline-flex items-center gap-2" style={{ fontSize: 13, color: 'var(--text-primary)' }}>
            <Flag size={14} style={{ color: 'var(--danger)' }} />
            {flaggedCount} {flaggedCount === 1 ? 'transaction needs' : 'transactions need'} fixing. They are left out of the totals until fixed.
          </span>
          <button type="button" className="btn-ghost px-3 py-1" style={{ fontSize: 12 }} onClick={() => setFilters({ flagged: filters.flagged ? undefined : 'true', page: 1 })}>
            {filters.flagged ? 'Show all' : 'Show only these'}
          </button>
        </div>
      )}

      {/* 2 ── Summary Bar (server-computed — no client-side recompute) */}
      <div className="grid grid-cols-2 gap-3" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        {/* Total Debits */}
        <Card className="p-3">
          <div style={{ fontSize: 10, color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4, fontFamily: 'var(--font-body)' }}>
            Total Debits
          </div>
          <div
            className="font-mono"
            style={{ fontSize: 15, fontWeight: 500, color: 'var(--danger)', lineHeight: 1.2 }}
          >
            {formatINR(totalDebit)}
          </div>
        </Card>

        {/* Total Credits */}
        <Card className="p-3">
          <div style={{ fontSize: 10, color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4, fontFamily: 'var(--font-body)' }}>
            Total Credits
          </div>
          <div
            className="font-mono"
            style={{ fontSize: 15, fontWeight: 500, color: 'var(--success)', lineHeight: 1.2 }}
          >
            {formatINR(totalCredit)}
          </div>
        </Card>

        {/* Net Flow */}
        <Card className="p-3">
          <div style={{ fontSize: 10, color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4, fontFamily: 'var(--font-body)' }}>
            Net Flow
          </div>
          <div
            className="font-mono"
            style={{
              fontSize: 15,
              fontWeight: 500,
              color: netFlow >= 0 ? 'var(--success)' : 'var(--danger)',
              lineHeight: 1.2,
            }}
          >
            {netFlow >= 0 ? '+' : ''}{formatINR(netFlow)}
          </div>
        </Card>

        {/* Manual Count */}
        <Card className="p-3">
          <div style={{ fontSize: 10, color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4, fontFamily: 'var(--font-body)' }}>
            Manual Entries
          </div>
          <div
            className="font-mono"
            style={{ fontSize: 15, fontWeight: 500, color: 'var(--teal)', lineHeight: 1.2 }}
          >
            {manualCount}
          </div>
        </Card>
      </div>

      {/* 3 ── Active filter chips */}
      <ActiveFilters chips={chips} onClearAll={clearAll} />

      {/* 4 ── Transactions DataTable (kept on screen while loading or empty, so the column filters stay usable) */}
      <DataTable
        columns={columns}
        data={transactions}
        loading={loading}
        pageSize={filters.pageSize ?? 10}
        paginate={false}
        emptyLabel={chips.length || filters.search || filters.flagged ? 'No transactions match these filters' : 'No transactions found'}
      />

      {/* Pagination */}
      {!loading && meta && meta.totalPages > 1 && (
        <div className="flex items-center justify-between px-1" style={{ fontSize: 12, color: 'var(--text-dim)' }}>
          <span className="font-mono">{meta.total} total</span>
          <div className="flex items-center gap-2">
            <button
              className="btn-ghost px-3 py-1"
              style={{ fontSize: 12 }}
              disabled={meta.page <= 1}
              onClick={() => setFilters({ page: meta.page - 1 })}
            >
              Prev
            </button>
            <span className="font-mono">{meta.page} / {meta.totalPages}</span>
            <button
              className="btn-ghost px-3 py-1"
              style={{ fontSize: 12 }}
              disabled={meta.page >= meta.totalPages}
              onClick={() => setFilters({ page: meta.page + 1 })}
            >
              Next
            </button>
          </div>
          <TVSelect
            small
            value={String(filters.pageSize ?? 10)}
            onValueChange={(v) => setFilters({ pageSize: Number(v), page: 1 })}
            options={[{ value: '10', label: '10' }, { value: '25', label: '25' }, { value: '50', label: '50' }]}
          />
        </div>
      )}

      <Modal
        open={!!fix}
        onOpenChange={(o) => { if (!o) setFix(null); }}
        title={fix?.reason ? 'Fix transaction' : 'Edit transaction'}
        width={460}
        footer={<LoadingButton loading={submitting} className="btn-brand px-4 py-1.5" style={{ fontSize: 13 }} onClick={saveFix}>{fix?.reason ? 'Save and clear flag' : 'Save'}</LoadingButton>}
      >
        {fix && (
          <div className="flex flex-col gap-3">
            {fix.reason && <div style={{ fontSize: 12, color: 'var(--danger)' }}>{fix.reason}</div>}
            <div><label htmlFor="fix-amount" style={labelStyle}>Amount (₹)</label><input id="fix-amount" type="number" min="0" style={inputStyle} value={fix.amount} onChange={(e) => setFix({ ...fix, amount: e.target.value })} /></div>
            <div><label htmlFor="fix-date" style={labelStyle}>Date</label><input id="fix-date" type="date" style={inputStyle} value={fix.date} onChange={(e) => setFix({ ...fix, date: e.target.value })} /></div>
            <div><label htmlFor="fix-desc" style={labelStyle}>Details</label><input id="fix-desc" style={inputStyle} value={fix.description} onChange={(e) => setFix({ ...fix, description: e.target.value })} /></div>
            <div><label htmlFor="fix-from" style={labelStyle}>Transferred by</label><input id="fix-from" style={inputStyle} value={fix.from} onChange={(e) => setFix({ ...fix, from: e.target.value })} /></div>
            <div><label htmlFor="fix-to" style={labelStyle}>Transferred to</label><input id="fix-to" style={inputStyle} value={fix.to} onChange={(e) => setFix({ ...fix, to: e.target.value })} /></div>
            <div><label style={labelStyle}>Category</label><TVSelect value={fix.txnTowards} onValueChange={(v) => setFix({ ...fix, txnTowards: v })} options={categories} className="w-full" /></div>
            <div><label style={labelStyle}>Linked to trip</label><TVSelect value={fix.tripId || 'none'} onValueChange={(v) => setFix({ ...fix, tripId: v === 'none' ? '' : v })} className="w-full"
              options={[{ value: 'none', label: 'No trip linked' }, ...(fix.trip && !(filterOptions?.trips ?? []).some((t) => t.value === fix.trip.id) ? [{ value: fix.trip.id, label: fix.trip.tripNumber }] : []), ...(filterOptions?.trips ?? [])]} /></div>
          </div>
        )}
      </Modal>

      <TransactionUpload open={uploadOpen} onClose={() => setUploadOpen(false)}
        onDone={() => { invalidatePageCache('/api/pages/dashboard'); refetch(); }} />

      {/* 5 ── Add Transaction */}
      <TransactionAdd
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onSaved={() => { invalidatePageCache('/api/pages/dashboard'); refetch(); }}
        categories={TXN_TOWARDS_OPTIONS.map((c) => ({ value: c, label: c.replace(/_/g, ' ') }))}
        trips={filterOptions?.trips ?? []}
        fromNames={(filterOptions?.from ?? []).map((o) => o.value)}
        toNames={[...new Set([...(filterOptions?.to ?? []).map((o) => o.value), ...(filterOptions?.drivers ?? [])])]}
      />
    </div>
  );
}
