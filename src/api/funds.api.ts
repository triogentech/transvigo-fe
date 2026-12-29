import { get, post, put } from './client';

export interface FundAccount { id: string; name: string; openingBalance: number; openingDate: string; balance: number; cashierIds?: string[] }
export interface FundEntry {
  id: string; ref: string; date: string; type: 'received' | 'paid'; amount: number; party: string; method: string | null;
  bankRef: string; description: string; category: string; proofUrl: string | null; recordedBy: string; balanceAfter: number;
  cancelled: { by: string; reason: string; at: string } | null;
}
export interface FundAccounts { accounts: FundAccount[]; users: Array<{ id: string; username: string; role: string }>; manage: boolean }

export const getFundAccounts = () => get<FundAccounts>('/api/funds/accounts');
export const getFundLedger = (id: string) => get<{ account: FundAccount; entries: FundEntry[] }>(`/api/funds/accounts/${id}`);
export const saveFundAccount = (id: string | null, body: object) =>
  id ? put<{ id: string }>(`/api/funds/accounts/${id}`, body) : post<{ id: string }>('/api/funds/accounts', body);
export const addFundEntry = (accountId: string, body: object) => post<{ id: string }>(`/api/funds/accounts/${accountId}/entries`, body);
export const cancelFundEntry = (id: string, reason: string) => post(`/api/funds/entries/${id}/cancel`, { reason });
export const addFundProof = (id: string, file: File) => {
  const body = new FormData();
  body.append('file', file);
  return post(`/api/funds/entries/${id}/proof`, body);
};
