import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { getDepartures, saveDeparturePlanning, updateDeparture, type Departure, type NotInUse } from '../api/departures.api';
import { errMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import { usePermissions } from '../context/PermissionsContext';
import { ErrorBanner, LoadingButton } from '../components/states';
import { AsyncSelect } from '../components/AsyncSelect';
import { DEPARTURES_CHANGED } from '../components/DueDepartures';
import { useHeaderSearch } from '../components/HeaderSearch';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
import * as UIns from '../components/ui.jsx';
const UI = UIns as unknown as Record<string, any>;
const DataTable: React.FC<any> = UI.DataTable;
const Modal: React.FC<any> = UI.Modal;
const Pill: React.FC<any> = UI.Pill;
const ConfirmDialog: React.FC<any> = UI.ConfirmDialog;

const dmy = (iso: string) => iso.split('-').reverse().join('-');
const istDay = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 10);
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
const shortDay = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'Asia/Kolkata' });

interface Edit { date?: string; provider?: { id: string; name: string } | null }

/** Next Departure Planning: vehicles about to become free, with the next date, route and load provider to plan. */
export default function DeparturePlanningPage() {
  const toast = useToast();
  const { hasPermission } = usePermissions();
  const canEdit = hasPermission('trips', 'canUpdate');
  const [rows, setRows] = useState<Departure[]>([]);
  const [idle, setIdle] = useState<NotInUse[]>([]);
  const [tab, setTab] = useState<'planning' | 'idle'>('planning');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [routeFor, setRouteFor] = useState<Departure | null>(null);
  const [route, setRoute] = useState({ startPoint: '', endPoint: '' });
  const [saving, setSaving] = useState(false);
  const search = useHeaderSearch('Search Vehicle / Route / Load Provider…');

  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    setError(null);
    try {
      const res = await getDepartures();
      if (mine === latest.current) { setRows(res.data); setIdle(res.notInUse); }
    } catch (e) {
      if (mine === latest.current) setError(errMessage(e));
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const dateOf = (r: Departure) => edits[r.tripId]?.date ?? r.nextDepartureDate;
  const providerOf = (r: Departure) => (r.tripId in edits && 'provider' in edits[r.tripId]! ? edits[r.tripId]!.provider ?? null : r.loadProvider);
  const setEdit = (r: Departure, patch: Edit) => setEdits((e) => ({ ...e, [r.tripId]: { ...e[r.tripId], ...patch } }));
  const unsaved = Object.keys(edits).length;

  const afterChange = async () => { window.dispatchEvent(new Event(DEPARTURES_CHANGED)); await load(); };
  const savePlanning = async () => {
    setSaving(true);
    try {
      await saveDeparturePlanning(Object.entries(edits).map(([tripId, e]) => ({
        tripId,
        ...(e.date !== undefined ? { nextDepartureDate: e.date } : {}),
        ...('provider' in e ? { loadProviderId: e.provider?.id ?? null } : {}),
      })));
      toast.success('Planning saved');
      setEdits({});
      await afterChange();
    } catch (e) {
      toast.error(errMessage(e));
    } finally {
      setSaving(false);
    }
  };
  const saveRoute = async (r: Departure, body: Parameters<typeof updateDeparture>[1], done: string) => {
    setSaving(true);
    try {
      await updateDeparture(r.tripId, body);
      toast.success(done);
      setRouteFor(null);
      await afterChange();
    } catch (e) {
      toast.error(errMessage(e));
    } finally {
      setSaving(false);
    }
  };
  const remove = async (r: Departure) => {
    try {
      await updateDeparture(r.tripId, { removed: true });
      setEdits(({ [r.tripId]: _gone, ...rest }) => rest);
      toast.success(`${r.vehicleNumber} removed from planning`);
      await afterChange();
    } catch (e) {
      toast.error(errMessage(e));
    }
  };

  const q = search.trim().toLowerCase();
  const shown = rows.filter((r) => !q || `${r.vehicleNumber} ${r.currentRoute} ${r.startPoint} ${r.endPoint} ${providerOf(r)?.name ?? ''}`.toLowerCase().includes(q));
  const earliest = rows.map(dateOf).sort()[0];
  const shownIdle = idle.filter((r) => !q || `${r.vehicleNumber} ${r.lastRoute}`.toLowerCase().includes(q));
  const idleColumns = [
    { key: 'vehicleNumber', header: 'Vehicle No.', render: (r: NotInUse) => <span className="font-mono" style={{ fontWeight: 600 }}>{r.vehicleNumber}</span> },
    { key: 'status', header: 'Current Trip Status', render: (r: NotInUse) => <Pill color="var(--text-muted)">Not in use · idle since {r.idleDays} days</Pill> },
    { key: 'lastRoute', header: 'Last Trip', render: (r: NotInUse) => <span title={`Trip ${r.tripNumber}`}>{r.lastRoute}</span> },
    { key: 'completedAt', header: 'Last Trip Ended', render: (r: NotInUse) => dmy(istDay(r.completedAt)) },
  ];
  const tabBtn = (id: 'planning' | 'idle', label: string, count: number) => (
    <button type="button" role="tab" aria-selected={tab === id} data-tab={id} onClick={() => setTab(id)}
      style={{ padding: '8px 14px', fontSize: 13, fontWeight: tab === id ? 600 : 400, color: tab === id ? 'var(--accent-navy)' : 'var(--text-secondary)', borderBottom: tab === id ? '2px solid var(--accent-navy)' : '2px solid transparent', background: 'none' }}>
      {label} <span className="font-mono" style={{ fontSize: 11, color: 'var(--text-dim)' }}>{count}</span>
    </button>
  );

  const columns = [
    { key: 'vehicleNumber', header: 'Vehicle No.', render: (r: Departure) => <span className="font-mono" style={{ fontWeight: 600 }}>{r.vehicleNumber}</span> },
    {
      key: 'status', header: 'Current Trip Status',
      render: (r: Departure) => r.tripStatus === 'in_transit' ? <Pill color="var(--accent-teal)">In Transit</Pill>
        : r.tripStatus === 'completed' ? <Pill color="var(--success)">Completed{r.completedAt ? ` · ${shortDay(r.completedAt)}` : ''}</Pill>
        : <Pill color="var(--warning)">Idle since {r.idleDays} {r.idleDays === 1 ? 'day' : 'days'}</Pill>,
    },
    { key: 'estimatedEndTime', header: 'Est. End Time', render: (r: Departure) => <span title={`Trip ${r.tripNumber}: ${r.currentRoute}`}>{when(r.estimatedEndTime)}</span> },
    {
      key: 'nextDepartureDate', header: 'Next Departure Date',
      render: (r: Departure) => {
        const d = dateOf(r);
        const early = (r.dateSaved || edits[r.tripId]?.date !== undefined) && d < istDay(r.estimatedEndTime);
        return (
          <div>
            <input type="date" className="tv-input" aria-label={`Next departure date for ${r.vehicleNumber}`} disabled={!canEdit} value={d} onChange={(e) => e.target.value && setEdit(r, { date: e.target.value })} />
            {early && <div style={{ fontSize: 11, color: 'var(--warning)', marginTop: 3 }}>Before the vehicle is free ({dmy(istDay(r.estimatedEndTime))})</div>}
          </div>
        );
      },
    },
    {
      key: 'route', header: 'Route',
      render: (r: Departure) => (
        <span className="flex items-center gap-2">
          <span>{r.startPoint} → {r.endPoint}</span>
          {canEdit && <button type="button" className="btn-ghost px-1.5 py-1" aria-label={`Edit route for ${r.vehicleNumber}`} onClick={() => { setRouteFor(r); setRoute({ startPoint: r.startPoint, endPoint: r.endPoint }); }}><Pencil size={13} /></button>}
        </span>
      ),
    },
    {
      key: 'provider', header: 'Load Provider',
      render: (r: Departure) => (
        <div style={{ minWidth: 190 }} data-provider-for={r.vehicleNumber}>
          <AsyncSelect entity="load-providers" value={providerOf(r)?.id ?? ''} valueLabel={providerOf(r)?.name} disabled={!canEdit}
            placeholder="Select provider" emptyLabel="No providers found"
            onChange={(v: string, o?: { label: string }) => setEdit(r, { provider: v ? { id: v, name: o?.label ?? '' } : null })} />
        </div>
      ),
    },
    {
      key: 'actions', header: '',
      render: (r: Departure) => canEdit ? (
        <ConfirmDialog trigger={<button type="button" className="btn-ghost px-2 py-1" aria-label={`Remove ${r.vehicleNumber} from planning`} style={{ color: 'var(--danger)' }}><Trash2 size={15} /></button>}
          title="Remove this vehicle from Next Departure Planning?" description="This will not cancel its current trip." confirmLabel="Remove" variant="destructive" onConfirm={() => void remove(r)} />
      ) : null,
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display" style={{ fontSize: 24, fontWeight: 700 }}>Next Departure Planning</h1>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>Plan the next trip for your available vehicles</p>
      </div>
      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="flex" role="tablist" style={{ borderBottom: '1px solid var(--border)' }}>
        {tabBtn('planning', 'Next Departure Planning', rows.length)}
        {tabBtn('idle', 'Not In Use', idle.length)}
      </div>

      {tab === 'idle' ? (
        <>
          <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Vehicles idle for more than 10 days are moved here automatically. A vehicle leaves this list when a new trip is created for it.</p>
          <DataTable key={`idle|${q}`} columns={idleColumns} data={shownIdle} loading={loading} pageSize={25} emptyLabel="No vehicle has been idle for more than 10 days." />
        </>
      ) : (<>
      <div className="flex gap-8" data-section="planning-summary">
        <div><div style={{ fontSize: 11, color: 'var(--text-dim)' }}>Vehicles in Planning</div><div className="font-display" style={{ fontSize: 20, fontWeight: 700 }}>{rows.length}</div></div>
        <div><div style={{ fontSize: 11, color: 'var(--text-dim)' }}>Earliest Next Departure</div><div className="font-display" style={{ fontSize: 20, fontWeight: 700 }}>{earliest ? dmy(earliest) : '—'}</div></div>
      </div>

      <DataTable key={q} columns={columns} data={shown} loading={loading} pageSize={25} emptyLabel="No vehicles are due to become available in the next 24 hours." />

      <div className="flex items-start justify-between gap-6">
        <p style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 640 }}>
          Planning is auto-generated from current trip estimates and previous route. Only vehicles expected to become available within the next 24 hours are shown. Modify plans if required.
        </p>
        {canEdit && (
          <div className="flex items-center gap-3">
            {unsaved > 0 && <span style={{ fontSize: 12, color: 'var(--warning)' }}>{unsaved} unsaved</span>}
            <LoadingButton className="btn-brand" loading={saving} disabled={unsaved === 0} onClick={savePlanning}>Save Planning</LoadingButton>
          </div>
        )}
      </div>
      </>)}

      <Modal open={!!routeFor} onOpenChange={(o: boolean) => { if (!o) setRouteFor(null); }} title={routeFor ? `Route · ${routeFor.vehicleNumber}` : 'Route'}
        footer={<>
          {routeFor?.routeEdited && <button type="button" className="btn-ghost" disabled={saving} onClick={() => void saveRoute(routeFor, { startPoint: null, endPoint: null }, 'Back to the return route')}>Use return route</button>}
          <LoadingButton className="btn-brand" loading={saving} onClick={() => {
            const startPoint = route.startPoint.trim(), endPoint = route.endPoint.trim();
            if (!startPoint || !endPoint) return toast.error('Enter both From and To');
            if (routeFor) void saveRoute(routeFor, { startPoint, endPoint }, 'Route saved');
          }}>Save</LoadingButton>
        </>}>
        {routeFor && (
          <div className="flex flex-col gap-3">
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Current trip {routeFor.tripNumber}: {routeFor.currentRoute}</div>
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
