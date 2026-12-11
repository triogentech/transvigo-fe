import { del, get, post, put } from './client';
import type { CreateFuelLogBody } from '../types/api.types';

export interface StatementFuelRow { id: string; vehicleId: string | null; tripId: string | null; date: string; vehicleNumber: string; litres: number; rate: number; amount: number; tripNumber: string | null }
export interface StatementPaymentRow { id: string; paidOn: string; amount: number; mode: string | null; reference: string | null }
export interface FuelStatement {
  station: { id: string; name: string; vendorCode: string };
  from: string | null;
  to: string | null;
  fuel: StatementFuelRow[];
  payments: StatementPaymentRow[];
  totals: { litres: number; amount: number; paid: number };
  openingBalance: number;
  balance: number;
  /** Totals of just the rows the column filters leave on screen; null when no column filter is on. */
  filtered: { litres: number; amount: number; paid: number } | null;
}

export interface StatementFilters { vehicleNumber?: string; tripNumber?: string; payment?: string }

// The range is plain calendar days (YYYY-MM-DD), not moments: the fuel and payment dates have no time.
export const getFuelStatement = (stationId: string, from?: string, to?: string, f: StatementFilters = {}) =>
  get<FuelStatement>(`/api/fuel-stations/${stationId}/statement`, { ...(from ? { from } : {}), ...(to ? { to } : {}), ...(f.vehicleNumber ? { vehicleNumber: f.vehicleNumber } : {}), ...(f.tripNumber ? { tripNumber: f.tripNumber } : {}), ...(f.payment ? { payment: f.payment } : {}) });

export const addFuelPayment = (stationId: string, body: { paidOn: string; amount: number; mode?: string | null; reference?: string | null }) =>
  post(`/api/fuel-stations/${stationId}/payments`, body);

export const addFuelEntry = (body: CreateFuelLogBody) => post('/api/fuel-logs', body);
export const updateFuelEntry = (id: string, body: Omit<Partial<CreateFuelLogBody>, 'tripId'> & { tripId?: string | null }) => put(`/api/fuel-logs/${id}`, body);
export const deleteFuelEntry = (id: string) => del(`/api/fuel-logs/${id}`);
export const updateFuelPayment = (id: string, body: { paidOn?: string; amount?: number; mode?: string | null; reference?: string | null }) => put(`/api/fuel-stations/payments/${id}`, body);
export const deleteFuelPayment = (id: string) => del(`/api/fuel-stations/payments/${id}`);

export type { FuelRowIn as ImportRowIn } from "../lib/fuel-sheet-parse";
import type { FuelRowIn as ImportRowIn } from "../lib/fuel-sheet-parse";
export interface ImportReport {
  dryRun: boolean;
  willAdd: number;
  skipped: { rowNo: number; reason: string }[];
  unknownVehicles: string[];
  unknownTrips: string[];
  mismatches: { rowNo: number; typed: number; expected: number }[];
  alreadyThere: number;
}
export const importFuelRows = (fuelStationId: string, dryRun: boolean, rows: ImportRowIn[]) =>
  post<ImportReport>('/api/fuel-logs/import', { fuelStationId, dryRun, rows });
