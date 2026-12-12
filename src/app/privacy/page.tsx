import type { Metadata } from "next";
import Link from "next/link";
import { BrandLogo } from "@/components/layout/brand-logo";

export const metadata: Metadata = {
  title: "Kebijakan Privasi — PT Ascendia Agni Perkasa",
  description:
    "Kebijakan Privasi PT Ascendia Agni Perkasa untuk layanan ERP dan komunikasi pelanggan melalui WhatsApp.",
};

const COMPANY = "PT Ascendia Agni Perkasa";
const ADDRESS =
  "Jl. Industri XII CS4, Kel. Muktiharjo Lor, Kec. Genuk, Semarang 50111";
const PHONE = "0877-8899-6629";
const EMAIL = "ascendiaagniperkasa@gmail.com";
const WEB = "www.elevatebike.id";
const UPDATED = "13 Desember 2026";

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <h2 className="font-heading text-lg font-semibold tracking-tight">
        {title}
      </h2>
      <div className="space-y-2 text-sm leading-relaxed text-muted-foreground">
        {children}
      </div>
    </section>
  );
}

export default function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-2xl px-6 py-12">
      <header className="mb-8 border-b-2 border-foreground pb-5">
        <div className="flex items-center gap-3">
          <BrandLogo className="size-12 shrink-0 text-foreground" />
          <div>
            <h1 className="font-heading text-xl font-bold uppercase tracking-tight">
              {COMPANY}
            </h1>
            <p className="text-xs text-muted-foreground">{ADDRESS}</p>
          </div>
        </div>
      </header>

      <div className="space-y-8">
        <div className="space-y-2">
          <h1 className="font-heading text-2xl font-bold tracking-tight">
            Kebijakan Privasi
          </h1>
          <p className="text-sm text-muted-foreground">
            Terakhir diperbarui: {UPDATED}
          </p>
        </div>

        <p className="text-sm leading-relaxed text-muted-foreground">
          {COMPANY} (&ldquo;kami&rdquo;) menghormati privasi pelanggan dan mitra
          kami. Kebijakan ini menjelaskan data apa yang kami kumpulkan,
          bagaimana kami menggunakannya, dan hak Anda atas data tersebut,
          khususnya sehubungan dengan sistem ERP internal kami dan komunikasi
          dengan pelanggan melalui WhatsApp.
        </p>

        <Section title="1. Data yang Kami Kumpulkan">
          <p>Kami dapat mengumpulkan dan menyimpan data berikut:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Nama, nomor telepon, alamat, dan informasi kontak pelanggan serta
              mitra usaha.
            </li>
            <li>
              Isi percakapan dan pesan yang dikirim atau diterima melalui
              WhatsApp antara Anda dan kami.
            </li>
            <li>
              Data pesanan, pengiriman, faktur, dan transaksi yang terkait
              dengan hubungan usaha kita.
            </li>
          </ul>
        </Section>

        <Section title="2. Cara Kami Menggunakan Data">
          <p>Data digunakan hanya untuk tujuan usaha yang sah, yaitu:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Memproses pesanan, pengiriman, dan penagihan.</li>
            <li>
              Mengirim pemberitahuan terkait pesanan, faktur, surat jalan, dan
              pengingat pembayaran.
            </li>
            <li>
              Menjawab pertanyaan serta memberikan layanan pelanggan melalui
              WhatsApp.
            </li>
            <li>Memenuhi kewajiban hukum dan pencatatan akuntansi.</li>
          </ul>
        </Section>

        <Section title="3. WhatsApp Business">
          <p>
            Komunikasi WhatsApp kami dikelola melalui WhatsApp Business Platform
            yang disediakan oleh Meta Platforms, Inc. Pesan yang Anda kirim
            kepada kami diproses melalui layanan Meta sesuai dengan kebijakan
            privasi mereka. Kami hanya menggunakan nomor dan pesan WhatsApp Anda
            untuk berkomunikasi mengenai hubungan usaha kita dan tidak untuk
            tujuan lain.
          </p>
        </Section>

        <Section title="4. Pembagian Data">
          <p>
            Kami tidak menjual atau menyewakan data pribadi Anda. Kami hanya
            membagikan data kepada penyedia layanan yang membantu operasional
            kami (misalnya penyedia pengiriman pesan seperti Meta/WhatsApp dan
            penyedia hosting sistem), atau apabila diwajibkan oleh hukum.
          </p>
        </Section>

        <Section title="5. Penyimpanan Data">
          <p>
            Data disimpan selama diperlukan untuk menjalankan hubungan usaha dan
            memenuhi kewajiban hukum serta perpajakan yang berlaku di Indonesia,
            setelah itu data akan dihapus atau dianonimkan.
          </p>
        </Section>

        <Section title="6. Hak Anda">
          <p>
            Anda berhak meminta akses, perbaikan, atau penghapusan data pribadi
            Anda yang kami simpan. Untuk mengajukan permintaan tersebut, silakan
            hubungi kami melalui kontak di bawah ini.
          </p>
        </Section>

        <Section title="7. Hubungi Kami">
          <p>Untuk pertanyaan mengenai kebijakan privasi ini, hubungi:</p>
          <div className="rounded-md border border-border bg-muted/40 p-4 text-sm text-foreground">
            <p className="font-semibold">{COMPANY}</p>
            <p>{ADDRESS}</p>
            <p>Telp. {PHONE}</p>
            <p>
              Email:{" "}
              <a className="underline" href={`mailto:${EMAIL}`}>
                {EMAIL}
              </a>
            </p>
            <p>
              Web:{" "}
              <a
                className="underline"
                href={`https://${WEB}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {WEB}
              </a>
            </p>
          </div>
        </Section>

        <footer className="border-t border-border pt-6 text-xs text-muted-foreground">
          <Link href="/login" className="underline">
            Kembali ke aplikasi
          </Link>
        </footer>
      </div>
    </div>
  );
}
