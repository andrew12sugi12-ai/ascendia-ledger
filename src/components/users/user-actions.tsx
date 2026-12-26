"use client";

import { useI18n } from "@/components/i18n-provider";
import { ActiveSelect } from "@/components/ui/active-select";
import { SelectField, TextField } from "@/components/ui/fields";
import { Field } from "@/components/ui/form";
import { FormDialog } from "@/components/ui/form-dialog";
import {
  ROLES,
  resetPasswordSchema,
  updateUserSchema,
  type UpdateUserInput,
} from "@/lib/validation/user";
import { resetPasswordAction, updateUserAction } from "@/server/actions/users.actions";

export function UserActions({ id, user }: { id: string; user: UpdateUserInput }) {
  const { dict } = useI18n();
  return (
    <div className="flex flex-wrap gap-1.5 sm:justify-end">
      <FormDialog
        size="xs"
        variant="outline"
        button={dict.common.edit}
        title={`${dict.common.edit} — ${user.name}`}
        confirmLabel={dict.common.saveChanges}
        done={dict.admin.userUpdated}
        schema={updateUserSchema}
        defaultValues={user}
        action={(values) => updateUserAction(id, values)}
      >
        {({ control }) => (
          <>
            <TextField control={control} name="name" label={dict.common.name} />
            <TextField control={control} name="email" type="email" label={dict.common.email} />
            <SelectField
              control={control}
              name="role"
              label={dict.users.role}
              options={ROLES.map((role) => ({ id: role, label: dict.roles[role] }))}
            />
            <Field
              control={control}
              name="isActive"
              label={dict.common.status}
              help={dict.admin.inactiveUserHelp}
            >
              {({ value, onChange, ref }) => (
                <ActiveSelect ref={ref} value={value} onValueChange={onChange} />
              )}
            </Field>
          </>
        )}
      </FormDialog>
      <FormDialog
        size="xs"
        variant="outline"
        button={dict.admin.resetPassword}
        description={user.name}
        done={dict.admin.passwordReset}
        schema={resetPasswordSchema}
        defaultValues={{ password: "" }}
        action={(values) => resetPasswordAction(id, values)}
      >
        {({ control }) => (
          <TextField
            control={control}
            name="password"
            type="password"
            label={dict.admin.newPassword}
          />
        )}
      </FormDialog>
    </div>
  );
}
