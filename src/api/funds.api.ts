import { get, post, put } from './client';

export type CashKind = 'received' | 'spent' | 'davender_direct' | 'card';
export interface CashEntry {
  id: string; ref: string; date: string; kind: CashKind; party: string; fromDavender: boolean; amount: number; method: string | null;
  bankRef: string; description: string; category: string; proofUrl: string | null; recordedBy: string;
  cancelled: { by: string; reason: string } | null;
}
export interface CashStart { openingBalance: number; openingDate: string }
export interface CashBook { start: CashStart | null; needsFix: number; entries: CashEntry[]; manage: boolean }

export const getCashBook = () => get<CashBook>('/api/funds/cashbook');
export const saveCashStart = (body: CashStart) => put<{ id: string }>('/api/funds/start', body);
export const addCashEntry = (body: object) => post<{ id: string }>('/api/funds/entries', body);
export const cancelCashEntry = (id: string, reason: string) => post(`/api/funds/entries/${id}/cancel`, { reason });
export const addCashProof = (id: string, file: File) => {
  const body = new FormData();
  body.append('file', file);
  return post(`/api/funds/entries/${id}/proof`, body);
};
