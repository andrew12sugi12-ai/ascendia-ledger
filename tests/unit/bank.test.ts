import { describe, expect, it } from "vitest";
import { findByName, matchBank, mergeStatements } from "@/lib/bank-match";
import { csvRows, readAmount, readStatement, StatementError } from "@/lib/bank-statement";

const today = new Date("2027-01-05T00:00:00Z");
const read = (csv: string) => readStatement(csvRows(csv), today);
const short = (csv: string) =>
  read(csv).lines.map((l) => [l.date.toISOString().slice(0, 10), l.amount, l.balance]);

describe("reading an amount", () => {
  it.each([
    ["1.250.000,50", 1250000.5, 0],
    ["1,250,000.50", 1250000.5, 0],
    ["1,250,000.50 CR", 1250000.5, 1],
    ["1,250,000.50DB", 1250000.5, -1],
    ["Rp 1.500", 1500, 0],
    ["1500", 1500, 0],
    ["2500000.00", 2500000, 0],
    ["(500.000)", -500000, 0],
    ["-500.000", -500000, 0],
    ["500.000-", -500000, 0],
    [750000.25, 750000.25, 0],
  ])("%s", (cell, value, sign) => expect(readAmount(cell)).toEqual({ value, sign }));

  it("refuses what is not a number", () => {
    for (const bad of ["", "-", "abc", "12 Des", null]) expect(readAmount(bad)).toBeNull();
  });
});

describe("reading a statement", () => {
  it("in the style of BCA: no year, the word CR or DB in an unnamed column", () => {
    const s = read(`No. rekening : ,'1234567890
Nama : ,PT CONTOH
Periode : ,20/12/2026 - 04/01/2027
Kode Mata Uang : ,Rp

Tanggal Transaksi,Keterangan,Cabang,Jumlah,,Saldo
'28/12,"TRSF E-BANKING CR 2812/FTSCY TOKO MAJU, JAYA",'0000,"1,500,000.00",CR,"11,500,000.00"
'31/12,BIAYA ADM,'0000,"15,000.00",DB,"11,485,000.00"
'02/01,TARIKAN ATM,'0000,"500,000.00",DB,"10,985,000.00"
PEND,KARTU DEBIT,'0000,"100,000.00",DB,"10,885,000.00"

Saldo Awal : ,"10,000,000.00"
Mutasi Kredit : ,"1,500,000.00",1`);
    expect(s.lines.map((l) => [l.date.toISOString().slice(0, 10), l.amount])).toEqual([
      ["2026-12-28", 1500000],
      ["2026-12-31", -15000],
      ["2027-01-02", -500000],
    ]);
    expect(s.lines[0].description).toBe("TRSF E-BANKING CR 2812/FTSCY TOKO MAJU, JAYA");
    expect(s.skipped).toBe(1);
    expect(s.wrongBalances).toBe(0);
    expect(s.periodStart.toISOString().slice(0, 10)).toBe("2026-12-20");
    expect(s.periodEnd.toISOString().slice(0, 10)).toBe("2027-01-04");
  });

  it("in the style of Mandiri: a debit and a credit column", () => {
    expect(
      short(`Account No,Date,Val. Date,Transaction Code,Description,Description,Reference No.,Debit,Credit
123,01/12/26,01/12/26,9001,SETORAN,TOKO A,1,.00,"2,000,000.00"
123,13/12/26,13/12/26,9002,BAYAR,PT B,2,"750,000.00",.00`)
    ).toEqual([
      ["2026-12-01", 2000000, null],
      ["2026-12-13", -750000, null],
    ]);
  });

  it("with semicolons, Indonesian numbers and the newest line on top", () => {
    const s = read(`TANGGAL;URAIAN;DEBET;KREDIT;SALDO
31 Des 2026;Biaya admin;12.500,00;0,00;4.987.500,00
30 Des 2026;Transfer masuk;0,00;5.000.000,00;5.000.000,00`);
    expect(s.lines.map((l) => l.amount)).toEqual([5000000, -12500]);
    expect(s.wrongBalances).toBe(0);
  });

  it("with one amount column and a Db/Cr column", () => {
    expect(
      short(`Posting Date,Description,Amount,Db/Cr,Balance
2026-12-05,A,100000,K,100000
2026-12-06,B,40000,D,60000`)
    ).toEqual([
      ["2026-12-05", 100000, 100000],
      ["2026-12-06", -40000, 60000],
    ]);
  });

  it("with dates written month first", () => {
    expect(short("Date,Description,Amount\n12/05/2026,A,-5\n12/31/2026,B,7").map((l) => l[0])).toEqual([
      "2026-12-05",
      "2026-12-31",
    ]);
  });

  it("from Excel, with real dates and numbers", () => {
    const s = readStatement(
      [["Tanggal", "Keterangan", "Debit", "Kredit"], [new Date("2026-12-07"), "A", null, 250000]],
      today
    );
    expect(s.lines[0]).toMatchObject({ amount: 250000, date: new Date("2026-12-07") });
  });

  it("notices amounts that don't fit the balances", () => {
    expect(
      read("Tanggal,Keterangan,Debit,Kredit,Saldo\n01/12/2026,A,0,100,100\n02/12/2026,B,0,50,175").wrongBalances
    ).toBe(1);
  });

  it("says what is wrong with a file it can't use", () => {
    const problem = (csv: string) => {
      try {
        read(csv);
      } catch (e) {
        return e instanceof StatementError ? e.problem : e;
      }
    };
    expect(problem("a,b\n1,2")).toBe("NO_COLUMNS");
    expect(problem("Tanggal,Keterangan,Debit,Kredit\n")).toBe("NO_LINES");
    // Guessing here could book money that went out as money that came in.
    expect(problem("Tanggal,Keterangan,Jumlah\n01/12/2026,A,100\n02/12/2026,B,50")).toBe("NO_DIRECTION");
    expect(
      problem("Tanggal,Keterangan,Jumlah,Saldo\n01/12/2026,A,100,100\n02/12/2026,B,50,50")
    ).toBe("NO_DIRECTION");
  });
});

describe("matching", () => {
  const at = (id: string, day: number, amount: number) => ({
    id,
    amount,
    date: new Date(Date.UTC(2026, 11, day)),
  });
  const ids = (pairs: { line: { id: string }; entry: { id: string } }[]) =>
    pairs.map((p) => p.line.id + p.entry.id).sort();

  it("pairs the same amount, the nearest day first", () => {
    const r = matchBank([at("a", 10, 500), at("b", 12, 500)], [at("x", 12, 500), at("y", 9, 500)]);
    expect(ids(r.pairs)).toEqual(["ay", "bx"]);
  });

  it("does not pair money in with money out, or days too far apart", () => {
    const r = matchBank([at("a", 1, 500), at("b", 1, 900)], [at("x", 1, -500), at("y", 20, 900)]);
    expect(r.pairs).toEqual([]);
    expect(r.onlyBank).toHaveLength(2);
    expect(r.onlyBooks).toHaveLength(2);
  });

  it("uses every line and entry once", () => {
    const r = matchBank([at("a", 1, 500), at("b", 1, 500)], [at("x", 1, 500)]);
    expect(r.pairs).toHaveLength(1);
    expect(r.onlyBank).toHaveLength(1);
  });

  it("points out a fee, swapped digits and a zero too many", () => {
    const r = matchBank(
      [at("a", 1, 993500), at("b", 2, 1250000), at("c", 3, -300000), at("d", 4, 80000)],
      [at("w", 1, 1000000), at("x", 2, 1520000), at("y", 3, -3000000), at("z", 4, 95000)]
    );
    expect(ids(r.similar)).toEqual(["aw", "bx", "cy"]);
    expect(r.onlyBank.map((l) => l.id)).toEqual(["d"]);
  });
});

describe("files that cover the same days", () => {
  const line = (id: string, day: string, amount: number, description = "TRSF") => ({
    id,
    date: new Date(`2026-12-${day}T00:00:00Z`),
    amount,
    description,
  });
  const ids = (files: ReturnType<typeof line>[][]) => mergeStatements(files).map((l) => l.id);

  it("counts a line that is in both files once", () => {
    const first = [line("a", "01", 100), line("b", "02", 200)];
    const second = [line("c", "02", 200), line("d", "03", 300)];
    expect(ids([first, second])).toEqual(["a", "b", "d"]);
  });

  it("keeps two equal transfers on one day", () => {
    expect(ids([[line("a", "01", 100), line("b", "01", 100)]])).toEqual(["a", "b"]);
  });

  it("adds only the extra one when a later file has more of them", () => {
    const first = [line("a", "01", 100, "TOKO A")];
    const second = [line("b", "01", 100, "TOKO B"), line("c", "01", 100, "TOKO A")];
    expect(ids([first, second])).toEqual(["a", "b"]);
  });

  it("counts it once when the bank words it differently the next time", () => {
    expect(ids([[line("a", "01", 100, "TRSF CR")], [line("b", "01", 100, "TRANSFER")]])).toEqual([
      "a",
    ]);
  });
});

describe("whose name the bank wrote down", () => {
  const shops = [
    { id: "1", name: "CV Mitra Gowes Sejahtera" },
    { id: "2", name: "Toko Sepeda Maju" },
    { id: "3", name: "Toko Sepeda Maju Jaya" },
    { id: "4", name: "UD Roda" },
  ];
  it("finds it whatever the spacing and capitals", () =>
    expect(findByName(shops, "TRSF E-BANKING CR MITRA  GOWES SEJAHTERA 0812")).toBe("1"));
  it("doesn't guess between two, or from a short name", () => {
    expect(findByName(shops, "TRSF SEPEDA MAJU JAYA")).toBeUndefined();
    expect(findByName(shops, "RODA")).toBeUndefined();
    expect(findByName(shops, "SETORAN TUNAI")).toBeUndefined();
  });
});
