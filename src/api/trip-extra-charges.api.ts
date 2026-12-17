import { del, get, post, put } from './client';

export type ExtraChargeType = 'parking' | 'halting' | 'toll' | 'other' | 'penalty';
export const EXTRA_CHARGE_LABEL: Record<ExtraChargeType, string> = { parking: 'Parking', halting: 'Halting', toll: 'Toll', other: 'Other extra expense', penalty: 'Penalty (less)' };

export interface ExtraCharge { id: string; tripId: string; type: ExtraChargeType; amount: number; chargeDate: string; remark: string | null }
export interface ExtraChargeBody { type: ExtraChargeType; amount: number; chargeDate: string; remark?: string | null }

export const getExtraCharges = (tripId: string) => get<{ data: ExtraCharge[]; total: number }>(`/api/trips/${tripId}/extra-charges`);
export const addExtraCharge = (tripId: string, body: ExtraChargeBody) => post<ExtraCharge>(`/api/trips/${tripId}/extra-charges`, body);
export const updateExtraCharge = (chargeId: string, body: Partial<ExtraChargeBody>) => put<ExtraCharge>(`/api/trips/extra-charges/${chargeId}`, body);
export const deleteExtraCharge = (chargeId: string) => del(`/api/trips/extra-charges/${chargeId}`);
