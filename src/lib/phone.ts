// Normalize an Indonesian phone number to the international digits WhatsApp's
// wa.me / Cloud API expect (62XXXXXXXXXX, no +, no spaces). Best-effort: returns
// null when there are too few digits to be a real number.
export function waPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = raw.replace(/\D/g, "");
  if (!d) return null;
  // 0812... -> 62812...
  if (d.startsWith("0")) d = "62" + d.slice(1);
  // 62... already correct. 8xx... (missing country code) -> 62 8xx.
  else if (!d.startsWith("62")) d = "62" + d;
  // An Indonesian mobile is ~10-13 digits after the 62.
  if (d.length < 10) return null;
  return d;
}

// A https://wa.me link that opens a chat with a pre-filled message. Opens the
// green WhatsApp app on a phone, or WhatsApp Web on desktop.
export function waLink(phone: string | null | undefined, message: string): string | null {
  const p = waPhone(phone);
  if (!p) return null;
  return `https://wa.me/${p}?text=${encodeURIComponent(message)}`;
}
