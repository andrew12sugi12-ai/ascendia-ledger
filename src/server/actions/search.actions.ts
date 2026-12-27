"use server";

import { requireRole, run } from "@/server/action";
import { searchAll } from "@/server/services/search.service";

export async function searchAction(typed: string) {
  return run(async () => searchAll(await requireRole(), String(typed)));
}
