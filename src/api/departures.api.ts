import { get, put } from './client';

export interface Departure {
  tripId: string; vehicleId: string; vehicleNumber: string; tripNumber: string;
  tripStatus: 'in_transit' | 'completed' | 'idle';
  completedAt: string | null; idleDays: number | null;
  estimatedEndTime: string;
  /** Pre-filled, never blank: the saved date, else the day the vehicle is free. */
  nextDepartureDate: string; dateSaved: boolean; dateBeforeAvailable: boolean;
  startPoint: string; endPoint: string; routeEdited: boolean; currentRoute: string;
  loadProvider: { id: string; name: string } | null;
}

/** A vehicle idle for more than 10 days: not being planned. */
export interface NotInUse { vehicleId: string; vehicleNumber: string; tripId: string; tripNumber: string; lastRoute: string; completedAt: string; idleDays: number }

export const getDepartures = () => get<{ data: Departure[]; notInUse: NotInUse[] }>('/api/trips/departures');
export const saveDeparturePlanning = (items: Array<{ tripId: string; nextDepartureDate?: string; loadProviderId?: string | null }>) =>
  put<{ message: string }>('/api/trips/departures', { items });
export const updateDeparture = (tripId: string, body: { removed: true } | { startPoint: string | null; endPoint: string | null }) =>
  put<{ message: string }>(`/api/trips/departures/${tripId}`, body);
