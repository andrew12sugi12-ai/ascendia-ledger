import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CreateUserDialog } from "@/components/users/create-user-dialog";
import { UserActions } from "@/components/users/user-actions";
import { getDict } from "@/lib/i18n/server";
import { listUsers } from "@/server/services/users.service";

export default async function UsersPage() {
  const session = await auth();
  if (session?.user.role !== "ADMIN") redirect("/dashboard");
  const [dict, users] = await Promise.all([getDict(), listUsers()]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{dict.users.title}</h1>
        <CreateUserDialog />
      </div>

      <Table cards>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.common.name}</TableHead>
            <TableHead>{dict.users.role}</TableHead>
            <TableHead>{dict.users.created}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map((user) => (
            <TableRow key={user.id}>
              <TableCell className="wrap-anywhere whitespace-normal">
                <span className="font-medium">{user.name}</span>
                <span className="block text-xs text-muted-foreground">{user.email}</span>
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1">
                  <Badge variant={user.role === "ADMIN" ? "default" : "secondary"}>
                    {dict.roles[user.role]}
                  </Badge>
                  {!user.isActive && <Badge variant="outline">{dict.common.inactive}</Badge>}
                </div>
              </TableCell>
              <TableCell className="max-sm:hidden">
                {user.createdAt.toLocaleDateString("id-ID")}
              </TableCell>
              <TableCell className="max-sm:col-span-2">
                <UserActions
                  id={user.id}
                  user={{
                    name: user.name,
                    email: user.email,
                    role: user.role,
                    isActive: user.isActive,
                  }}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
