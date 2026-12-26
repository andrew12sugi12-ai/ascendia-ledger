import { z } from "zod";

export const noteSectionSchema = z.object({
  title: z.string().trim().min(1, "Section name is required"),
});
export type NoteSectionInput = z.infer<typeof noteSectionSchema>;

export const noteItemSchema = z.object({
  label: z.string().trim().min(1, "Label is required"),
  secret: z.string(),
  notes: z.string().optional(),
});
export type NoteItemInput = z.infer<typeof noteItemSchema>;
