// What may be uploaded. The screen checks it before sending, the server checks it
// again.

export const UPLOAD_TYPES = ["image/png", "image/jpeg", "image/webp", "application/pdf"];
/** A bank statement goes by its name: browsers don't agree on the type of a CSV file. */
export const STATEMENT_TYPES = [".csv", ".txt", ".xlsx"];
const MAX_BYTES = 5 * 1024 * 1024;

/** In English and Indonesian. */
export type UploadProblem = [en: string, id: string];

function sizeProblem(file: { size: number }): UploadProblem | null {
  if (file.size === 0) return ["Choose a file first.", "Pilih file dulu."];
  if (file.size > MAX_BYTES) return ["The file must be 5 MB or smaller.", "Ukuran file maksimal 5 MB."];
  return null;
}

/** Why a file can't be uploaded as proof, or null when it can. */
export function uploadProblem(file: { size: number; type: string }): UploadProblem | null {
  if (file.size > 0 && !UPLOAD_TYPES.includes(file.type)) {
    return [
      "Only JPG, PNG, WEBP or PDF files are allowed.",
      "Hanya file JPG, PNG, WEBP, atau PDF yang bisa diunggah.",
    ];
  }
  return sizeProblem(file);
}

/** Why a file can't be read as a bank statement, or null when it may be one. */
export function statementProblem(file: { size: number; name: string }): UploadProblem | null {
  const name = file.name.toLowerCase();
  if (file.size > 0 && !STATEMENT_TYPES.some((ending) => name.endsWith(ending))) {
    return [
      "Choose the CSV or Excel (.xlsx) file of your statement. Open an old .xls file in Excel and save it as .xlsx first.",
      "Pilih file mutasi berbentuk CSV atau Excel (.xlsx). File .xls lama perlu dibuka di Excel lalu disimpan sebagai .xlsx dulu.",
    ];
  }
  return sizeProblem(file);
}
