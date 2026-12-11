"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import {
  createNoteSection,
  renameNoteSection,
  deleteNoteSection,
  createNoteItem,
  updateNoteItem,
  deleteNoteItem,
} from "@/server/services/notes.service";
import { logAudit } from "@/server/services/audit.service";

export type NoteResult = { ok: true; id?: string } | { ok: false; message: string };

async function requireAdmin() {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    throw new Error("Admin access required");
  }
  return session.user;
}

function done(id?: string): NoteResult {
  revalidatePath("/notes");
  return { ok: true, id };
}

export async function createNoteSectionAction(title: string): Promise<NoteResult> {
  try {
    const admin = await requireAdmin();
    if (!title.trim()) return { ok: false, message: "Section name is required" };
    const section = await createNoteSection(title);
    // Never log secret values — only structural changes.
    await logAudit("NOTE_SECTION_CREATE", { id: section.id, title: section.title }, admin.id);
    return done(section.id);
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not create section" };
  }
}

export async function renameNoteSectionAction(id: string, title: string): Promise<NoteResult> {
  try {
    const admin = await requireAdmin();
    if (!title.trim()) return { ok: false, message: "Section name is required" };
    await renameNoteSection(id, title);
    await logAudit("NOTE_SECTION_RENAME", { id, title }, admin.id);
    return done();
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not rename section" };
  }
}

export async function deleteNoteSectionAction(id: string): Promise<NoteResult> {
  try {
    const admin = await requireAdmin();
    await deleteNoteSection(id);
    await logAudit("NOTE_SECTION_DELETE", { id }, admin.id);
    return done();
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not delete section" };
  }
}

export async function createNoteItemAction(input: {
  sectionId: string;
  label: string;
  secret: string;
  notes?: string;
}): Promise<NoteResult> {
  try {
    const admin = await requireAdmin();
    if (!input.label.trim()) return { ok: false, message: "Label is required" };
    const item = await createNoteItem(input);
    await logAudit("NOTE_ITEM_CREATE", { id: item.id, sectionId: input.sectionId, label: item.label }, admin.id);
    return done(item.id);
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not add entry" };
  }
}

export async function updateNoteItemAction(
  id: string,
  input: { label: string; secret: string; notes?: string }
): Promise<NoteResult> {
  try {
    const admin = await requireAdmin();
    if (!input.label.trim()) return { ok: false, message: "Label is required" };
    await updateNoteItem(id, input);
    await logAudit("NOTE_ITEM_UPDATE", { id, label: input.label }, admin.id);
    return done();
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not update entry" };
  }
}

export async function deleteNoteItemAction(id: string): Promise<NoteResult> {
  try {
    const admin = await requireAdmin();
    await deleteNoteItem(id);
    await logAudit("NOTE_ITEM_DELETE", { id }, admin.id);
    return done();
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not delete entry" };
  }
}
