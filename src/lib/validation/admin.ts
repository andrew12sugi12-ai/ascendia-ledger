import { z } from "zod";

/**
 * Wiping everything is deliberately hard to trigger: beyond typing the exact word,
 * the admin proves who they are again. An open session on a forgotten screen is
 * not enough.
 */
export const resetDataSchema = z.object({
  confirmation: z.string().regex(/^RESET$/, "Type RESET to confirm."),
  email: z.string().trim().pipe(z.email("Enter the email you sign in with.")),
  password: z.string().min(1, "Enter your password."),
  token: z.string(),
});
export type ResetDataInput = z.infer<typeof resetDataSchema>;
