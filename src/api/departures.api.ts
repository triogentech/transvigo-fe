import { get, put } from './client';

export interface Departure {
  tripId: string; vehicleId: string; vehicleNumber: string; plannedDate: string;
  startPoint: string; endPoint: string; routeEdited: boolean;
  lastTripNumber: string; lastTripRoute: string; lastTripStatus: string;
}

export const getDepartures = (removed = false) => get<{ data: Departure[] }>('/api/trips/departures', removed ? { removed: 'true' } : {});
export const updateDeparture = (tripId: string, body: { removed: boolean } | { startPoint: string | null; endPoint: string | null }) =>
  put<{ message: string }>(`/api/trips/departures/${tripId}`, body);
