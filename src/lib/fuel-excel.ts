import readXlsxFile from 'read-excel-file/browser';
import { parseFuelSheet, type FuelSheet } from './fuel-sheet-parse';

export { toIsoDay, type FuelRowIn, type PaymentRowIn, type DateFix, type FuelSheet } from './fuel-sheet-parse';

export interface Workbook { name: string; rows: unknown[][] }

/** Every tab of the workbook, so the page can let the user pick the vendor's tab. */
export async function readWorkbook(file: File): Promise<Workbook[]> {
  return (await readXlsxFile(file)).map((s) => ({ name: s.sheet, rows: s.data as unknown[][] }));
}

export const readTab = (rows: unknown[][]): FuelSheet => parseFuelSheet(rows);
