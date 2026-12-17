import React, { useCallback, useEffect, useState } from 'react';
import { addExtraCharge, deleteExtraCharge, EXTRA_CHARGE_LABEL, getExtraCharges, updateExtraCharge, type ExtraCharge, type ExtraChargeType } from '../api/trip-extra-charges.api';
import { errMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import { usePermissions } from '../context/PermissionsContext';
import { formatINR } from '../lib/utils.js';
import { LoadingButton } from './states';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
import * as UIns from './ui.jsx';
const UI = UIns as unknown as Record<string, any>;
const Modal: React.FC<any> = UI.Modal;
const ConfirmDialog: React.FC<any> = UI.ConfirmDialog;

const dmy = (iso: string) => iso.split('-').reverse().join('/');
const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10); // today on Indian time
const label = { color: 'var(--text-muted)' } as const;
const blank = { type: 'toll' as ExtraChargeType, amount: '', chargeDate: '', remark: '' };

/**
 * Money on a trip after the freight was agreed: parking, halting, toll, other (added), or a penalty (taken off).
 * It changes the freight, and TDS and GST are worked out on the total. What a person may do follows their trips permission.
 */
export function ExtraCharges({ tripId, baseFreight, onChanged }: { tripId: string; baseFreight: number; onChanged?: () => void }) {
  const toast = useToast();
  const { hasPermission } = usePermissions();
  const canAdd = hasPermission('trips', 'canCreate'), canEdit = hasPermission('trips', 'canUpdate'), canDelete = hasPermission('trips', 'canDelete');
  const [rows, setRows] = useState<ExtraCharge[] | null>(null);
  const [total, setTotal] = useState(0);
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try { const r = await getExtraCharges(tripId); setRows(r.data); setTotal(r.total); setHidden(false); } catch { setHidden(true); }
  }, [tripId]);
  useEffect(() => { void load(); }, [load]);

  if (hidden || rows === null) return null;

  const openForm = (c?: ExtraCharge) => {
    setEditId(c?.id ?? null);
    setForm(c ? { type: c.type, amount: String(c.amount), chargeDate: c.chargeDate, remark: c.remark ?? '' } : { ...blank, chargeDate: today() });
    setOpen(true);
  };
  const save = async () => {
    const amount = Number(form.amount);
    if (!(amount > 0) || !Number.isInteger(amount)) return toast.error('Enter the amount in whole rupees');
    if (!form.chargeDate) return toast.error('Pick the date');
    setSaving(true);
    try {
      const body = { type: form.type, amount, chargeDate: form.chargeDate, remark: form.remark.trim() || null };
      if (editId) await updateExtraCharge(editId, body); else await addExtraCharge(tripId, body);
      toast.success(editId ? 'Extra charge updated' : 'Extra charge added');
      setOpen(false);
      await load();
      onChanged?.();
    } catch (e) { toast.error(errMessage(e)); } finally { setSaving(false); }
  };
  const remove = async (id: string) => {
    try { await deleteExtraCharge(id); toast.success('Extra charge deleted'); await load(); onChanged?.(); } catch (e) { toast.error(errMessage(e)); }
  };

  return (
    <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }} data-section="extra-charges">
      <div className="flex items-center justify-between" style={{ marginBottom: 6 }}>
        <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>Extra expenses (toll, parking…) and penalty</div>
        {canAdd && <button type="button" className="btn-ghost px-2 py-1" style={{ fontSize: 12 }} onClick={() => openForm()}>+ Add</button>}
      </div>
      {rows.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>None added.</div>
      ) : (
        <div className="flex flex-col" style={{ gap: 4 }}>
          {rows.map((c) => (
            <div key={c.id} data-row="extra-charge" className="flex items-baseline justify-between gap-2" style={{ fontSize: 12 }}>
              <span style={{ minWidth: 0 }}>
                <span style={{ fontWeight: 600 }}>{EXTRA_CHARGE_LABEL[c.type]}</span>
                <span style={{ color: 'var(--text-dim)' }}> · {dmy(c.chargeDate)}</span>
                {c.remark ? <span style={{ color: 'var(--text-muted)' }}> · {c.remark}</span> : null}
              </span>
              <span className="flex items-center gap-1" style={{ whiteSpace: 'nowrap' }}>
                <span className="font-mono" style={c.type === 'penalty' ? { color: 'var(--danger)' } : undefined}>{c.type === 'penalty' ? '− ' : ''}{formatINR(c.amount)}</span>
                {canEdit && <button type="button" className="btn-ghost px-1.5 py-0.5" style={{ fontSize: 11 }} onClick={() => openForm(c)}>Edit</button>}
                {canDelete && <ConfirmDialog trigger={<button type="button" className="btn-ghost px-1.5 py-0.5" style={{ fontSize: 11, color: 'var(--danger)' }}>Delete</button>} title="Delete this extra charge?" description={`${EXTRA_CHARGE_LABEL[c.type]} ${formatINR(c.amount)} on ${dmy(c.chargeDate)}. The trip's total freight, TDS and GST are worked out again.`} confirmLabel="Delete" variant="destructive" onConfirm={() => void remove(c.id)} />}
              </span>
            </div>
          ))}
          <div className="flex items-baseline justify-between" style={{ fontSize: 12, marginTop: 4, paddingTop: 4, borderTop: '1px dashed var(--border)' }}>
            <span style={{ color: 'var(--text-muted)' }}>Total freight {formatINR(baseFreight)} {total < 0 ? '−' : '+'} {formatINR(Math.abs(total))}</span>
            <span className="font-mono" data-total="freight-with-extras" data-value={baseFreight + total} style={{ fontWeight: 700, color: 'var(--teal)' }}>{formatINR(baseFreight + total)}</span>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>TDS and GST are worked out on the total freight.</div>
        </div>
      )}

      <Modal open={open} onOpenChange={setOpen} title={editId ? 'Edit expense or penalty' : 'Add expense or penalty'}
        footer={<LoadingButton className="btn-brand" loading={saving} onClick={save}>{editId ? 'Save changes' : form.type === 'penalty' ? 'Add penalty' : 'Add charge'}</LoadingButton>}>
        <div className="flex flex-col gap-3">
          <div>
            <label className="block text-xs mb-1" style={label}>Type</label>
            <select className="tv-input w-full" aria-label="Charge type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as ExtraChargeType })}>
              {(Object.keys(EXTRA_CHARGE_LABEL) as ExtraChargeType[]).map((t) => <option key={t} value={t}>{EXTRA_CHARGE_LABEL[t]}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs mb-1" style={label}>Amount (₹)</label><input type="number" min="1" step="1" className="tv-input w-full font-mono" aria-label="Charge amount" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
            <div><label className="block text-xs mb-1" style={label}>Date</label><input type="date" className="tv-input w-full" aria-label="Charge date" value={form.chargeDate} onChange={(e) => setForm({ ...form, chargeDate: e.target.value })} /></div>
          </div>
          <div>
            <label className="block text-xs mb-1" style={label}>Remark</label>
            <textarea className="tv-input w-full" rows={2} maxLength={300} aria-label="Charge remark" placeholder="e.g. Toll at Kherki Daula, receipt no. 1234" value={form.remark} onChange={(e) => setForm({ ...form, remark: e.target.value })} />
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>{form.type === 'penalty' ? 'This is taken off' : 'This adds to'} the trip's freight. TDS and GST are worked out on the total.</div>
        </div>
      </Modal>
    </div>
  );
}
