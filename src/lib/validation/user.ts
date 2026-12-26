import { z } from "zod";

export const ROLES = ["ADMIN", "BOOKKEEPER", "WAREHOUSE", "SALESMAN"] as const;

const passwordField = z.string().min(10, "Password must be at least 10 characters");

export const updateUserSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  email: z.string().trim().pipe(z.email("Enter a valid email address")),
  role: z.enum(ROLES),
  isActive: z.boolean(),
});

export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const createUserSchema = updateUserSchema
  .omit({ isActive: true })
  .extend({ password: passwordField });

export type CreateUserInput = z.infer<typeof createUserSchema>;

export const resetPasswordSchema = z.object({ password: passwordField });
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
