// Generates sample Faktur + Kwitansi PDFs (dummy data) for uploading as the
// "sample media" when creating a WhatsApp document-header template.
// Run: npx tsx scripts/sample-pdf.tsx <outDir>
import { renderToFile } from "@react-pdf/renderer";
import { invoicePdf, kwitansiPdf, suratJalanPdf, statementPdf } from "../src/server/pdf/documents";

const outDir = process.argv[2] || ".";

async function main() {
  await renderToFile(
    invoicePdf({
      no: "INV-2025-001",
      date: "31/12/2025",
      dueDate: "14/01/2026",
      isPpn: true,
      ppnLabel: "PPN",
      fakturNumber: "010.000-25.00000001",
      npwp: "01.234.567.8-901.000",
      customer: {
        name: "Budi Santoso",
        address: "Jl. Merdeka No. 10, Semarang",
        phone: "0812-3456-7890",
      },
      lines: [
        { sku: "ELV-TRAIL26", name: "Elevate Trail 26", qty: "2", unitPrice: "Rp2.000.000", lineTotal: "Rp4.000.000" },
        { sku: "ELV-BMX20", name: "Elevate BMX 20", qty: "1", unitPrice: "Rp1.000.000", lineTotal: "Rp1.000.000" },
      ],
      subtotal: "Rp5.000.000",
      dpp: "Rp4.583.333",
      ppn: "Rp550.000",
      total: "Rp5.550.000",
      terbilang: "Lima juta lima ratus lima puluh ribu rupiah",
    }),
    `${outDir}/sample-faktur.pdf`
  );

  await renderToFile(
    kwitansiPdf({
      no: "INV-2025-001",
      date: "31 Desember 2025",
      payer: "Budi Santoso",
      purpose: "Pelunasan faktur INV-2025-001",
      method: "Transfer bank",
      amount: "Rp5.550.000",
      terbilang: "Lima juta lima ratus lima puluh ribu rupiah",
      showMaterai: true,
    }),
    `${outDir}/sample-kwitansi.pdf`
  );

  await renderToFile(
    suratJalanPdf({
      no: "SJ-2025-001",
      date: "31/12/2025",
      recipient: "Budi Santoso",
      address: "Jl. Merdeka No. 10, Semarang",
      driver: "Agus",
      vehicle: "H 1234 AB",
      order: "INV-2025-001",
      lines: [
        { sku: "ELV-TRAIL26", name: "Elevate Trail 26", qty: "2" },
        { sku: "ELV-BMX20", name: "Elevate BMX 20", qty: "1" },
      ],
      notes: "Barang rapuh, harap hati-hati.",
    }),
    `${outDir}/sample-surat-jalan.pdf`
  );

  await renderToFile(
    statementPdf({
      asOf: "25 Desember 2026",
      customer: {
        name: "Budi Santoso",
        address: "Jl. Merdeka No. 10, Semarang",
        phone: "0812-3456-7890",
      },
      items: [
        { no: "INV-2025-001", date: "31/10/2025", dueDate: "14/11/2025", overdue: true, amount: "Rp4.000.000" },
        { no: "INV-2025-014", date: "30/11/2025", dueDate: "14/12/2025", overdue: true, amount: "Rp3.000.000" },
        { no: "INV-2026-002", date: "31/12/2025", dueDate: "31/01/2026", overdue: false, amount: "Rp5.500.000" },
      ],
      total: "Rp12.500.000",
      terbilang: "Dua belas juta lima ratus ribu rupiah",
    }),
    `${outDir}/sample-surat-tagihan.pdf`
  );

  console.log("OK");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
