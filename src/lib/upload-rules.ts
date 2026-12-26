// What may be uploaded as proof. The screen checks it before sending, the server
// checks it again.

export const UPLOAD_TYPES = ["image/png", "image/jpeg", "image/webp", "application/pdf"];
const MAX_BYTES = 5 * 1024 * 1024;

/** Why a file can't be uploaded, in English and Indonesian, or null when it can. */
export function uploadProblem(file: { size: number; type: string }): [en: string, id: string] | null {
  if (file.size === 0) return ["Choose a file first.", "Pilih file dulu."];
  if (!UPLOAD_TYPES.includes(file.type)) {
    return [
      "Only JPG, PNG, WEBP or PDF files are allowed.",
      "Hanya file JPG, PNG, WEBP, atau PDF yang bisa diunggah.",
    ];
  }
  if (file.size > MAX_BYTES) return ["The file must be 5 MB or smaller.", "Ukuran file maksimal 5 MB."];
  return null;
}
