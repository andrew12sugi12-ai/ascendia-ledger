import { prisma } from "@/lib/prisma";
import { encryptSecret, decryptSecret } from "@/lib/secure-notes";

export type NoteItemView = {
  id: string;
  label: string;
  secret: string; // decrypted
  notes: string | null;
};

export type NoteSectionView = {
  id: string;
  title: string;
  items: NoteItemView[];
};

export async function listNoteSections(): Promise<NoteSectionView[]> {
  const sections = await prisma.noteSection.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: {
      items: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
    },
  });
  return sections.map((s) => ({
    id: s.id,
    title: s.title,
    items: s.items.map((i) => ({
      id: i.id,
      label: i.label,
      secret: decryptSecret(i.secret),
      notes: i.notes,
    })),
  }));
}

export async function createNoteSection(title: string) {
  const count = await prisma.noteSection.count();
  return prisma.noteSection.create({
    data: { title: title.trim() || "Untitled", sortOrder: count },
  });
}

export async function renameNoteSection(id: string, title: string) {
  return prisma.noteSection.update({
    where: { id },
    data: { title: title.trim() || "Untitled" },
  });
}

export async function deleteNoteSection(id: string) {
  // Items cascade-delete with the section.
  return prisma.noteSection.delete({ where: { id } });
}

export async function createNoteItem(input: {
  sectionId: string;
  label: string;
  secret: string;
  notes?: string | null;
}) {
  const count = await prisma.noteItem.count({ where: { sectionId: input.sectionId } });
  return prisma.noteItem.create({
    data: {
      sectionId: input.sectionId,
      label: input.label.trim() || "Untitled",
      secret: encryptSecret(input.secret ?? ""),
      notes: input.notes?.trim() || null,
      sortOrder: count,
    },
  });
}

export async function updateNoteItem(
  id: string,
  input: { label: string; secret: string; notes?: string | null }
) {
  return prisma.noteItem.update({
    where: { id },
    data: {
      label: input.label.trim() || "Untitled",
      secret: encryptSecret(input.secret ?? ""),
      notes: input.notes?.trim() || null,
    },
  });
}

export async function deleteNoteItem(id: string) {
  return prisma.noteItem.delete({ where: { id } });
}
