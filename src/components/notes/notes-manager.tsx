"use client";

import { useState } from "react";
import { Copy, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/fields";
import { FormDialog } from "@/components/ui/form-dialog";
import { fill } from "@/lib/i18n/fill";
import { noteItemSchema, noteSectionSchema } from "@/lib/validation/note";
import {
  createNoteItemAction,
  createNoteSectionAction,
  deleteNoteItemAction,
  deleteNoteSectionAction,
  renameNoteSectionAction,
  updateNoteItemAction,
} from "@/server/actions/notes.actions";
import type { NoteItemView, NoteSectionView } from "@/server/services/notes.service";

export function NotesManager({ sections }: { sections: NoteSectionView[] }) {
  const { dict } = useI18n();
  const t = dict.notes;
  return (
    <div className="space-y-6">
      <p className="rounded-md border border-warning/30 bg-warning/5 p-3 text-xs text-muted-foreground">
        {t.securityNote}
      </p>
      <SectionDialog />

      {sections.length === 0 && (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {t.empty}
        </p>
      )}
      {sections.map((section) => (
        <section key={section.id} className="rounded-xl border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
            <h2 className="min-w-0 font-semibold tracking-tight wrap-anywhere">{section.title}</h2>
            <div className="flex gap-1.5">
              <SectionDialog section={section} />
              <ConfirmDeleteButton
                size="xs"
                description={section.title}
                body={fill(t.deleteSectionBody, { title: section.title })}
                action={() => deleteNoteSectionAction(section.id)}
              />
            </div>
          </div>
          <div className="divide-y">
            {section.items.length === 0 && (
              <p className="p-4 text-sm text-muted-foreground">{t.noItems}</p>
            )}
            {section.items.map((item) => (
              <ItemRow key={item.id} item={item} sectionId={section.id} />
            ))}
          </div>
          <div className="border-t px-4 py-3">
            <ItemDialog sectionId={section.id} />
          </div>
        </section>
      ))}
    </div>
  );
}

/** Adds a section, or renames one. */
function SectionDialog({ section }: { section?: NoteSectionView }) {
  const { dict } = useI18n();
  const t = dict.notes;
  return (
    <FormDialog
      button={section ? dict.common.edit : t.addSection}
      title={section ? t.renameSection : t.addSection}
      confirmLabel={t.save}
      done={section ? t.sectionRenamed : t.sectionAdded}
      size={section ? "xs" : "default"}
      variant={section ? "outline" : "default"}
      schema={noteSectionSchema}
      defaultValues={{ title: section?.title ?? "" }}
      action={(values) =>
        section ? renameNoteSectionAction(section.id, values) : createNoteSectionAction(values)
      }
    >
      {({ control }) => (
        <TextField
          control={control}
          name="title"
          label={t.sectionName}
          placeholder={t.newSectionPlaceholder}
        />
      )}
    </FormDialog>
  );
}

/** Adds an entry to a section, or changes one. */
function ItemDialog({ sectionId, item }: { sectionId: string; item?: NoteItemView }) {
  const { dict } = useI18n();
  const t = dict.notes;
  return (
    <FormDialog
      button={item ? dict.common.edit : t.addItem}
      title={item ? t.editItem : t.addItem}
      confirmLabel={t.save}
      done={item ? t.itemUpdated : t.itemAdded}
      size={item ? "xs" : "sm"}
      variant="outline"
      schema={noteItemSchema}
      defaultValues={{
        label: item?.label ?? "",
        secret: item?.secret ?? "",
        notes: item?.notes ?? "",
      }}
      action={(values) =>
        item ? updateNoteItemAction(item.id, values) : createNoteItemAction(sectionId, values)
      }
    >
      {({ control }) => (
        <>
          <TextField
            control={control}
            name="label"
            label={t.labelField}
            placeholder={t.labelPlaceholder}
          />
          <TextField
            control={control}
            name="secret"
            label={t.valueField}
            placeholder={t.valuePlaceholder}
          />
          <TextField
            control={control}
            name="notes"
            label={t.notesField}
            placeholder={dict.common.optional}
          />
        </>
      )}
    </FormDialog>
  );
}

function ItemRow({ item, sectionId }: { item: NoteItemView; sectionId: string }) {
  const { dict } = useI18n();
  const t = dict.notes;
  const [shown, setShown] = useState(false);

  const copy = () =>
    navigator.clipboard.writeText(item.secret).then(
      () => toast.success(t.copied),
      () => toast.error(dict.common.somethingWentWrong)
    );

  return (
    <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-medium wrap-anywhere">{item.label}</p>
        <div className="flex items-center gap-1">
          <code className="min-w-0 rounded bg-muted px-2 py-1 font-mono text-sm wrap-anywhere">
            {shown ? item.secret || "—" : "••••••••••"}
          </code>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={shown ? t.hide : t.reveal}
            onClick={() => setShown(!shown)}
          >
            {shown ? <EyeOff /> : <Eye />}
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label={t.copy} onClick={copy}>
            <Copy />
          </Button>
        </div>
        {item.notes && (
          <p className="text-xs text-muted-foreground wrap-anywhere">{item.notes}</p>
        )}
      </div>
      <div className="flex gap-1.5">
        <ItemDialog sectionId={sectionId} item={item} />
        <ConfirmDeleteButton
          size="xs"
          description={item.label}
          body={fill(t.deleteItemBody, { label: item.label })}
          action={() => deleteNoteItemAction(item.id)}
        />
      </div>
    </div>
  );
}
