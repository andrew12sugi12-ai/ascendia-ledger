"use client";

import { useI18n } from "@/components/i18n-provider";
import { ActiveSelect } from "@/components/ui/active-select";
import { MoneyField, NoteField, TextField } from "@/components/ui/fields";
import { Field } from "@/components/ui/form";
import { FormDialog } from "@/components/ui/form-dialog";
import { employeeSchema, type EmployeeFormInput } from "@/lib/validation/payroll";
import { createEmployeeAction, updateEmployeeAction } from "@/server/actions/payroll.actions";

export function EmployeeFormButton({
  employee,
}: {
  employee?: { id: string; values: EmployeeFormInput };
}) {
  const { dict } = useI18n();
  const t = dict.payroll;
  return (
    <FormDialog
      button={employee ? dict.common.edit : t.addEmployee}
      title={employee ? t.editEmployee : t.addEmployee}
      confirmLabel={employee ? dict.common.saveChanges : t.addEmployee}
      size={employee ? "sm" : "default"}
      variant={employee ? "outline" : "default"}
      done={employee ? t.employeeUpdated : t.employeeCreated}
      schema={employeeSchema}
      defaultValues={
        employee?.values ?? {
          name: "",
          position: "",
          baseSalary: 0,
          active: true,
          npwp: "",
          notes: "",
        }
      }
      action={(values) =>
        employee ? updateEmployeeAction(employee.id, values) : createEmployeeAction(values)
      }
    >
      {({ control }) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField control={control} name="name" label={t.employeeName} />
          <TextField control={control} name="position" label={t.position} />
          <MoneyField control={control} name="baseSalary" label={t.baseSalary} />
          <TextField control={control} name="npwp" label={t.npwp} />
          {employee && (
            <Field control={control} name="active" label={dict.common.status}>
              {({ value, onChange, ref }) => (
                <ActiveSelect ref={ref} value={value} onValueChange={onChange} />
              )}
            </Field>
          )}
          <NoteField
            control={control}
            name="notes"
            label={t.notes}
            className="sm:col-span-2"
          />
        </div>
      )}
    </FormDialog>
  );
}
