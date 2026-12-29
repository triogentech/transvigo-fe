import { getPage, get, post, put, del } from './client';
import type { Transaction, TransactionFilters, PaginatedResponse, CreateTransactionBody } from '../types/api.types';
export type { CreateTransactionBody };

export const getTransactions = (_filters?: TransactionFilters): Promise<PaginatedResponse<Transaction>> =>
  getPage<Transaction>('/api/transactions', { page: 1, pageSize: 100 });

export const getTransactionById = (id: string) => get<Transaction>(`/api/transactions/${id}`);
export const createTransaction = (body: CreateTransactionBody) => post<Transaction>('/api/transactions', body);
export const updateTransaction = (id: string, body: Partial<CreateTransactionBody>) =>
  put<Transaction>(`/api/transactions/${id}`, body);
export const deleteTransaction = (id: string) => del<void>(`/api/transactions/${id}`);

export interface TransactionImportReport {
  dryRun: boolean; willAdd: number; alreadyThere: number; spent: number; moved: number;
  flagged: { row: number; date: string; particular: string; amount: number; reason: string }[];
  skipped: { row: number; reason: string }[];
  account?: { name: string; paidCount: number; paid: number; receivedCount: number; received: number; balanceNow: number; balanceAfter: number; shortBy: number } | null;
}
export const importTransactions = (dryRun: boolean, rows: import('../lib/txn-sheet-parse').TxnRowIn[], account?: { accountId: string; accountNames: string[] }) =>
  post<TransactionImportReport>('/api/transactions/import', { dryRun, rows, ...account });

export interface TransactionCheck {
  category: string | null;
  warnings: string[];
  trip: { id: string; tripNumber: string; vehicleNumber: string } | null;
}
export const checkTransaction = (q: { description: string; to: string; date: string; amount?: number }) =>
  get<TransactionCheck>('/api/transactions/check', q);
