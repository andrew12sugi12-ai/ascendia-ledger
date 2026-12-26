"use server";

import {
  createRunSchema,
  employeeSchema,
  postRunSchema,
  updateRunItemsSchema,
  type CreateRunInput,
  type EmployeeFormInput,
  type PostRunInput,
  type UpdateRunItemsInput,
} from "@/lib/validation/payroll";
import { mutate, requireAccounting } from "@/server/action";
import * as payroll from "@/server/services/payroll.service";

export async function createEmployeeAction(input: EmployeeFormInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    const { id } = await payroll.createEmployee(employeeSchema.parse(input), user.id);
    return { id };
  });
}

export async function updateEmployeeAction(id: string, input: EmployeeFormInput) {
  return mutate(async () => {
    await requireAccounting();
    await payroll.updateEmployee(id, employeeSchema.parse(input));
    return { id };
  });
}

export async function createPayrollRunAction(input: CreateRunInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    return payroll.createPayrollRun({ ...createRunSchema.parse(input), createdById: user.id });
  });
}

export async function updatePayrollRunItemsAction(input: UpdateRunItemsInput) {
  return mutate(async () => {
    await requireAccounting();
    const { runId, items } = updateRunItemsSchema.parse(input);
    await payroll.updatePayrollRunItems(runId, items);
  });
}

export async function postPayrollRunAction(input: PostRunInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await payroll.postPayrollRun({ ...postRunSchema.parse(input), createdById: user.id });
  });
}

/** Take a posted month back out of the books, so that it can be corrected. */
export async function reopenPayrollRunAction(runId: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await payroll.reopenPayrollRun(runId, user.id);
  });
}

export async function deletePayrollRunAction(runId: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await payroll.deletePayrollRun(runId, user.id);
  });
}
