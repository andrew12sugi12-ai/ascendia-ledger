import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { auth } from "@/auth";
import { Prisma, type Role } from "@/generated/prisma";
import type { ActionFailure, ActionResult } from "@/lib/action-result";
import { dictionaries, type Locale } from "@/lib/i18n/dictionaries";
import { getLocale } from "@/lib/i18n/server";
import { validationMessage } from "@/lib/i18n/validation";
import { CreditLimitError, UserError } from "@/server/errors";

// The two halves every server action is made of: who may do this, and a result
// the screen can show.

/** The signed-in user, who must hold one of `roles` (any role when empty). */
export async function requireRole(...roles: Role[]) {
  const session = await auth();
  if (!session?.user) {
    throw new UserError(
      "You have been signed out. Sign in again.",
      "Sesi Anda sudah berakhir. Silakan masuk lagi."
    );
  }
  if (roles.length > 0 && !roles.includes(session.user.role)) {
    throw new UserError(
      "Your account does not have access to do this.",
      "Akun Anda tidak punya akses untuk melakukan ini."
    );
  }
  return session.user;
}

/** Bookkeepers and admins: everyone who may touch the books. */
export const requireAccounting = () => requireRole("ADMIN", "BOOKKEEPER");
export const requireAdmin = () => requireRole("ADMIN");

// Database refusals that mean something to the user.
const PRISMA_MESSAGES: Record<string, [en: string, id: string]> = {
  P2002: [
    "That code, SKU, email or number is already in use.",
    "Kode, SKU, email, atau nomor itu sudah dipakai.",
  ],
  P2003: [
    "This is still used by other records, so it can't be removed.",
    "Data ini masih dipakai di catatan lain, jadi tidak bisa dihapus.",
  ],
  P2025: [
    "This record no longer exists. Reload the page.",
    "Data ini sudah tidak ada. Muat ulang halaman.",
  ],
  P2028: [
    "The server is busy. Nothing was saved, please try again.",
    "Server sedang sibuk. Belum ada yang tersimpan, silakan coba lagi.",
  ],
  P2034: [
    "Someone else was saving at the same moment. Nothing was saved, please try again.",
    "Ada orang lain yang menyimpan di saat yang sama. Belum ada yang tersimpan, silakan coba lagi.",
  ],
};

export function toFailure(err: unknown, locale: Locale): ActionFailure {
  if (err instanceof CreditLimitError) {
    return { ok: false, message: err.text(locale), code: err.code, reasons: err.reasons };
  }
  if (err instanceof UserError) return { ok: false, message: err.text(locale), code: err.code };
  if (err instanceof ZodError) {
    return { ok: false, message: validationMessage(err.issues[0]?.message, locale), code: "INVALID" };
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && PRISMA_MESSAGES[err.code]) {
    const [en, id] = PRISMA_MESSAGES[err.code];
    return { ok: false, message: locale === "id" ? id : en, code: err.code };
  }
  console.error("Server action failed", err);
  return { ok: false, message: dictionaries[locale].common.somethingWentWrong };
}

/** Run an action's work and turn whatever happens into a result. */
export async function run<T>(work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (err) {
    unstable_rethrow(err); // redirect() and notFound() are not failures
    return toFailure(err, await getLocale());
  }
}

/**
 * `run`, for work that changes something. One sale moves the stock list, the
 * customer's debt and every report, so after a change no page the browser still
 * remembers can be trusted.
 */
export async function mutate<T>(work: () => Promise<T>): Promise<ActionResult<T>> {
  const result = await run(work);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
