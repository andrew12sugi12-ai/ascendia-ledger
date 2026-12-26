"use client";

import { useI18n } from "@/components/i18n-provider";
import { SelectField, TextField } from "@/components/ui/fields";
import { FormDialog } from "@/components/ui/form-dialog";
import { ROLES, createUserSchema } from "@/lib/validation/user";
import { createUserAction } from "@/server/actions/users.actions";

export function CreateUserDialog() {
  const { dict } = useI18n();
  return (
    <FormDialog
      button={dict.users.newUser}
      confirmLabel={dict.users.createUser}
      done={dict.users.userCreated}
      schema={createUserSchema}
      defaultValues={{ name: "", email: "", password: "", role: "BOOKKEEPER" }}
      action={createUserAction}
    >
      {({ control }) => (
        <>
          <TextField control={control} name="name" label={dict.common.name} />
          <TextField control={control} name="email" type="email" label={dict.common.email} />
          <TextField
            control={control}
            name="password"
            type="password"
            label={dict.admin.newUserPassword}
          />
          <SelectField
            control={control}
            name="role"
            label={dict.users.role}
            options={ROLES.map((id) => ({ id, label: dict.roles[id] }))}
          />
        </>
      )}
    </FormDialog>
  );
}
