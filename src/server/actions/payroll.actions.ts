"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import {
  employeeSchema,
  createRunSchema,
  updateRunItemsSchema,
  postRunSchema,
  type EmployeeFormInput,
  type CreateRunInput,
  type UpdateRunItemsInput,
  type PostRunInput,
} from "@/lib/validation/payroll";
import {
  createEmployee,
  updateEmployee,
  createPayrollRun,
  updatePayrollRunItems,
  postPayrollRun,
} from "@/server/services/payroll.service";

async function requireManage() {
  const session = await auth();
  const role = session?.user?.role;
  if (!session?.user || (role !== "ADMIN" && role !== "BOOKKEEPER")) {
    throw new Error("Not authorized");
  }
  return session.user;
}

export async function createEmployeeAction(input: EmployeeFormInput) {
  const user = await requireManage();
  const parsed = employeeSchema.parse(input);
  const res = await createEmployee(parsed, user.id);
  revalidatePath("/liabilities/employees");
  return { id: res.id };
}

export async function updateEmployeeAction(id: string, input: EmployeeFormInput) {
  await requireManage();
  const parsed = employeeSchema.parse(input);
  await updateEmployee(id, parsed);
  revalidatePath("/liabilities/employees");
  return { ok: true };
}

export async function createPayrollRunAction(input: CreateRunInput) {
  const user = await requireManage();
  const parsed = createRunSchema.parse(input);
  const res = await createPayrollRun({ ...parsed, createdById: user.id });
  revalidatePath("/liabilities/payroll");
  return res;
}

export async function updatePayrollRunItemsAction(input: UpdateRunItemsInput) {
  await requireManage();
  const parsed = updateRunItemsSchema.parse(input);
  await updatePayrollRunItems(parsed.runId, parsed.items);
  revalidatePath(`/liabilities/payroll/${parsed.runId}`);
  return { ok: true };
}

export async function postPayrollRunAction(input: PostRunInput) {
  const user = await requireManage();
  const parsed = postRunSchema.parse(input);
  const res = await postPayrollRun({ ...parsed, createdById: user.id });
  revalidatePath("/liabilities/payroll");
  revalidatePath(`/liabilities/payroll/${parsed.runId}`);
  revalidatePath("/journal-entries");
  return res;
}
