import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { getDepartures, type Departure } from '../api/departures.api';
import { usePermissions } from '../context/PermissionsContext';

/** Sent by the Departure Planning screen after a change, so the count and the card follow at once. */
export const DEPARTURES_CHANGED = 'departures-changed';

const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10); // today on Indian time

/**
 * Vehicles to plan now: due today, or their date has passed. null while unknown, or when the person may not see trips.
 * Re-read on every page change and every 5 minutes.
 */
export function useDueDepartures(): { dueToday: Departure[]; overdue: Departure[] } | null {
  const { hasPermission } = usePermissions();
  const allowed = hasPermission('trips', 'canRead');
  const { pathname } = useLocation();
  const [rows, setRows] = useState<Departure[] | null>(null);
  const load = useCallback(() => {
    if (allowed) getDepartures().then((r) => setRows(r.data)).catch(() => undefined); // a reminder only: keep the last answer
  }, [allowed]);

  useEffect(() => { load(); }, [load, pathname]);
  useEffect(() => {
    const timer = setInterval(load, 5 * 60_000);
    window.addEventListener(DEPARTURES_CHANGED, load);
    return () => { clearInterval(timer); window.removeEventListener(DEPARTURES_CHANGED, load); };
  }, [load]);

  if (!allowed || rows === null) return null;
  const day = today();
  return { dueToday: rows.filter((r) => r.plannedDate === day), overdue: rows.filter((r) => r.plannedDate < day) };
}

const SHOWN = 8;

export function DueDeparturesCard() {
  const due = useDueDepartures();
  if (!due) return null;
  const all = [...due.dueToday, ...due.overdue.slice().reverse()]; // today first, then the most recently missed
  return (
    <div className="tv-card-flat" style={{ padding: '14px 16px' }} data-section="due-departures">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <span className="font-display" style={{ fontSize: 15, fontWeight: 700 }}>Today's departures</span>
          <span style={{ fontSize: 13, color: 'var(--text-muted)', marginLeft: 10 }}>
            {all.length === 0 ? 'Nothing to plan today.' : <>{due.dueToday.length} due today · <span style={due.overdue.length ? { color: 'var(--danger)' } : undefined}>{due.overdue.length} overdue</span></>}
          </span>
        </div>
        <Link to="/departure-planning" style={{ fontSize: 13, color: 'var(--teal)' }}>Open Departure Planning →</Link>
      </div>
      {all.length > 0 && (
        <div className="flex flex-wrap gap-2" style={{ marginTop: 10 }}>
          {all.slice(0, SHOWN).map((r) => (
            <Link key={r.tripId} to="/departure-planning" data-row="due-departure" style={{ fontSize: 12, border: '1px solid var(--border)', borderRadius: 6, padding: '4px 8px' }}>
              <span className="font-mono" style={{ fontWeight: 600, color: r.plannedDate < today() ? 'var(--danger)' : 'var(--text-primary)' }}>{r.vehicleNumber}</span>
              <span style={{ color: 'var(--text-muted)' }}> · {r.startPoint} → {r.endPoint}</span>
            </Link>
          ))}
          {all.length > SHOWN && <span style={{ fontSize: 12, color: 'var(--text-dim)', alignSelf: 'center' }}>+{all.length - SHOWN} more</span>}
        </div>
      )}
    </div>
  );
}
