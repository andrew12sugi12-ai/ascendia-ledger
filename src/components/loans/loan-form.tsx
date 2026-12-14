"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { createLoanAction } from "@/server/actions/loans.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Acct = { id: string; code: string; name: string };

export function LoanForm({
  liabilityAccounts,
  cashBankAccounts,
  expenseAccounts,
  defaultLoanAccountId,
  defaultInterestAccountId,
}: {
  liabilityAccounts: Acct[];
  cashBankAccounts: Acct[];
  expenseAccounts: Acct[];
  defaultLoanAccountId?: string;
  defaultInterestAccountId?: string;
}) {
  const { dict } = useI18n();
  const t = dict.loans;
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);

  const [lenderName, setLenderName] = useState("");
  const [lenderType, setLenderType] = useState("BANK");
  const [reference, setReference] = useState("");
  const [principal, setPrincipal] = useState<number | undefined>(undefined);
  const [ratePercent, setRatePercent] = useState("");
  const [rateType, setRateType] = useState("FIXED");
  const [interestMethod, setInterestMethod] = useState("ANUITAS");
  const [frequency, setFrequency] = useState("MONTHLY");
  const [termMonths, setTermMonths] = useState("12");
  const [startDate, setStartDate] = useState(today);
  const [firstDueDate, setFirstDueDate] = useState(today);
  const [loanAccountId, setLoanAccountId] = useState(defaultLoanAccountId ?? "");
  const [disbursementAccountId, setDisbursementAccountId] = useState("");
  const [interestAccountId, setInterestAccountId] = useState(defaultInterestAccountId ?? "");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const acctLabel = (a: Acct) => `${a.code} · ${a.name}`;

  async function submit() {
    setSaving(true);
    try {
      const res = await createLoanAction({
        reference: reference.trim() || undefined,
        lenderName: lenderName.trim(),
        lenderType: lenderType as "BANK",
        principal: principal ?? 0,
        annualInterestRate: (parseFloat(ratePercent) || 0) / 100,
        rateType: rateType as "FIXED",
        interestMethod: interestMethod as "ANUITAS",
        frequency: frequency as "MONTHLY",
        termMonths: parseInt(termMonths, 10) || 0,
        startDate: new Date(startDate),
        firstDueDate: new Date(firstDueDate),
        loanAccountId,
        disbursementAccountId,
        interestAccountId,
        notes: notes.trim() || undefined,
      });
      toast.success(t.created);
      router.push(`/liabilities/loans/${res.loanId}`);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t.detailsTitle}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{t.lenderName}</Label>
            <Input value={lenderName} onChange={(e) => setLenderName(e.target.value)} placeholder={t.lenderNamePlaceholder} />
          </div>
          <div className="space-y-1.5">
            <Label>{t.lenderType}</Label>
            <Select value={lenderType} onValueChange={(v) => setLenderType(v ?? "BANK")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="BANK">{t.lenderBank}</SelectItem>
                <SelectItem value="LEASING">{t.lenderLeasing}</SelectItem>
                <SelectItem value="SHAREHOLDER">{t.lenderShareholder}</SelectItem>
                <SelectItem value="AFFILIATE">{t.lenderAffiliate}</SelectItem>
                <SelectItem value="OTHER">{t.lenderOther}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>{t.reference}</Label>
            <Input value={reference} onChange={(e) => setReference(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t.termsTitle}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{t.principal}</Label>
            <CurrencyInput value={principal} onValueChange={setPrincipal} />
          </div>
          <div className="space-y-1.5">
            <Label>{t.annualRate}</Label>
            <Input type="number" step="0.01" value={ratePercent} onChange={(e) => setRatePercent(e.target.value)} className="text-right tabular-nums" />
          </div>
          <div className="space-y-1.5">
            <Label>{t.rateType}</Label>
            <Select value={rateType} onValueChange={(v) => setRateType(v ?? "FIXED")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="FIXED">{t.rateFixed}</SelectItem>
                <SelectItem value="FLOATING">{t.rateFloating}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{t.interestMethod}</Label>
            <Select value={interestMethod} onValueChange={(v) => setInterestMethod(v ?? "ANUITAS")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ANUITAS">{t.methodAnuitas}</SelectItem>
                <SelectItem value="EFEKTIF">{t.methodEfektif}</SelectItem>
                <SelectItem value="FLAT">{t.methodFlat}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{t.frequency}</Label>
            <Select value={frequency} onValueChange={(v) => setFrequency(v ?? "MONTHLY")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="MONTHLY">{t.freqMonthly}</SelectItem>
                <SelectItem value="QUARTERLY">{t.freqQuarterly}</SelectItem>
                <SelectItem value="BULLET">{t.freqBullet}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{t.termMonths}</Label>
            <Input type="number" min="1" value={termMonths} onChange={(e) => setTermMonths(e.target.value)} className="text-right tabular-nums" />
          </div>
          <div className="space-y-1.5">
            <Label>{t.startDate}</Label>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>{t.firstDueDate}</Label>
            <Input type="date" value={firstDueDate} onChange={(e) => setFirstDueDate(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t.accountsTitle}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{t.loanAccount}</Label>
            <Select value={loanAccountId} onValueChange={(v) => setLoanAccountId(v ?? "")}>
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>
                {liabilityAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{acctLabel(a)}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t.loanAccountHint}</p>
          </div>
          <div className="space-y-1.5">
            <Label>{t.disbursementAccount}</Label>
            <Select value={disbursementAccountId} onValueChange={(v) => setDisbursementAccountId(v ?? "")}>
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>
                {cashBankAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{acctLabel(a)}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t.disbursementAccountHint}</p>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>{t.interestAccount}</Label>
            <Select value={interestAccountId} onValueChange={(v) => setInterestAccountId(v ?? "")}>
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>
                {expenseAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{acctLabel(a)}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t.interestAccountHint}</p>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>{t.notes}</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button
          onClick={submit}
          disabled={saving || !lenderName.trim() || !principal || !loanAccountId || !disbursementAccountId || !interestAccountId}
        >
          {saving ? dict.common.saving : t.create}
        </Button>
      </div>
    </div>
  );
}
