import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getDepartures, updateDeparture, type Departure } from '../api/departures.api';
import { errMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import { usePermissions } from '../context/PermissionsContext';
import { ErrorBanner, LoadingButton } from '../components/states';
import { ColumnFilter } from '../components/ColumnFilter';
import { SearchInput } from '../components/SearchInput';
import { DEPARTURES_CHANGED } from '../components/DueDepartures';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
import * as UIns from '../components/ui.jsx';
const UI = UIns as unknown as Record<string, any>;
const PageHeader: React.FC<any> = UI.PageHeader;
const DataTable: React.FC<any> = UI.DataTable;
const Modal: React.FC<any> = UI.Modal;
const ConfirmDialog: React.FC<any> = UI.ConfirmDialog;

const dmy = (iso: string) => iso.split('-').reverse().join('-');
const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10); // today on Indian time

/** Next planned departure: when each vehicle is free next and where it should go. */
export default function DeparturePlanningPage() {
  const toast = useToast();
  const { hasPermission } = usePermissions();
  const canEdit = hasPermission('trips', 'canUpdate');
  const [rows, setRows] = useState<Departure[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showRemoved, setShowRemoved] = useState(false);
  const [search, setSearch] = useState('');
  const [date, setDate] = useState('');
  const [edit, setEdit] = useState<Departure | null>(null);
  const [route, setRoute] = useState({ startPoint: '', endPoint: '' });
  const [saving, setSaving] = useState(false);

  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current; // switching between the two lists: only the newest answer may fill the table
    setLoading(true);
    setError(null);
    try {
      const res = await getDepartures(showRemoved);
      if (mine === latest.current) setRows(res.data);
    } catch (e) {
      if (mine === latest.current) setError(errMessage(e));
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }, [showRemoved]);
  useEffect(() => { void load(); }, [load]);

  const change = async (tripId: string, body: Parameters<typeof updateDeparture>[1], done: string) => {
    setSaving(true);
    try {
      await updateDeparture(tripId, body);
      toast.success(done);
      setEdit(null);
      window.dispatchEvent(new Event(DEPARTURES_CHANGED));
      await load();
    } catch (e) {
      toast.error(errMessage(e));
    } finally {
      setSaving(false);
    }
  };
  const saveRoute = () => {
    if (!edit) return;
    const startPoint = route.startPoint.trim(), endPoint = route.endPoint.trim();
    if (!startPoint || !endPoint) return toast.error('Enter both From and To');
    void change(edit.tripId, { startPoint, endPoint }, 'Route saved');
  };

  const q = search.trim().toLowerCase();
  const shown = rows.filter((r) => (!date || r.plannedDate === date) && (!q || `${r.vehicleNumber} ${r.startPoint} ${r.endPoint}`.toLowerCase().includes(q)));

  const columns = [
    {
      key: 'plannedDate', header: 'Planned Date',
      filter: <ColumnFilter label="Planned date" type="date" value={date} onChange={(d: string) => setDate(d)} />,
      render: (r: Departure) => <span className="font-mono" style={r.plannedDate < today() ? { color: 'var(--danger)' } : undefined} title={r.plannedDate < today() ? 'This date has passed' : undefined}>{dmy(r.plannedDate)}</span>,
    },
    {
      key: 'route', header: 'Next Planned Route',
      render: (r: Departure) => (
        <span className="flex items-center gap-2">
          <span title={`Last trip ${r.lastTripNumber}: ${r.lastTripRoute}`}>{r.startPoint} → {r.endPoint}</span>
          {r.routeEdited && <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>edited</span>}
          {canEdit && !showRemoved && <button type="button" className="btn-ghost px-1.5 py-0.5" style={{ fontSize: 11 }} aria-label={`Edit route for ${r.vehicleNumber}`} onClick={() => { setEdit(r); setRoute({ startPoint: r.startPoint, endPoint: r.endPoint }); }}>Edit</button>}
        </span>
      ),
    },
    { key: 'vehicleNumber', header: 'Vehicle No', render: (r: Departure) => <span className="font-mono" style={{ fontWeight: 600 }}>{r.vehicleNumber}</span> },
    {
      key: 'actions', header: '',
      render: (r: Departure) => {
        if (!canEdit) return null;
        if (showRemoved) return <button type="button" className="btn-ghost" disabled={saving} onClick={() => void change(r.tripId, { removed: false }, `${r.vehicleNumber} is back in the list`)}>Put back</button>;
        return <ConfirmDialog trigger={<button type="button" className="btn-ghost" style={{ color: 'var(--danger)' }}>Remove</button>} title={`Remove ${r.vehicleNumber}?`} description="It leaves this list until its next trip is created. You can put it back from Removed." confirmLabel="Remove" variant="destructive" onConfirm={() => void change(r.tripId, { removed: true }, `${r.vehicleNumber} removed`)} />;
      },
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Departure Planning" breadcrumbs={['Operations', 'Departure Planning']} />
      {error && <ErrorBanner message={error} onRetry={load} />}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="font-display" style={{ fontSize: 16, fontWeight: 700 }}>{showRemoved ? 'Removed vehicles' : 'Next Planned Departure'} <span style={{ color: 'var(--text-muted)', fontWeight: 400, fontSize: 13 }}>{shown.length}</span></h2>
        <div className="flex items-center gap-3">
          <SearchInput width={260} value={search} onChange={(v: string) => setSearch(v)} placeholder="Search vehicle or route…" />
          {date && <button type="button" className="btn-ghost" onClick={() => setDate('')}>{dmy(date)} ✕</button>}
          <button type="button" className="btn-ghost" aria-pressed={showRemoved} onClick={() => setShowRemoved((s) => !s)}>{showRemoved ? 'Back to the plan' : 'Removed'}</button>
        </div>
      </div>
      <DataTable key={`${showRemoved}|${date}|${q}`} columns={columns} data={shown} loading={loading} pageSize={25} emptyLabel={showRemoved ? 'No vehicle has been removed.' : 'No departures to show.'} />

      <Modal open={!!edit} onOpenChange={(o: boolean) => { if (!o) setEdit(null); }} title={edit ? `Next route · ${edit.vehicleNumber}` : 'Next route'}
        footer={<>
          {edit?.routeEdited && <button type="button" className="btn-ghost" disabled={saving} onClick={() => void change(edit.tripId, { startPoint: null, endPoint: null }, 'Back to the return route')}>Use return route</button>}
          <LoadingButton className="btn-brand" loading={saving} onClick={saveRoute}>Save</LoadingButton>
        </>}>
        {edit && (
          <div className="flex flex-col gap-3">
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Last trip {edit.lastTripNumber}: {edit.lastTripRoute}</div>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs" style={{ color: 'var(--text-muted)' }}>From<input className="tv-input w-full mt-1" aria-label="From" value={route.startPoint} onChange={(e) => setRoute({ ...route, startPoint: e.target.value })} /></label>
              <label className="text-xs" style={{ color: 'var(--text-muted)' }}>To<input className="tv-input w-full mt-1" aria-label="To" value={route.endPoint} onChange={(e) => setRoute({ ...route, endPoint: e.target.value })} /></label>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
