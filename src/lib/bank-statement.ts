// Reads the statement (mutasi) a bank lets you download. Every bank lays its file
// out differently, so the columns are found by their headings.

export type Cell = string | number | Date | null | undefined;

export type StatementLine = {
  /** Midnight UTC of the day, like every date in the books. */
  date: Date;
  description: string;
  /** Money in is positive, money out is negative. */
  amount: number;
  balance: number | null;
};

export type Statement = {
  /** Oldest first. */
  lines: StatementLine[];
  /** Rows that had a date but couldn't be read, or that the bank still calls pending. */
  skipped: number;
  periodStart: Date;
  periodEnd: Date;
  /** Lines whose amount doesn't fit the balance next to them; null without balances. */
  wrongBalances: number | null;
};

export type StatementProblem = "NO_COLUMNS" | "NO_LINES" | "NO_DIRECTION";

export class StatementError extends Error {
  constructor(readonly problem: StatementProblem) {
    super(problem);
  }
}

const cents = (n: number) => Math.round(n * 100) / 100;
const text = (cell: Cell) =>
  cell === null || cell === undefined || cell instanceof Date
    ? ""
    : String(cell).replace(/\s+/g, " ").replace(/^'/, "").trim();

// ── Files ───────────────────────────────────────────────────────────────────

function splitRow(line: string, separator: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (line[i + 1] === '"') cell += line[++i];
      else quoted = false;
    } else if (c === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (c === separator) {
      cells.push(cell);
      cell = "";
    } else cell += c;
  }
  return [...cells, cell];
}

/** The rows of a CSV file, whichever separator it uses. */
export function csvRows(content: string): string[][] {
  const lines = content.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  const attempts = [",", ";", "\t", "|"].map((s) => lines.map((line) => splitRow(line, s)));
  return attempts.find((rows) => findColumns(rows)) ?? attempts[0];
}

// ── Columns ─────────────────────────────────────────────────────────────────

const HEADINGS = {
  marker: /^((db|d|debet|debit)\s*[/-]\s*(cr|k|c|kredit|credit)|(cr|k|c|kredit|credit)\s*[/-]\s*(db|d|debet|debit)|dk|jenis|tipe|type)\.?$/,
  date: /tanggal|^tgl|date/,
  debit: /^(mutasi )?(debet|debit|db)\b|pengeluaran|uang keluar|withdrawal/,
  credit: /^(mutasi )?(kredit|credit|cr)\b|pemasukan|penerimaan|uang masuk|deposit/,
  balance: /saldo|balance/,
  amount: /jumlah|nominal|amount|^mutasi|nilai/,
  description: /keterangan|uraian|deskripsi|description|remark|berita|catatan|^transaksi$|detail/,
};

type Columns = {
  row: number;
  date: number;
  marker: number;
  debit: number;
  credit: number;
  amount: number;
  balance: number;
  description: number[];
};

export function findColumns(rows: Cell[][]): Columns | null {
  for (let row = 0; row < Math.min(rows.length, 80); row++) {
    const found: Columns = {
      row,
      date: -1,
      marker: -1,
      debit: -1,
      credit: -1,
      amount: -1,
      balance: -1,
      description: [],
    };
    rows[row].forEach((cell, i) => {
      const heading = text(cell).toLowerCase();
      // A heading is a word or two. A sentence that mentions a date isn't one.
      if (!heading || heading.length > 40) return;
      for (const [name, looks] of Object.entries(HEADINGS)) {
        if (!looks.test(heading)) continue;
        if (name === "description") found.description.push(i);
        else if (found[name as "date"] === -1) found[name as "date"] = i;
        return;
      }
    });
    const money = found.amount !== -1 || (found.debit !== -1 && found.credit !== -1);
    if (found.date !== -1 && money) return found;
  }
  return null;
}

// ── Values ──────────────────────────────────────────────────────────────────

const IN = /^(cr|c|k|kredit|credit)$/i;
const OUT = /^(db|d|debet|debit)$/i;

/** 1 for money in, -1 for money out, 0 when the word says neither. */
const direction = (word: string) => (IN.test(word) ? 1 : OUT.test(word) ? -1 : 0);

/** "1.250.000,50", "1,250,000.50 CR", "(500.000)" or a number from Excel. */
export function readAmount(cell: Cell): { value: number; sign: number } | null {
  if (typeof cell === "number") return { value: cents(cell), sign: 0 };
  let s = text(cell).replace(/^(rp|idr)\.?\s*/i, "");
  const word = /\s*(cr|db|k|d|c)\.?$/i.exec(s);
  const sign = word ? direction(word[1]) : 0;
  if (word) s = s.slice(0, word.index);
  const negative = /^\(.*\)$/.test(s) || /^-|-$/.test(s);
  s = s.replace(/[()+\-\s]/g, "");
  if (!/^\d[\d.,]*$/.test(s)) return null;
  // The last separator is the decimal one only when one or two digits follow it.
  const decimals = /[.,](\d{1,2})$/.exec(s);
  const whole = (decimals ? s.slice(0, decimals.index) : s).replace(/[.,]/g, "");
  const value = Number(`${whole || 0}.${decimals?.[1] ?? 0}`);
  return { value: negative ? -value : value, sign };
}

const MONTHS = ["jan", "feb", "mar", "apr", "mei", "jun", "jul", "agu", "sep", "okt", "nov", "des"];
const ENGLISH: Record<string, string> = { may: "mei", aug: "agu", ags: "agu", oct: "okt", dec: "des" };

type DayParts = { day: number; month: number; year: number | null };

function readDate(cell: Cell, monthFirst: boolean): DayParts | null {
  if (cell instanceof Date) {
    if (Number.isNaN(cell.getTime())) return null;
    return { day: cell.getUTCDate(), month: cell.getUTCMonth() + 1, year: cell.getUTCFullYear() };
  }
  const s = text(cell);
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(s);
  if (m) return valid(Number(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{1,2})[-/. ]([a-z]{3,9})\.?(?:[-/. ,]+(\d{4}|\d{2})(?!\d))?/i.exec(s);
  if (m) {
    const name = m[2].slice(0, 3).toLowerCase();
    const month = MONTHS.indexOf(ENGLISH[name] ?? name) + 1;
    return valid(Number(m[1]), month, fullYear(m[3]));
  }
  m = /^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{4}|\d{2}))?(?![\d.,])/.exec(s);
  if (!m) return null;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return monthFirst ? valid(b, a, fullYear(m[3])) : valid(a, b, fullYear(m[3]));
}

const fullYear = (y: string | undefined) => (y ? (y.length === 2 ? 2000 : 0) + Number(y) : null);

function valid(day: number, month: number, year: number | null): DayParts | null {
  // Without a year, 29 February has to be allowed.
  const d = new Date(Date.UTC(year ?? 2024, month - 1, day));
  return month >= 1 && d.getUTCMonth() === month - 1 && d.getUTCDate() === day
    ? { day, month, year }
    : null;
}

const toDate = (p: DayParts, year: number) => new Date(Date.UTC(year, p.month - 1, p.day));

/** "Periode : 01/12/2026 - 31/12/2026", which some banks print above the table. */
function findPeriod(rows: Cell[][]) {
  for (const row of rows) {
    const line = row.map(text).join(" ");
    if (!/period/i.test(line)) continue;
    const days = [
      ...line.matchAll(/\d{4}-\d{2}-\d{2}|\d{1,2}[-/. ](?:\d{1,2}|[a-z]{3,9})[-/. ]\d{4}/gi),
    ].flatMap((m) => {
      const p = readDate(m[0], false);
      return p?.year ? [toDate(p, p.year)] : [];
    });
    if (days.length >= 2 && days[0] <= days[1]) return { start: days[0], end: days[1] };
  }
  return null;
}

// ── The statement ───────────────────────────────────────────────────────────

/** How many amounts don't explain the step from one balance to the next. */
function misfits(lines: StatementLine[]) {
  let wrong = 0;
  for (let i = 1; i < lines.length; i++) {
    const [a, b] = [lines[i - 1].balance, lines[i].balance];
    if (a !== null && b !== null && Math.abs(b - a - lines[i].amount) > 0.011) wrong++;
  }
  return wrong;
}

/** `today` settles the year of dates that are written without one. */
export function readStatement(rows: Cell[][], today: Date): Statement {
  const columns = findColumns(rows);
  if (!columns) throw new StatementError("NO_COLUMNS");
  const body = rows.slice(columns.row + 1);
  const period = findPeriod(rows);

  // Day first, unless that is impossible for some row and month first never is.
  const dates = body.map((r) => r[columns.date]).filter((c) => typeof c === "string" && /\d/.test(c));
  const unreadable = (monthFirst: boolean) => dates.filter((c) => !readDate(c, monthFirst)).length;
  const monthFirst = unreadable(true) < unreadable(false);

  type Row = StatementLine & { sign: number };
  const read: Row[] = [];
  let skipped = 0;
  for (const cells of body) {
    const description = [
      ...new Set(columns.description.map((i) => text(cells[i])).filter((t) => t && t !== "-")),
    ].join(" · ");
    const day = readDate(cells[columns.date], monthFirst);
    if (!day) {
      if (/^pend/i.test(text(cells[columns.date]))) skipped++;
      continue; // a total, a note, or an empty row
    }

    let amount: { value: number; sign: number } | null;
    if (columns.debit !== -1 && columns.credit !== -1) {
      const out = Math.abs(readAmount(cells[columns.debit])?.value ?? 0);
      const into = Math.abs(readAmount(cells[columns.credit])?.value ?? 0);
      amount = out || into ? { value: cents(into - out), sign: into >= out ? 1 : -1 } : null;
    } else {
      amount = readAmount(cells[columns.amount]);
      if (amount && !amount.sign) {
        // The word may have a column of its own, or stand unnamed beside the amount.
        const sign =
          direction(text(cells[columns.marker])) || direction(text(cells[columns.amount + 1]));
        amount = { ...amount, sign };
      }
      if (amount?.sign) amount = { value: Math.abs(amount.value) * amount.sign, sign: amount.sign };
      else if (amount && amount.value < 0) amount = { ...amount, sign: -1 };
    }
    if (!amount || amount.value === 0) {
      // "Saldo awal" is not a transaction.
      if (!/saldo|balance/i.test(description)) skipped++;
      continue;
    }

    let year = day.year;
    if (year === null) {
      const last = period?.end ?? today;
      year = last.getUTCFullYear();
      if (toDate(day, year) > last) year--;
    }
    const balance = columns.balance === -1 ? null : readAmount(cells[columns.balance]);
    read.push({
      date: toDate(day, year),
      description,
      amount: amount.value,
      sign: amount.sign,
      balance: balance && (balance.sign === -1 ? -Math.abs(balance.value) : balance.value),
    });
  }
  if (read.length === 0) throw new StatementError("NO_LINES");

  // Oldest first, also when the bank lists the newest first.
  const reversed = [...read].reverse();
  const newestFirst = read[0].date > read[read.length - 1].date;
  // One day only: the balances tell which way it runs.
  const oneDay = read.every((l) => l.date.getTime() === read[0].date.getTime());
  const ordered = newestFirst || (oneDay && misfits(reversed) < misfits(read)) ? reversed : read;

  // Nothing says in or out, and nothing is negative. That is only right when all of
  // it came in, which the balances have to confirm.
  if (ordered.every((l) => l.sign === 0)) {
    const confirmed = ordered.length > 1 && ordered.every((l) => l.balance !== null);
    if (!confirmed || misfits(ordered) > 0) throw new StatementError("NO_DIRECTION");
  }

  const lines = ordered.map(({ date, description, amount, balance }) => ({
    date,
    description,
    amount,
    balance,
  }));
  const times = lines.map((l) => l.date.getTime());
  const first = new Date(Math.min(...times));
  const last = new Date(Math.max(...times));
  return {
    lines,
    skipped,
    periodStart: period && period.start < first ? period.start : first,
    periodEnd: period && period.end > last ? period.end : last,
    wrongBalances: lines.some((l) => l.balance !== null) ? misfits(lines) : null,
  };
}
