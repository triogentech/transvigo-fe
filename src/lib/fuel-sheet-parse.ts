// Pure reading of a fuel vendor's sheet (no imports, so it can be tested on its own).

export interface FuelRowIn { rowNo: number; date: unknown; vehicleNo: unknown; litres: unknown; rate: unknown; amount: unknown; tripNo?: unknown }
export interface PaymentRowIn { rowNo: number; paidOn: string; amount: number; mode: string | null }
/** A date the reader changed. reason: swapped = day and month were the wrong way round; row-above = the cell had no readable date, so the date of the row above is used. */
export interface DateFix { rowNo: number; kind: 'fuel' | 'payment'; from: string; to: string; reason: 'swapped' | 'row-above' | 'out-of-order' }
export interface FuelSheet { fuel: FuelRowIn[]; payments: PaymentRowIn[]; dateFixes: DateFix[] }

const norm = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const isBlank = (v: unknown) => v === null || v === undefined || String(v).trim() === '';
const pad = (n: number | string) => String(n).padStart(2, '0');

const valid = (y: number, m: number, d: number): string | null => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};

/** A cell as YYYY-MM-DD: a real date, an Excel serial number, day-first text ("14/10/2026", "15-07-26", "5.6.2026") or ISO text. */
export function toIsoDay(v: unknown): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10); // the reader gives UTC midnight
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000).toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return valid(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s);
  if (!m) return null;
  const year = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]); // "15/07/26" is 2026
  return valid(year, Number(m[2]), Number(m[1]));
}

const toNumber = (v: unknown): number | null => {
  if (typeof v === 'number') return v;
  const c = String(v ?? '').replace(/[₹,\s]/g, '');
  return /^-?\d+(\.\d+)?$/.test(c) ? Number(c) : null;
};

const dayNumber = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86_400_000;

/**
 * The sheets were typed day-first, but a real date cell often holds day and month the wrong way round
 * (1 Nov stored as 11 Jan), sometimes for a whole run of rows. Cells that cannot be mistaken (text such as "14/10/2026",
 * or a day above 12) are anchors. A real date with a day of 12 or less is moved only when, as stored, it falls outside
 * the anchors on either side of it (the sheet runs oldest to newest). Swapped if that fits; if neither reading fits it
 * takes the date of the anchor before it. Every change is listed for the user to check.
 */
function fixSwappedDates(cells: { rowNo: number; iso: string | null; real: boolean }[], kind: DateFix['kind']): DateFix[] {
  const fixes: DateFix[] = [];
  const known = cells.filter((c): c is { rowNo: number; iso: string; real: boolean } => c.iso !== null);
  const sure = (c: { iso: string; real: boolean }) => !c.real || Number(c.iso.slice(8, 10)) > 12 || c.iso.slice(5, 7) === c.iso.slice(8, 10);
  const SLACK = 4;
  known.forEach((c, i) => {
    if (sure(c)) return;
    const day = Number(c.iso.slice(8, 10)), month = Number(c.iso.slice(5, 7));
    const prev = [...known.slice(0, i)].reverse().find(sure), next = known.slice(i + 1).find(sure);
    if (!prev && !next) return;
    const swapped = valid(Number(c.iso.slice(0, 4)), day, month) ?? c.iso; // month <- day, day <- month
    const fits = (iso: string) => (!prev || dayNumber(iso) >= dayNumber(prev.iso) - SLACK) && (!next || dayNumber(iso) <= dayNumber(next.iso) + SLACK);
    if (fits(c.iso)) return;
    const to = fits(swapped) ? swapped : prev?.iso;
    if (!to) return;
    fixes.push({ rowNo: c.rowNo, kind, from: c.iso, to, reason: fits(swapped) ? 'swapped' : 'out-of-order' });
    c.iso = to;
  });
  return fixes;
}

/**
 * Reads one sheet of the client's ledger. Works for both layouts: the fuel table with the payments beside it
 * (DATE, VEHICLE NO, DIESEL QUANTITY, RATE, AMOUNT ... Tran Date, PAYMENT MODE, Amount), and a tab holding only fuel or only payments.
 * Columns are found by their heading; a title row above the headings is fine.
 */
export function parseFuelSheet(rows: unknown[][]): FuelSheet {
  const isDateHead = (h: string) => ['date', 'transdate', 'trandate', 'paymentdate', 'paiddate'].includes(h);
  const headIdx = rows.slice(0, 12).findIndex((r) => r.some((c) => isDateHead(norm(c))));
  if (headIdx < 0) throw new Error('Could not find a header row (DATE, or TRANS DATE for payments)');
  const head = rows[headIdx]!.map(norm);
  const find = (test: (h: string) => boolean, from = -1, to = head.length) => head.findIndex((h, i) => i > from && i < to && h !== '' && test(h));
  const payDate = find((h) => h !== 'date' && isDateHead(h));
  const date = find((h) => h === 'date');
  const vehicle = find((h) => h.startsWith('vehicle'));
  const hasFuel = date >= 0 && vehicle >= 0;
  const litres = find((h) => h.includes('quantity') || h.includes('ltr') || h.includes('litre'));
  const rate = find((h) => h === 'rate');
  const amount = find((h) => h.includes('amount'), -1, payDate >= 0 ? payDate : head.length);
  const trip = find((h) => h.includes('trip'));
  const payAmount = payDate >= 0 ? find((h) => h.includes('amount'), payDate) : -1;
  const payMode = payDate >= 0 ? find((h) => h.includes('mode'), payDate - 1) : -1;
  if (!hasFuel && payDate < 0) throw new Error('The sheet needs DATE and VEHICLE NO columns, or TRANS DATE and AMOUNT for payments');
  if (hasFuel && (litres < 0 || rate < 0)) throw new Error('The sheet needs DIESEL QUANTITY and RATE columns');

  const fuel: FuelRowIn[] = [];
  const payments: PaymentRowIn[] = [];
  const fuelDates: { rowNo: number; iso: string | null; real: boolean }[] = [];
  const payDates: { rowNo: number; iso: string | null; real: boolean }[] = [];
  const fuelRef = new Map<number, FuelRowIn>();
  const payRef = new Map<number, PaymentRowIn>();
  rows.slice(headIdx + 1).forEach((r, i) => {
    const rowNo = headIdx + i + 2; // as Excel numbers it
    if (hasFuel && !isBlank(r[vehicle])) {
      const iso = toIsoDay(r[date]);
      const row: FuelRowIn = { rowNo, date: iso ?? r[date], vehicleNo: r[vehicle], litres: r[litres], rate: r[rate], amount: amount >= 0 ? r[amount] : '', tripNo: trip >= 0 ? r[trip] : undefined };
      fuel.push(row); fuelRef.set(rowNo, row);
      fuelDates.push({ rowNo, iso, real: r[date] instanceof Date });
    }
    if (payDate >= 0 && payAmount >= 0) {
      const iso = toIsoDay(r[payDate]);
      const money = toNumber(r[payAmount]);
      if (iso && money && money > 0) {
        const mode = payMode >= 0 && !isBlank(r[payMode]) ? String(r[payMode]).trim() : null;
        const row: PaymentRowIn = { rowNo, paidOn: iso, amount: money, mode };
        payments.push(row); payRef.set(rowNo, row);
        payDates.push({ rowNo, iso, real: r[payDate] instanceof Date });
      }
    }
  });
  // A real bill whose date cell holds a typo or a note ("20/06/206", "CLAIM BY ... PUMP") still counts towards the balance:
  // it takes the date of the row above and is listed, so it can be corrected. Footer rows (no rate) are not bills.
  const rowAbove: DateFix[] = [];
  let lastDay: string | null = null;
  for (const row of fuel) {
    if (typeof row.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.date)) { lastDay = row.date; continue; }
    const looksLikeBill = (toNumber(row.litres) ?? 0) > 0 && (toNumber(row.rate) ?? 0) > 0 && /\d/.test(String(row.vehicleNo));
    if (looksLikeBill && lastDay) { rowAbove.push({ rowNo: row.rowNo, kind: 'fuel', from: String(row.date ?? ''), to: lastDay, reason: 'row-above' }); row.date = lastDay; }
  }
  const dateFixes = [...fixSwappedDates(fuelDates, 'fuel'), ...fixSwappedDates(payDates, 'payment'), ...rowAbove];
  for (const f of dateFixes) {
    if (f.kind === 'fuel') fuelRef.get(f.rowNo)!.date = f.to; else payRef.get(f.rowNo)!.paidOn = f.to;
  }
  return { fuel, payments, dateFixes };
}
