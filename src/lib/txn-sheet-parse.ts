/** Picks the payment columns out of an uploaded or pasted sheet. The server checks and sorts the rows. */
export interface TxnRowIn { row: number; date: string; particular: string; amount: string; by: string; to: string }

const COLUMNS: Record<keyof Omit<TxnRowIn, 'row'>, RegExp> = {
  date: /^date$/i,
  particular: /^(particulars?|details|description)$/i,
  amount: /^amount$/i,
  by: /^(transferred by|from|paid by)$/i,
  to: /^(transferred to|to|paid to)$/i,
};

const text = (v: unknown): string => {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return v === null || v === undefined ? '' : String(v).trim();
};

/** Text copied from Excel or Google Sheets: one row a line, cells split by tabs (or by wide gaps). */
export const splitPasted = (pasted: string): string[][] =>
  pasted.split(/\r?\n/).map((line) => (line.includes('\t') ? line.split('\t') : line.split(/ {4,}/)));

export function parseTxnRows(rows: unknown[][]): TxnRowIn[] {
  const cells = rows.map((r) => r.map(text));
  const head = cells.findIndex((r) => r.some((c) => COLUMNS.date.test(c)) && r.some((c) => COLUMNS.amount.test(c)));
  if (head < 0) throw new Error('No header row found. The first row needs DATE, PARTICULAR, AMOUNT, TRANSFERRED BY and TRANSFERRED TO.');
  const at = Object.fromEntries(Object.entries(COLUMNS).map(([k, re]) => [k, cells[head]!.findIndex((c) => re.test(c))])) as Record<keyof typeof COLUMNS, number>;
  if (at.particular < 0) throw new Error('The sheet needs a PARTICULAR column.');
  return cells
    .map((r, i) => ({ row: i + 1, date: r[at.date] ?? '', particular: r[at.particular] ?? '', amount: r[at.amount] ?? '', by: r[at.by] ?? '', to: r[at.to] ?? '' }))
    .slice(head + 1)
    .filter((r) => r.date || r.particular || r.amount);
}

/** A CSV file's cells. Quoted cells may hold commas, line breaks and doubled quotes. */
export function splitCsv(text: string): string[][] {
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === ',') { rows[rows.length - 1]!.push(cell); cell = ''; }
    else if (c === '\n') { rows[rows.length - 1]!.push(cell); cell = ''; rows.push([]); }
    else cell += c;
  }
  rows[rows.length - 1]!.push(cell);
  return rows;
}
