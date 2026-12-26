import { generateSecret, generateURI, verify } from "otplib";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";

const ISSUER = "AAP Ledger";

/** Is this the code the authenticator app shows now, give or take 30 seconds? */
export async function isCodeValid(token: string, secret: string) {
  const code = token.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return false;
  return (await verify({ token: code, secret, epochTolerance: 30 })).valid;
}

const wrongCode = () =>
  new UserError(
    "That code is not valid. Use the current code from your app.",
    "Kode itu tidak valid. Pakai kode terbaru dari aplikasi Anda."
  );

// Generate a fresh secret, store it (but keep 2FA OFF until the user proves
// they can produce a valid code), and return a QR image to scan.
export async function startTwoFactor(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.twoFactorEnabled) {
    throw new UserError(
      "Your account already uses an authenticator app. Turn it off first.",
      "Akun Anda sudah memakai aplikasi authenticator. Nonaktifkan dulu."
    );
  }
  const secret = generateSecret();
  await prisma.user.update({ where: { id: userId }, data: { twoFactorSecret: secret } });
  const uri = generateURI({ secret, label: user.email, issuer: ISSUER });
  return { secret, qrDataUrl: await QRCode.toDataURL(uri) };
}

export async function confirmTwoFactor(userId: string, token: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.twoFactorSecret) {
    throw new UserError("Start the setup first.", "Mulai pengaturannya dulu.");
  }
  if (!(await isCodeValid(token, user.twoFactorSecret))) throw wrongCode();
  await prisma.user.update({ where: { id: userId }, data: { twoFactorEnabled: true } });
  await logAudit("ENABLE_2FA", { email: user.email }, userId);
}

export async function disableTwoFactor(userId: string, token: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.twoFactorEnabled || !user.twoFactorSecret) {
    throw new UserError(
      "Your account does not use an authenticator app.",
      "Akun Anda tidak memakai aplikasi authenticator."
    );
  }
  if (!(await isCodeValid(token, user.twoFactorSecret))) throw wrongCode();
  await prisma.user.update({
    where: { id: userId },
    data: { twoFactorEnabled: false, twoFactorSecret: null },
  });
  await logAudit("DISABLE_2FA", { email: user.email }, userId);
}
