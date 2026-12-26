// What a backup looks like, for the page that makes it and the script that puts it
// back (scripts/restore.ts).

export const BACKUP_FORMAT = "ascendia-ledger-backup-1";

/** Left out of a backup: with these, whoever finds the file could sign in. */
export const BACKUP_SECRETS: Record<string, string[]> = {
  User: ["passwordHash", "twoFactorSecret"],
};
