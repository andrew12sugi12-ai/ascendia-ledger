# WhatsApp Message Templates — PT Ascendia Agni Perkasa

Copy these into **Meta WhatsApp Manager → Message Templates → Create template**.
All are designed to (a) carry an **attached PDF** (invoice / kwitansi / surat jalan)
and (b) match what the ERP sends.

## Settings that apply to EVERY template (important)

On the create-template screen:

| Field | Set it to | Why |
|---|---|---|
| **Kategori / Category** | **Utility** | Transactional → fast approval, cheaper, less scrutiny |
| **Bahasa / Language** | **Indonesian (id)** | Our customers |
| **Jenis variabel / Variable type** | **Nomor / Positional** (NOT "Nama") | ERP fills `{{1}}`, `{{2}}`… by position; named variables won't match and will fail |
| **Sampel media / Media sample** | **Dokumen** | This is what lets the message carry the attached PDF. Upload any sample PDF — it's only for Meta's review |
| **Judul / Title (text header)** | leave **empty** | The document header replaces a text header |

Notes:
- **Amounts are sent WITHOUT "Rp"** — the template writes `Rp` itself (ERP sends `5.000.000`, not `Rp5.000.000`).
- Insert each variable with the **"Tambahkan variabel"** button so it becomes `{{1}}`, `{{2}}`…
- Give **realistic sample values** (below) or Meta rejects the submission.
- Don't start the body with a variable.

---

## 1. Payment receipt — `konfirmasi_pembayaran`
**Env var:** `WHATSAPP_TEMPLATE_PAYMENT=konfirmasi_pembayaran`
**Header:** Dokumen (the **Kwitansi** PDF) · **Category:** Utility · **Lang:** id

**Isi / Body:**
> Halo {{1}}, kami telah menerima pembayaran Anda sebesar Rp{{2}} pada {{3}} untuk {{4}}. Kwitansi resmi terlampir. Terima kasih atas kepercayaan Anda.

**Catatan kaki / Footer:** `PT Ascendia Agni Perkasa`

| Var | Meaning | Sample |
|---|---|---|
| `{{1}}` | Customer name | `Budi Santoso` |
| `{{2}}` | Amount (no "Rp") | `5.000.000` |
| `{{3}}` | Date | `31 Des 2025` |
| `{{4}}` | Invoice / reference | `INV-2025-001` |

---

## 2. Invoice notice — `pemberitahuan_invoice`
*(You may name it `pengiriman_invoice` as you started — just set the env var to whatever you name it.)*
**Env var:** `WHATSAPP_TEMPLATE_INVOICE=<the name you chose>`
**Header:** Dokumen (the **Faktur** PDF) · **Category:** Utility · **Lang:** id

**Isi / Body:**
> Yth. {{1}}, berikut faktur penjualan No. {{2}} sebesar Rp{{3}}, jatuh tempo {{4}}. Faktur terlampir. Mohon diproses pembayarannya sesuai tempo. Terima kasih.

**Catatan kaki / Footer:** `PT Ascendia Agni Perkasa`

| Var | Meaning | Sample |
|---|---|---|
| `{{1}}` | Customer name | `Budi Santoso` |
| `{{2}}` | Invoice no. | `INV-2025-001` |
| `{{3}}` | Amount (no "Rp") | `5.000.000` |
| `{{4}}` | Due date | `31 Des 2025` |

---

## 3. Surat Jalan / delivery — `pemberitahuan_pengiriman`
**Env var:** `WHATSAPP_TEMPLATE_SURATJALAN=pemberitahuan_pengiriman`
**Header:** Dokumen (the **Surat Jalan** PDF) · **Category:** Utility · **Lang:** id

**Isi / Body:**
> Yth. {{1}}, pesanan Anda telah kami kirim dengan Surat Jalan No. {{2}} tanggal {{3}}. Surat jalan terlampir. Mohon diperiksa saat barang diterima. Terima kasih.

**Catatan kaki / Footer:** `PT Ascendia Agni Perkasa`

| Var | Meaning | Sample |
|---|---|---|
| `{{1}}` | Customer name | `Budi Santoso` |
| `{{2}}` | Surat jalan no. | `SJ-2025-001` |
| `{{3}}` | Date | `31 Des 2025` |

---

## 4. Payment reminder — `pengingat_pembayaran`
**Env var:** `WHATSAPP_TEMPLATE_REMINDER=pengingat_pembayaran`
**Header:** Dokumen (the **Surat Tagihan / Statement** PDF) · **Category:** Utility · **Lang:** id

A toko often has several unpaid invoices with different due dates, so the reminder
carries **one attached Statement of Account (Surat Tagihan)** listing every open
invoice + due date + total hutang. The body wraps a single variable `{{1}}` that the
ERP fills with the dynamic figures.

**Isi / Body** — type the fixed text, then insert `{{1}}` in the middle with "Tambahkan variabel" (Meta does not allow a body that starts or ends with a variable, so `{{1}}` must sit between fixed lines):
> Pengingat pembayaran:
>
> {{1}}
>
> Rincian seluruh faktur yang belum lunas (beserta jatuh tempo masing-masing) terlampir. Mohon segera melakukan pembayaran. Terima kasih.

**Catatan kaki / Footer:** `PT Ascendia Agni Perkasa`

| Var | Meaning | Sample |
|---|---|---|
| `{{1}}` | Pay-now headline: the amount due now (overdue + due within 7 days) + nearest deadline, with total as context | `Yth. Budi Santoso, jumlah yang perlu dibayar sebesar Rp7.000.000 (paling lambat 31/01/2026). Total tagihan Anda saat ini Rp12.500.000.` |

The ERP builds `{{1}}` so the toko sees **one clear thing to pay**: the amount due now = **overdue + anything falling due within 7 days**, plus the **nearest deadline**; the **total** is shown only as context. If a toko has nothing due yet (all invoices future-dated), the ERP uses a softer line — total + next due date. The full invoice-by-invoice breakdown rides along in the **attached Surat Tagihan PDF**.

**What the toko receives:**
> Pengingat pembayaran:
>
> Yth. Budi Santoso, jumlah yang perlu dibayar sebesar Rp7.000.000 (paling lambat 31/01/2026). Total tagihan Anda saat ini Rp12.500.000.
>
> Rincian seluruh faktur yang belum lunas (beserta jatuh tempo masing-masing) terlampir. Mohon segera melakukan pembayaran. Terima kasih.
>
> _PT Ascendia Agni Perkasa_ · 📎 Surat-Tagihan.pdf

**Sample media for this one:** upload a statement-style PDF (any of the three samples works for review).

---

## After approval
1. Set the four env vars above in **Railway** to your approved template names.
2. The ERP attaches the matching PDF automatically (payment → Kwitansi; invoice →
   Faktur; surat jalan → Surat Jalan; reminder → Surat Tagihan) via a signed,
   expiring PDF link.
3. Templates only send to real customers once **business verification** is approved.
