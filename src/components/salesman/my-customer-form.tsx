"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { createMyCustomerAction } from "@/server/actions/customers.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function MyCustomerForm() {
  const router = useRouter();
  const { dict } = useI18n();
  const t = dict.myToko;

  const [name, setName] = useState("");
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [province, setProvince] = useState("");
  const [city, setCity] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      toast.error(t.nameRequired);
      return;
    }
    setBusy(true);
    const res = await createMyCustomerAction({
      name: name.trim(),
      contactName: contactName.trim() || undefined,
      phone: phone.trim() || undefined,
      address: address.trim() || undefined,
      province: province.trim() || undefined,
      city: city.trim() || undefined,
    });
    setBusy(false);
    if (res.ok) {
      toast.success(t.created);
      router.push("/salesman/customers");
      router.refresh();
    } else {
      toast.error(res.message);
    }
  }

  return (
    <form onSubmit={onSubmit} className="max-w-lg space-y-4">
      <div className="space-y-1.5">
        <Label>{dict.common.name}</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.namePlaceholder} />
      </div>
      <div className="space-y-1.5">
        <Label>
          {dict.common.contactName} <span className="text-muted-foreground">({dict.common.optional})</span>
        </Label>
        <Input value={contactName} onChange={(e) => setContactName(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label>
          {dict.common.phone} <span className="text-muted-foreground">({dict.common.optional})</span>
        </Label>
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label>
          {dict.common.address} <span className="text-muted-foreground">({dict.common.optional})</span>
        </Label>
        <Input value={address} onChange={(e) => setAddress(e.target.value)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>
            {dict.contacts.province} <span className="text-muted-foreground">({dict.common.optional})</span>
          </Label>
          <Input value={province} onChange={(e) => setProvince(e.target.value)} placeholder={dict.contacts.provincePlaceholder} />
        </div>
        <div className="space-y-1.5">
          <Label>
            {dict.contacts.city} <span className="text-muted-foreground">({dict.common.optional})</span>
          </Label>
          <Input value={city} onChange={(e) => setCity(e.target.value)} placeholder={dict.contacts.cityPlaceholder} />
        </div>
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? dict.common.saving : t.create}
        </Button>
        <Button type="button" variant="outline" onClick={() => router.push("/salesman/customers")}>
          {dict.common.cancel}
        </Button>
      </div>
    </form>
  );
}
