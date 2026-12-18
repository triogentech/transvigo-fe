import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { getDepartures, type Departure } from '../api/departures.api';
import { usePermissions } from '../context/PermissionsContext';

/** Sent by the Next Departure Planning screen after a change, so the count and the card follow at once. */
export const DEPARTURES_CHANGED = 'departures-changed';

/**
 * Vehicles in the planning view (due to become available within 24 hours): how many, and the earliest next departure.
 * null while unknown, or when the person may not see trips. Re-read on every page change and every 5 minutes.
 */
export function useDueDepartures(): { count: number; earliest: string | null; rows: Departure[] } | null {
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
  return { count: rows.length, earliest: rows.map((r) => r.nextDepartureDate).sort()[0] ?? null, rows };
}

const SHOWN = 8;

export function DueDeparturesCard() {
  const due = useDueDepartures();
  if (!due) return null;
  return (
    <div className="tv-card-flat" style={{ padding: '14px 16px' }} data-section="due-departures">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <span className="font-display" style={{ fontSize: 15, fontWeight: 700 }}>Next Departure Planning</span>
          <span style={{ fontSize: 13, color: 'var(--text-muted)', marginLeft: 10 }}>
            {due.count === 0 ? 'No vehicle is due to become available in the next 24 hours.' : <>{due.count} {due.count === 1 ? 'vehicle' : 'vehicles'} to plan · earliest next departure {due.earliest!.split('-').reverse().join('-')}</>}
          </span>
        </div>
        <Link to="/departure-planning" style={{ fontSize: 13, color: 'var(--teal)' }}>Open Next Departure Planning →</Link>
      </div>
      {due.count > 0 && (
        <div className="flex flex-wrap gap-2" style={{ marginTop: 10 }}>
          {due.rows.slice(0, SHOWN).map((r) => (
            <Link key={r.tripId} to="/departure-planning" data-row="due-departure" style={{ fontSize: 12, border: '1px solid var(--border)', borderRadius: 6, padding: '4px 8px' }}>
              <span className="font-mono" style={{ fontWeight: 600 }}>{r.vehicleNumber}</span>
              <span style={{ color: 'var(--text-muted)' }}> · {r.startPoint} → {r.endPoint}</span>
            </Link>
          ))}
          {due.count > SHOWN && <span style={{ fontSize: 12, color: 'var(--text-dim)', alignSelf: 'center' }}>+{due.count - SHOWN} more</span>}
        </div>
      )}
    </div>
  );
}
