import { auth } from "@/auth";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { Linkify } from "@/components/shared/linkify";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/link-button";
import { SearchBox } from "@/components/ui/search-box";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getDict } from "@/lib/i18n/server";
import { deleteAccountAction } from "@/server/actions/accounts.actions";
import { listAccounts } from "@/server/services/accounts.service";
import { isPostingAccount } from "@/server/services/posting-accounts";

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const [dict, session, accounts, { q = "" }] = await Promise.all([
    getDict(),
    auth(),
    listAccounts(),
    searchParams,
  ]);
  const t = dict.accounts;
  const isAdmin = session?.user.role === "ADMIN";
  const wanted = q.trim().toLowerCase();
  const rows = accounts.filter((a) => `${a.code} ${a.name}`.toLowerCase().includes(wanted));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <LinkButton href="/accounts/new">{t.newAccount}</LinkButton>
      </div>
      <SearchBox placeholder={t.searchHint} />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-20">{dict.common.code}</TableHead>
            <TableHead>{dict.common.name}</TableHead>
            <TableHead className="hidden sm:table-cell">{dict.common.type}</TableHead>
            <TableHead className="hidden md:table-cell">{t.normalBalance}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((a) => {
            const type = [
              dict.accountTypes[a.type],
              a.expenseCategory && dict.expenseCategories[a.expenseCategory],
              a.isLongTerm && t.longTerm,
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <TableRow key={a.id}>
                <TableCell className="align-top font-mono">{a.code}</TableCell>
                <TableCell className="whitespace-normal">
                  {a.name}
                  {!a.isActive && (
                    <Badge variant="secondary" className="ml-2">
                      {dict.common.inactive}
                    </Badge>
                  )}
                  <span className="block text-xs text-muted-foreground sm:hidden">{type}</span>
                  {a.notes && (
                    <Linkify
                      text={a.notes}
                      className="mt-0.5 block text-xs whitespace-pre-wrap text-muted-foreground"
                    />
                  )}
                </TableCell>
                <TableCell className="hidden text-muted-foreground sm:table-cell">{type}</TableCell>
                <TableCell className="hidden text-muted-foreground md:table-cell">
                  {a.normalBalance === "DEBIT" ? dict.common.debit : dict.common.credit}
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <LinkButton href={`/accounts/${a.id}/edit`} variant="outline" size="xs">
                      {dict.common.edit}
                    </LinkButton>
                    {isAdmin && !isPostingAccount(a.code) && (
                      <ConfirmDeleteButton
                        action={deleteAccountAction.bind(null, a.id)}
                        description={`${a.code} — ${a.name}`}
                        size="xs"
                      />
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                {wanted ? dict.list.nothing : t.noAccounts}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
