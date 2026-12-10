import { get, post } from './client';
import type { CreateFuelLogBody } from '../types/api.types';

export interface StatementFuelRow { date: string; vehicleNumber: string; litres: number; rate: number; amount: number; tripNumber: string | null }
export interface StatementPaymentRow { paidOn: string; amount: number; mode: string | null; reference: string | null }
export interface FuelStatement {
  station: { id: string; name: string; vendorCode: string };
  from: string | null;
  to: string | null;
  fuel: StatementFuelRow[];
  payments: StatementPaymentRow[];
  totals: { litres: number; amount: number; paid: number };
  openingBalance: number;
  balance: number;
}

// The range is plain calendar days (YYYY-MM-DD), not moments: the fuel and payment dates have no time.
export const getFuelStatement = (stationId: string, from?: string, to?: string) =>
  get<FuelStatement>(`/api/fuel-stations/${stationId}/statement`, { ...(from ? { from } : {}), ...(to ? { to } : {}) });

export const addFuelPayment = (stationId: string, body: { paidOn: string; amount: number; mode?: string | null; reference?: string | null }) =>
  post(`/api/fuel-stations/${stationId}/payments`, body);

export const addFuelEntry = (body: CreateFuelLogBody) => post('/api/fuel-logs', body);

export interface ImportRowIn { rowNo: number; date: unknown; vehicleNo: unknown; litres: unknown; rate: unknown; amount: unknown; tripNo?: unknown }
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
