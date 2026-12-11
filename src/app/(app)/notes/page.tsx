import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { listNoteSections } from "@/server/services/notes.service";
import { NotesManager } from "@/components/notes/notes-manager";

export default async function NotesPage() {
  const session = await auth();
  // Admin-only vault. Non-admins never see this in nav, but guard the route too.
  if (session?.user.role !== "ADMIN") redirect("/dashboard");

  const dict = await getDict();
  const sections = await listNoteSections();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">{dict.notes.title}</h1>
        <p className="text-sm text-muted-foreground">{dict.notes.subtitle}</p>
      </div>
      <NotesManager sections={sections} />
    </div>
  );
}
