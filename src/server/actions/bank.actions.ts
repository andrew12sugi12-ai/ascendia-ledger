"use server";

import { bankPairSchema, type BankPairInput } from "@/lib/validation/bank";
import { statementProblem } from "@/lib/upload-rules";
import { mutate, requireAccounting } from "@/server/action";
import { UserError } from "@/server/errors";
import {
  deleteStatement,
  importStatement,
  pairBank,
  unpairBank,
} from "@/server/services/bank.service";

export async function uploadStatementAction(form: FormData) {
  return mutate(async () => {
    const user = await requireAccounting();
    const [file, accountId] = [form.get("file"), form.get("accountId")];
    const upload = file instanceof File ? file : new File([], "");
    const problem = statementProblem(upload);
    if (problem) throw new UserError(...problem);
    return importStatement(
      {
        accountId: String(accountId ?? ""),
        fileName: upload.name,
        bytes: Buffer.from(await upload.arrayBuffer()),
      },
      user.id
    );
  });
}

export async function deleteStatementAction(id: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await deleteStatement(id, user.id);
  });
}

export async function pairBankAction(input: BankPairInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await pairBank(bankPairSchema.parse(input), user.id);
  });
}

export async function unpairBankAction(matchId: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await unpairBank(matchId, user.id);
  });
}
