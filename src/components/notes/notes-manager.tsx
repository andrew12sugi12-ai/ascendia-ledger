"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, EyeOff, Copy, Pencil, Trash2, Plus } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { NoteSectionView, NoteItemView } from "@/server/services/notes.service";
import {
  createNoteSectionAction,
  renameNoteSectionAction,
  deleteNoteSectionAction,
  createNoteItemAction,
  updateNoteItemAction,
  deleteNoteItemAction,
  type NoteResult,
} from "@/server/actions/notes.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function NotesManager({ sections }: { sections: NoteSectionView[] }) {
  const { dict } = useI18n();
  const t = dict.notes;
  const router = useRouter();
  const [newSection, setNewSection] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<NoteResult>, okMsg?: string) {
    setBusy(true);
    const res = await fn();
    setBusy(false);
    if (res.ok) {
      if (okMsg) toast.success(okMsg);
      router.refresh();
      return true;
    }
    toast.error(res.message);
    return false;
  }

  async function addSection(e: React.FormEvent) {
    e.preventDefault();
    if (!newSection.trim()) return;
    const ok = await run(() => createNoteSectionAction(newSection.trim()), t.sectionAdded);
    if (ok) setNewSection("");
  }

  return (
    <div className="space-y-6">
      <p className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-muted-foreground">
        {t.securityNote}
      </p>

      <form onSubmit={addSection} className="flex flex-col gap-2 sm:flex-row">
        <Input
          value={newSection}
          onChange={(e) => setNewSection(e.target.value)}
          placeholder={t.newSectionPlaceholder}
          className="sm:max-w-xs"
        />
        <Button type="submit" disabled={busy || !newSection.trim()}>
          <Plus className="size-4" /> {t.addSection}
        </Button>
      </form>

      {sections.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {t.empty}
        </p>
      ) : (
        <div className="space-y-5">
          {sections.map((section) => (
            <SectionCard key={section.id} section={section} run={run} busy={busy} />
          ))}
        </div>
      )}
    </div>
  );
}

function SectionCard({
  section,
  run,
  busy,
}: {
  section: NoteSectionView;
  run: (fn: () => Promise<NoteResult>, okMsg?: string) => Promise<boolean>;
  busy: boolean;
}) {
  const { dict } = useI18n();
  const t = dict.notes;

  return (
    <div className="rounded-xl border bg-card">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <h2 className="text-base font-semibold tracking-tight">{section.title}</h2>
        <div className="flex items-center gap-1.5">
          <RenameSectionDialog section={section} run={run} busy={busy} />
          <ConfirmButton
            label={dict.admin.delete}
            title={t.deleteSectionTitle}
            body={t.deleteSectionBody.replace("{title}", section.title)}
            onConfirm={() => run(() => deleteNoteSectionAction(section.id), t.sectionDeleted)}
            busy={busy}
          />
        </div>
      </div>

      <div className="divide-y">
        {section.items.length === 0 && (
          <p className="px-4 py-4 text-sm text-muted-foreground">{t.noItems}</p>
        )}
        {section.items.map((item) => (
          <ItemRow key={item.id} item={item} run={run} busy={busy} />
        ))}
      </div>

      <div className="border-t px-4 py-3">
        <ItemDialog
          mode="create"
          sectionId={section.id}
          run={run}
          busy={busy}
          trigger={
            <Button variant="outline" size="sm">
              <Plus className="size-4" /> {t.addItem}
            </Button>
          }
        />
      </div>
    </div>
  );
}

function ItemRow({
  item,
  run,
  busy,
}: {
  item: NoteItemView;
  run: (fn: () => Promise<NoteResult>, okMsg?: string) => Promise<boolean>;
  busy: boolean;
}) {
  const { dict } = useI18n();
  const t = dict.notes;
  const [revealed, setRevealed] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(item.secret);
      toast.success(t.copied);
    } catch {
      toast.error(dict.common.somethingWentWrong);
    }
  }

  return (
    <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-medium">{item.label}</p>
        <div className="flex items-center gap-2">
          <code className="truncate rounded bg-muted px-2 py-1 font-mono text-sm">
            {revealed ? item.secret || "—" : "••••••••••"}
          </code>
          <button
            type="button"
            onClick={() => setRevealed((v) => !v)}
            className="text-muted-foreground hover:text-foreground"
            aria-label={revealed ? t.hide : t.reveal}
          >
            {revealed ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
          <button
            type="button"
            onClick={copy}
            className="text-muted-foreground hover:text-foreground"
            aria-label={t.copy}
          >
            <Copy className="size-4" />
          </button>
        </div>
        {item.notes && <p className="text-xs text-muted-foreground">{item.notes}</p>}
      </div>
      <div className="flex items-center gap-1.5">
        <ItemDialog
          mode="edit"
          item={item}
          run={run}
          busy={busy}
          trigger={
            <Button variant="outline" size="xs">
              <Pencil className="size-3.5" /> {dict.common.edit}
            </Button>
          }
        />
        <ConfirmButton
          label={dict.admin.delete}
          title={t.deleteItemTitle}
          body={t.deleteItemBody.replace("{label}", item.label)}
          onConfirm={() => run(() => deleteNoteItemAction(item.id), t.itemDeleted)}
          busy={busy}
          size="xs"
        />
      </div>
    </div>
  );
}

function ItemDialog({
  mode,
  sectionId,
  item,
  run,
  busy,
  trigger,
}: {
  mode: "create" | "edit";
  sectionId?: string;
  item?: NoteItemView;
  run: (fn: () => Promise<NoteResult>, okMsg?: string) => Promise<boolean>;
  busy: boolean;
  trigger: React.ReactNode;
}) {
  const { dict } = useI18n();
  const t = dict.notes;
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState(item?.label ?? "");
  const [secret, setSecret] = useState(item?.secret ?? "");
  const [notes, setNotes] = useState(item?.notes ?? "");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim()) {
      toast.error(t.labelRequired);
      return;
    }
    const ok = await run(
      () =>
        mode === "create"
          ? createNoteItemAction({ sectionId: sectionId!, label, secret, notes })
          : updateNoteItemAction(item!.id, { label, secret, notes }),
      mode === "create" ? t.itemAdded : t.itemUpdated
    );
    if (ok) {
      setOpen(false);
      if (mode === "create") {
        setLabel("");
        setSecret("");
        setNotes("");
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger as React.ReactElement} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mode === "create" ? t.addItem : t.editItem}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1.5">
            <Label>{t.labelField}</Label>
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t.labelPlaceholder} />
          </div>
          <div className="space-y-1.5">
            <Label>{t.valueField}</Label>
            <Input value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={t.valuePlaceholder} />
          </div>
          <div className="space-y-1.5">
            <Label>
              {t.notesField} <span className="text-muted-foreground">({dict.common.optional})</span>
            </Label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {dict.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.save}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RenameSectionDialog({
  section,
  run,
  busy,
}: {
  section: NoteSectionView;
  run: (fn: () => Promise<NoteResult>, okMsg?: string) => Promise<boolean>;
  busy: boolean;
}) {
  const { dict } = useI18n();
  const t = dict.notes;
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(section.title);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const ok = await run(() => renameNoteSectionAction(section.id, title), t.sectionRenamed);
    if (ok) setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="xs" />}>
        <Pencil className="size-3.5" /> {dict.common.edit}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.renameSection}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {dict.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {t.save}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ConfirmButton({
  label,
  title,
  body,
  onConfirm,
  busy,
  size = "sm",
}: {
  label: string;
  title: string;
  body: string;
  onConfirm: () => Promise<boolean>;
  busy: boolean;
  size?: "sm" | "xs";
}) {
  const { dict } = useI18n();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="destructive" size={size} />}>
        <Trash2 className="size-3.5" /> {label}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">{body}</p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            {dict.common.cancel}
          </Button>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={async () => {
              const ok = await onConfirm();
              if (ok) setOpen(false);
            }}
          >
            {label}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
