import { readSheet } from 'read-excel-file/browser';
import type { ImportRowIn } from '../api/fuel-statement.api';

export interface PaymentRowIn { rowNo: number; paidOn: string; amount: number }
export interface FuelSheet { fuel: ImportRowIn[]; payments: PaymentRowIn[] }

const norm = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const isBlank = (v: unknown) => v === null || v === undefined || String(v).trim() === '';

/** A cell as YYYY-MM-DD: a real date, an Excel serial number, "14/10/2026" (day first) or ISO text. null if it is none of these. */
export function toIsoDay(v: unknown): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10); // the reader gives UTC midnight
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000).toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  return m ? `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}` : null;
}

const toNumber = (v: unknown): number | null => {
  if (typeof v === 'number') return v;
  const c = String(v ?? '').replace(/[₹,\s]/g, '');
  return /^-?\d+(\.\d+)?$/.test(c) ? Number(c) : null;
};

/**
 * Reads the client's sheet: the fuel table (DATE, VEHICLE NO, DIESEL QUANTITY, RATE, AMOUNT, trip id) and, beside it,
 * the payments (TRANS DATE, AMOUNT). Columns are found by their heading, so their order and extra columns do not matter.
 */
export function parseFuelSheet(rows: unknown[][]): FuelSheet {
  const headIdx = rows.findIndex((r) => r.some((c) => norm(c) === 'date'));
  if (headIdx < 0) throw new Error('Could not find a header row with DATE and VEHICLE NO');
  const head = rows[headIdx]!.map(norm);
  const col = (test: (h: string) => boolean, after = -1) => head.findIndex((h, i) => i > after && h !== '' && test(h));
  const payDate = col((h) => h === 'transdate' || h === 'paymentdate' || h === 'paiddate');
  const date = col((h) => h === 'date');
  const vehicle = col((h) => h.startsWith('vehicle'));
  if (date < 0 || vehicle < 0) throw new Error('The sheet needs DATE and VEHICLE NO columns');
  const litres = col((h) => h.includes('quantity') || h.includes('ltr') || h.includes('litre'));
  const rate = col((h) => h === 'rate');
  const amountEnd = payDate >= 0 ? payDate : head.length;
  const amount = head.findIndex((h, i) => i < amountEnd && h.startsWith('amount'));
  const trip = col((h) => h.includes('trip'));
  const payAmount = payDate >= 0 ? col((h) => h.startsWith('amount'), payDate) : -1;

  const fuel: ImportRowIn[] = [];
  const payments: PaymentRowIn[] = [];
  rows.slice(headIdx + 1).forEach((r, i) => {
    const rowNo = headIdx + i + 2; // the row number as Excel shows it
    if (!isBlank(r[vehicle])) fuel.push({ rowNo, date: toIsoDay(r[date]) ?? r[date], vehicleNo: r[vehicle], litres: r[litres], rate: r[rate], amount: amount >= 0 ? r[amount] : '', tripNo: trip >= 0 ? r[trip] : undefined });
    if (payDate >= 0 && payAmount >= 0) {
      const paidOn = toIsoDay(r[payDate]);
      const money = toNumber(r[payAmount]);
      if (paidOn && money && money > 0) payments.push({ rowNo, paidOn, amount: money });
    }
  });
  return { fuel, payments };
}

export async function readFuelSheet(file: File): Promise<FuelSheet> {
  return parseFuelSheet((await readSheet(file)) as unknown[][]);
}
