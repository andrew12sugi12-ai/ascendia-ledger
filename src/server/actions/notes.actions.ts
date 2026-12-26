"use server";

import {
  noteItemSchema,
  noteSectionSchema,
  type NoteItemInput,
  type NoteSectionInput,
} from "@/lib/validation/note";
import { mutate, requireAdmin } from "@/server/action";
import { logAudit } from "@/server/services/audit.service";
import * as notes from "@/server/services/notes.service";

// The audit log names what changed, never the secret itself.

export async function createNoteSectionAction(input: NoteSectionInput) {
  return mutate(async () => {
    const admin = await requireAdmin();
    const section = await notes.createNoteSection(noteSectionSchema.parse(input).title);
    await logAudit("NOTE_SECTION_CREATE", { id: section.id, title: section.title }, admin.id);
  });
}

export async function renameNoteSectionAction(id: string, input: NoteSectionInput) {
  return mutate(async () => {
    const admin = await requireAdmin();
    const section = await notes.renameNoteSection(id, noteSectionSchema.parse(input).title);
    await logAudit("NOTE_SECTION_RENAME", { id, title: section.title }, admin.id);
  });
}

export async function deleteNoteSectionAction(id: string) {
  return mutate(async () => {
    const admin = await requireAdmin();
    const section = await notes.deleteNoteSection(id);
    await logAudit("NOTE_SECTION_DELETE", { id, title: section.title }, admin.id);
  });
}

export async function createNoteItemAction(sectionId: string, input: NoteItemInput) {
  return mutate(async () => {
    const admin = await requireAdmin();
    const item = await notes.createNoteItem({ ...noteItemSchema.parse(input), sectionId });
    await logAudit("NOTE_ITEM_CREATE", { id: item.id, sectionId, label: item.label }, admin.id);
  });
}

export async function updateNoteItemAction(id: string, input: NoteItemInput) {
  return mutate(async () => {
    const admin = await requireAdmin();
    const item = await notes.updateNoteItem(id, noteItemSchema.parse(input));
    await logAudit("NOTE_ITEM_UPDATE", { id, label: item.label }, admin.id);
  });
}

export async function deleteNoteItemAction(id: string) {
  return mutate(async () => {
    const admin = await requireAdmin();
    const item = await notes.deleteNoteItem(id);
    await logAudit("NOTE_ITEM_DELETE", { id, label: item.label }, admin.id);
  });
}
