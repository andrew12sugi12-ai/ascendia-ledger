import React from "react";
import { Document, Page, View, Text, StyleSheet, type DocumentProps } from "@react-pdf/renderer";

type Pdf = React.ReactElement<DocumentProps>;

// Server-side PDF versions of the printable business documents, used for the
// signed public PDF links that get attached to WhatsApp messages. These mirror
// the on-screen A4 documents in content (letterhead, Indonesian conventions,
// terbilang, signatures) using react-pdf primitives (no browser/Chromium).

const COMPANY = {
  name: "PT Ascendia Agni Perkasa",
  address: "Jl. Industri XII CS4, Kel. Muktiharjo Lor, Kec. Genuk, Semarang 50111",
  phone: "0877-8899-6629",
  email: "ascendiaagniperkasa@gmail.com",
  web: "www.elevatebike.id",
};

const s = StyleSheet.create({
  page: { paddingVertical: 36, paddingHorizontal: 40, fontSize: 9, fontFamily: "Helvetica", color: "#111827" },
  head: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    borderBottomWidth: 2,
    borderBottomColor: "#111827",
    paddingBottom: 6,
    marginBottom: 10,
  },
  company: { fontSize: 15, fontFamily: "Helvetica-Bold", textTransform: "uppercase" },
  muted: { color: "#6b7280" },
  xs: { fontSize: 8, color: "#6b7280" },
  title: { fontSize: 13, fontFamily: "Helvetica-Bold", textTransform: "uppercase" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  bandY: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: "#d1d5db", paddingVertical: 6, marginVertical: 8 },
  fieldRow: { flexDirection: "row", marginBottom: 3 },
  fieldLabel: { width: 110, color: "#6b7280" },
  bold: { fontFamily: "Helvetica-Bold" },
  italic: { fontFamily: "Helvetica-Oblique" },
  table: { borderWidth: 1, borderColor: "#9ca3af", marginTop: 8 },
  trHead: { flexDirection: "row", backgroundColor: "#f3f4f6", borderBottomWidth: 1, borderBottomColor: "#9ca3af" },
  tr: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#d1d5db" },
  cell: { paddingVertical: 3, paddingHorizontal: 4 },
  cellR: { paddingVertical: 3, paddingHorizontal: 4, textAlign: "right" },
  amountBox: { borderWidth: 2, borderColor: "#111827", borderRadius: 4, paddingVertical: 8, paddingHorizontal: 12, alignSelf: "flex-start" },
  amountBig: { fontSize: 14, fontFamily: "Helvetica-Bold" },
  signWrap: { flexDirection: "row", marginTop: 28 },
  signCol: { flex: 1, alignItems: "center" },
  signLine: { borderTopWidth: 1, borderTopColor: "#111827", marginTop: 42, paddingTop: 2, width: "80%", textAlign: "center" },
});

function Letterhead() {
  return (
    <View style={s.head}>
      <View style={{ maxWidth: "70%" }}>
        <Text style={s.company}>{COMPANY.name}</Text>
        <Text style={s.xs}>{COMPANY.address}</Text>
        <Text style={s.xs}>
          Telp. {COMPANY.phone} · {COMPANY.email} · {COMPANY.web}
        </Text>
      </View>
    </View>
  );
}

// ---------------- Invoice / Faktur ----------------
export interface InvoicePdfData {
  no: string;
  date: string;
  dueDate?: string;
  isPpn: boolean;
  ppnLabel: string;
  fakturNumber?: string;
  npwp?: string;
  customer: { name: string; address?: string; phone?: string; npwp?: string };
  lines: { sku: string; name: string; qty: string; unitPrice: string; lineTotal: string }[];
  subtotal: string;
  discount?: string;
  discountRatePct?: number | null;
  net?: string; // net after discount (DPP before PPN), when a discount applies
  dpp?: string;
  ppn?: string;
  total: string;
  terbilang: string;
}

export function invoicePdf(d: InvoicePdfData): Pdf {
  return (
    <Document title={`Faktur-${d.no}`}>
      <Page size="A4" style={s.page}>
        <Letterhead />
        <View style={s.rowBetween}>
          <View>
            <Text style={s.title}>
              Faktur Penjualan{d.isPpn ? ` (${d.ppnLabel})` : ""}
            </Text>
            <Text>No. Faktur: {d.no}</Text>
            {d.isPpn && d.fakturNumber ? <Text>No. Seri Faktur: {d.fakturNumber}</Text> : null}
            {d.isPpn && d.npwp ? <Text>NPWP: {d.npwp}</Text> : null}
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text>Tanggal: {d.date}</Text>
            {d.dueDate ? <Text>Jatuh tempo: {d.dueDate}</Text> : null}
          </View>
        </View>

        <View style={s.bandY}>
          <Text style={s.muted}>Kepada:</Text>
          <Text style={s.bold}>{d.customer.name}</Text>
          {d.customer.address ? <Text style={s.xs}>{d.customer.address}</Text> : null}
          {d.customer.phone ? <Text style={s.xs}>{d.customer.phone}</Text> : null}
        </View>

        <View style={s.table}>
          <View style={s.trHead}>
            <Text style={[s.cell, { width: "12%" }, s.bold]}>SKU</Text>
            <Text style={[s.cell, { width: "40%" }, s.bold]}>Produk</Text>
            <Text style={[s.cellR, { width: "12%" }, s.bold]}>Qty</Text>
            <Text style={[s.cellR, { width: "18%" }, s.bold]}>Harga</Text>
            <Text style={[s.cellR, { width: "18%" }, s.bold]}>Jumlah</Text>
          </View>
          {d.lines.map((l, i) => (
            <View style={s.tr} key={i}>
              <Text style={[s.cell, { width: "12%" }]}>{l.sku}</Text>
              <Text style={[s.cell, { width: "40%" }]}>{l.name}</Text>
              <Text style={[s.cellR, { width: "12%" }]}>{l.qty}</Text>
              <Text style={[s.cellR, { width: "18%" }]}>{l.unitPrice}</Text>
              <Text style={[s.cellR, { width: "18%" }]}>{l.lineTotal}</Text>
            </View>
          ))}
          {d.discount ? (
            <>
              <View style={s.tr}>
                <Text style={[s.cellR, { width: "82%" }]}>Subtotal</Text>
                <Text style={[s.cellR, { width: "18%" }]}>{d.subtotal}</Text>
              </View>
              <View style={s.tr}>
                <Text style={[s.cellR, { width: "82%" }]}>
                  Potongan{d.discountRatePct != null ? ` (${d.discountRatePct}%)` : ""}
                </Text>
                <Text style={[s.cellR, { width: "18%" }]}>-{d.discount}</Text>
              </View>
              <View style={s.tr}>
                <Text style={[s.cellR, { width: "82%" }]}>{d.isPpn ? "DPP (netto)" : "Netto"}</Text>
                <Text style={[s.cellR, { width: "18%" }]}>{d.net}</Text>
              </View>
            </>
          ) : (
            <View style={s.tr}>
              <Text style={[s.cellR, { width: "82%" }]}>Subtotal</Text>
              <Text style={[s.cellR, { width: "18%" }]}>{d.subtotal}</Text>
            </View>
          )}
          {d.isPpn ? (
            <>
              <View style={s.tr}>
                <Text style={[s.cellR, { width: "82%" }, s.muted]}>DPP (11/12)</Text>
                <Text style={[s.cellR, { width: "18%" }, s.muted]}>{d.dpp}</Text>
              </View>
              <View style={s.tr}>
                <Text style={[s.cellR, { width: "82%" }]}>PPN</Text>
                <Text style={[s.cellR, { width: "18%" }]}>{d.ppn}</Text>
              </View>
            </>
          ) : null}
          <View style={s.tr}>
            <Text style={[s.cellR, { width: "82%" }, s.bold]}>Total</Text>
            <Text style={[s.cellR, { width: "18%" }, s.bold]}>{d.total}</Text>
          </View>
        </View>

        <Text style={{ marginTop: 8 }}>
          <Text style={s.muted}>Terbilang: </Text>
          <Text style={s.italic}>{d.terbilang}</Text>
        </Text>

        <View style={s.signWrap}>
          <View style={s.signCol}>
            <Text style={s.muted}>Hormat kami,</Text>
            <Text style={s.signLine}>{COMPANY.name}</Text>
          </View>
          <View style={s.signCol}>
            <Text style={s.muted}>Penerima,</Text>
            <Text style={s.signLine}>{d.customer.name}</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}

// ---------------- Kwitansi ----------------
export interface KwitansiPdfData {
  no: string;
  date: string;
  payer: string;
  purpose: string;
  method: string;
  amount: string;
  terbilang: string;
  showMaterai: boolean;
}

export function kwitansiPdf(d: KwitansiPdfData): Pdf {
  const field = (label: string, value: string, italic = false) => (
    <View style={s.fieldRow}>
      <Text style={s.fieldLabel}>{label}</Text>
      <Text>: </Text>
      <Text style={[{ flex: 1 }, s.bold, italic ? s.italic : {}]}>{value}</Text>
    </View>
  );
  return (
    <Document title={`Kwitansi-${d.no}`}>
      <Page size="A4" style={s.page}>
        <Letterhead />
        <View style={{ alignItems: "center", marginBottom: 6 }}>
          <Text style={[s.title, { fontSize: 18 }]}>KWITANSI</Text>
          <Text>No. Kwitansi: {d.no}</Text>
        </View>
        <View style={s.bandY}>
          {field("Telah terima dari", d.payer)}
          {field("Uang sejumlah", d.terbilang, true)}
          {field("Untuk pembayaran", d.purpose)}
          {field("Cara pembayaran", d.method)}
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" }}>
          <View style={s.amountBox}>
            <Text style={s.amountBig}>{d.amount}</Text>
          </View>
          <View style={{ alignItems: "center" }}>
            <Text>Semarang, {d.date}</Text>
            <Text style={s.muted}>Yang menerima,</Text>
            <Text style={s.signLine}>{COMPANY.name}</Text>
          </View>
        </View>
        {d.showMaterai ? (
          <Text style={[s.xs, { marginTop: 10 }]}>
            Bubuhkan meterai untuk nominal di atas Rp5.000.000.
          </Text>
        ) : null}
      </Page>
    </Document>
  );
}

// ---------------- Surat Jalan ----------------
export interface SuratJalanPdfData {
  no: string;
  date: string;
  recipient: string;
  address?: string;
  driver?: string;
  vehicle?: string;
  order: string;
  lines: { sku: string; name: string; qty: string }[];
  notes?: string;
}

export function suratJalanPdf(d: SuratJalanPdfData): Pdf {
  return (
    <Document title={`SuratJalan-${d.no}`}>
      <Page size="A4" style={s.page}>
        <Letterhead />
        <View style={s.rowBetween}>
          <Text style={s.title}>Surat Jalan</Text>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={s.bold}>{d.no}</Text>
            <Text style={s.xs}>{d.date}</Text>
          </View>
        </View>
        <View style={[s.bandY, { flexDirection: "row", justifyContent: "space-between" }]}>
          <View style={{ maxWidth: "60%" }}>
            <Text style={s.muted}>Penerima</Text>
            <Text style={s.bold}>{d.recipient}</Text>
            {d.address ? <Text style={s.xs}>{d.address}</Text> : null}
          </View>
          <View style={{ alignItems: "flex-end" }}>
            {d.driver ? <Text><Text style={s.muted}>Sopir: </Text>{d.driver}</Text> : null}
            {d.vehicle ? <Text><Text style={s.muted}>No. Kendaraan: </Text>{d.vehicle}</Text> : null}
            <Text><Text style={s.muted}>Order: </Text>{d.order}</Text>
          </View>
        </View>
        <View style={s.table}>
          <View style={s.trHead}>
            <Text style={[s.cell, { width: "8%" }, s.bold]}>#</Text>
            <Text style={[s.cell, { width: "72%" }, s.bold]}>Barang</Text>
            <Text style={[s.cellR, { width: "20%" }, s.bold]}>Qty</Text>
          </View>
          {d.lines.map((l, i) => (
            <View style={s.tr} key={i}>
              <Text style={[s.cell, { width: "8%" }]}>{i + 1}</Text>
              <Text style={[s.cell, { width: "72%" }]}>{l.sku} — {l.name}</Text>
              <Text style={[s.cellR, { width: "20%" }]}>{l.qty}</Text>
            </View>
          ))}
        </View>
        {d.notes ? (
          <Text style={{ marginTop: 6 }}>
            <Text style={s.muted}>Catatan: </Text>
            {d.notes}
          </Text>
        ) : null}
        <View style={s.signWrap}>
          {["Hormat kami", "Sopir", "Penerima"].map((label) => (
            <View style={s.signCol} key={label}>
              <Text style={[s.signLine, { marginTop: 42 }]}>{label}</Text>
            </View>
          ))}
        </View>
      </Page>
    </Document>
  );
}

// ---------------- Statement of Account / Surat Tagihan ----------------
export interface StatementPdfData {
  asOf: string;
  customer: { name: string; address?: string; phone?: string };
  items: { no: string; date: string; dueDate: string; overdue: boolean; amount: string }[];
  rebateCredits?: { label: string; amount: string }[];
  total: string;
  terbilang: string;
}

export function statementPdf(d: StatementPdfData): Pdf {
  return (
    <Document title={`Tagihan-${d.customer.name}`}>
      <Page size="A4" style={s.page}>
        <Letterhead />
        <View style={s.rowBetween}>
          <Text style={s.title}>Surat Tagihan</Text>
          <Text style={s.xs}>Per {d.asOf}</Text>
        </View>
        <View style={s.bandY}>
          <Text style={s.muted}>Kepada:</Text>
          <Text style={s.bold}>{d.customer.name}</Text>
          {d.customer.address ? <Text style={s.xs}>{d.customer.address}</Text> : null}
          {d.customer.phone ? <Text style={s.xs}>{d.customer.phone}</Text> : null}
        </View>
        <Text style={{ marginBottom: 2 }}>
          Berikut rincian tagihan Anda yang belum lunas:
        </Text>
        <View style={s.table}>
          <View style={s.trHead}>
            <Text style={[s.cell, { width: "30%" }, s.bold]}>No. Faktur</Text>
            <Text style={[s.cell, { width: "22%" }, s.bold]}>Tanggal</Text>
            <Text style={[s.cell, { width: "24%" }, s.bold]}>Jatuh Tempo</Text>
            <Text style={[s.cellR, { width: "24%" }, s.bold]}>Sisa Tagihan</Text>
          </View>
          {d.items.map((it, i) => (
            <View style={s.tr} key={i}>
              <Text style={[s.cell, { width: "30%" }]}>{it.no}</Text>
              <Text style={[s.cell, { width: "22%" }]}>{it.date}</Text>
              <Text style={[s.cell, { width: "24%" }, it.overdue ? { color: "#b91c1c" } : {}]}>
                {it.dueDate}
                {it.overdue ? " (lewat)" : ""}
              </Text>
              <Text style={[s.cellR, { width: "24%" }]}>{it.amount}</Text>
            </View>
          ))}
          {d.rebateCredits?.map((rc, i) => (
            <View style={s.tr} key={`rc-${i}`}>
              <Text style={[s.cellR, { width: "76%" }, s.muted]}>{rc.label} (potongan)</Text>
              <Text style={[s.cellR, { width: "24%" }, s.muted]}>-{rc.amount}</Text>
            </View>
          ))}
          <View style={s.tr}>
            <Text style={[s.cellR, { width: "76%" }, s.bold]}>Total Tagihan</Text>
            <Text style={[s.cellR, { width: "24%" }, s.bold]}>{d.total}</Text>
          </View>
        </View>
        {d.rebateCredits && d.rebateCredits.length > 0 ? (
          <Text style={[s.xs, { marginTop: 4 }]}>
            Potongan rabat volume telah diperhitungkan pada total di atas.
          </Text>
        ) : null}
        <Text style={{ marginTop: 8 }}>
          <Text style={s.muted}>Terbilang: </Text>
          <Text style={s.italic}>{d.terbilang}</Text>
        </Text>
        <Text style={[s.xs, { marginTop: 10 }]}>
          Mohon pelunasan dilakukan sesuai tanggal jatuh tempo masing-masing faktur. Abaikan surat
          ini bila pembayaran telah dilakukan. Terima kasih.
        </Text>
        <View style={[s.signWrap, { justifyContent: "flex-end" }]}>
          <View style={{ alignItems: "center", width: "40%" }}>
            <Text style={s.muted}>Hormat kami,</Text>
            <Text style={s.signLine}>{COMPANY.name}</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}
