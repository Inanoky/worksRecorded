"use client";

import { Loader2, Pencil, Plus } from "lucide-react";
import { type FormEvent, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useForma2Refresh } from "@/flows/default-construction/frontend/forma2-client-refresh";
import {
  getForma2AnalyticsCopy,
  getForma2AnalyticsLocale,
} from "@/flows/default-construction/lib/forma2-analytics-copy";
import { parseDefaultConstructionQuantity } from "@/flows/default-construction/lib/quantity-plan-actual";
import { saveSbStommeForma2Nonconformity } from "@/server/actions/sbstomme-forma2-nonconformities";
import {
  SB_STOMME_NONCONFORMITY_UNITS,
  type SbStommeForma2Nonconformity,
  type SbStommeNonconformityFields,
  sbStommeNonconformityCost,
  sbStommeNonconformityInput,
  sbStommeNonconformityTotal,
  sbStommeNonconformityUnitLabel,
} from "./forma2-nonconformities";

type Copy = ReturnType<typeof getForma2AnalyticsCopy>;
type PricingKind = SbStommeNonconformityFields["pricing"]["kind"];

type Draft = {
  description: string;
  quantity: string;
  unit: SbStommeNonconformityFields["unit"];
  kind: PricingKind;
  amount: string;
  hours: string;
};

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50";

function valueText(value: number | null | undefined) {
  return value == null ? "" : String(value);
}

function draftFromRecord(record?: SbStommeForma2Nonconformity): Draft {
  const pricing = record?.pricing;
  return {
    description: record?.description ?? "",
    quantity: valueText(record?.quantity),
    unit: record?.unit ?? "gab",
    kind: pricing?.kind ?? "fixed",
    amount: valueText(
      pricing?.kind === "fixed" ? pricing.amount : pricing?.rate,
    ),
    hours: valueText(pricing?.kind === "hourly" ? pricing.hours : null),
  };
}

function numberField(value: string) {
  return value.trim()
    ? (parseDefaultConstructionQuantity(value) ?? Number.NaN)
    : null;
}

function draftFields(draft: Draft): SbStommeNonconformityFields {
  const amount = numberField(draft.amount);
  return {
    description: draft.description,
    quantity: numberField(draft.quantity),
    unit: draft.unit,
    pricing:
      draft.kind === "fixed"
        ? { kind: "fixed", amount }
        : draft.kind === "unit"
          ? { kind: "unit", rate: amount }
          : { kind: "hourly", hours: numberField(draft.hours), rate: amount },
  };
}

function money(value: number | null, locale: string, rate = false) {
  return value === null || !Number.isFinite(value)
    ? "—"
    : new Intl.NumberFormat(locale, {
        style: "currency",
        currency: "EUR",
        minimumFractionDigits: 2,
        maximumFractionDigits: rate ? 6 : 2,
      }).format(value);
}

function quantityText(value: number | null, locale: string) {
  return value === null
    ? "—"
    : new Intl.NumberFormat(locale, { maximumFractionDigits: 6 }).format(value);
}

function pricingText(
  record: SbStommeForma2Nonconformity,
  t: Copy,
  locale: string,
) {
  const { pricing } = record;
  const latvian = locale.startsWith("lv");
  if (pricing.kind === "fixed") return t.nonconformityFixed;
  if (pricing.kind === "unit")
    return `${money(pricing.rate, locale, true)} / ${sbStommeNonconformityUnitLabel(record.unit, latvian)}`;
  return `${quantityText(pricing.hours, locale)} ${sbStommeNonconformityUnitLabel("st", latvian)} × ${money(pricing.rate, locale, true)}`;
}

type EditorProps = {
  siteId: string;
  organizationLanguage: string | null;
  record?: SbStommeForma2Nonconformity;
  onSaved: (record: SbStommeForma2Nonconformity) => void;
};

function NonconformityEditor({
  siteId,
  organizationLanguage,
  record,
  onSaved,
}: EditorProps) {
  const t = getForma2AnalyticsCopy(organizationLanguage);
  const locale = getForma2AnalyticsLocale(organizationLanguage);
  const refresh = useForma2Refresh(siteId);
  const id = useId();
  const request = useRef<{ id: string; revision?: number } | null>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState(() => draftFromRecord(record));
  const buttonLabel = record ? t.editNonconformity : t.addNonconformity;
  const cost = sbStommeNonconformityCost(draftFields(draft));

  const change = <Field extends keyof Draft>(
    field: Field,
    value: Draft[Field],
  ) => setDraft((current) => ({ ...current, [field]: value }));

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    request.current ??= record
      ? { id: record.id, revision: record.revision }
      : { id: crypto.randomUUID() };
    const parsed = sbStommeNonconformityInput.safeParse({
      ...draftFields(draft),
      siteId,
      ...request.current,
    });
    if (!parsed.success) {
      toast.error(t.nonconformityInvalid);
      return;
    }
    setSaving(true);
    try {
      const { record: saved } = await saveSbStommeForma2Nonconformity(
        parsed.data,
      );
      onSaved(saved);
      refresh();
      setOpen(false);
      toast.success(t.nonconformitySaved);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t.saveError);
    } finally {
      setSaving(false);
    }
  };

  const amountLabel =
    draft.kind === "fixed"
      ? t.nonconformityCostInput
      : draft.kind === "unit"
        ? t.nonconformityUnitRate
        : t.nonconformityHourlyRate;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (saving) return;
        if (next) {
          setDraft(draftFromRecord(record));
          request.current = record
            ? { id: record.id, revision: record.revision }
            : { id: crypto.randomUUID() };
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant={record ? "ghost" : "outline"}
          size={record ? "icon" : "sm"}
          className={record ? "size-7 shrink-0" : undefined}
          aria-label={buttonLabel}
          title={buttonLabel}
        >
          {record ? (
            <Pencil className="size-3.5" />
          ) : (
            <>
              <Plus className="size-4" /> {buttonLabel}
            </>
          )}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <form className="contents" onSubmit={save}>
          <DialogHeader>
            <DialogTitle>{buttonLabel}</DialogTitle>
            <DialogDescription>
              {t.nonconformityFormDescription}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor={`${id}-description`}>
                {t.nonconformityDescription}
              </Label>
              <Textarea
                id={`${id}-description`}
                required
                maxLength={500}
                disabled={saving}
                value={draft.description}
                onChange={(event) => change("description", event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-quantity`}>
                {t.nonconformityQuantity}
              </Label>
              <Input
                id={`${id}-quantity`}
                inputMode="decimal"
                disabled={saving}
                value={draft.quantity}
                onChange={(event) => change("quantity", event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-unit`}>{t.additionalWorkUnit}</Label>
              <select
                id={`${id}-unit`}
                className={selectClass}
                value={draft.unit}
                disabled={saving}
                onChange={(event) =>
                  change("unit", event.target.value as Draft["unit"])
                }
              >
                {SB_STOMME_NONCONFORMITY_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {sbStommeNonconformityUnitLabel(
                      unit,
                      locale.startsWith("lv"),
                    )}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor={`${id}-pricing`}>{t.nonconformityPricing}</Label>
              <select
                id={`${id}-pricing`}
                className={selectClass}
                disabled={saving}
                value={draft.kind}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    kind: event.target.value as PricingKind,
                    amount: "",
                    hours: "",
                  }))
                }
              >
                <option value="fixed">{t.nonconformityFixed}</option>
                <option value="unit">{t.nonconformityPerUnit}</option>
                <option value="hourly">{t.nonconformityHourly}</option>
              </select>
            </div>
            {draft.kind === "hourly" && (
              <div className="space-y-2">
                <Label htmlFor={`${id}-hours`}>{t.nonconformityHours}</Label>
                <Input
                  id={`${id}-hours`}
                  inputMode="decimal"
                  disabled={saving}
                  value={draft.hours}
                  onChange={(event) => change("hours", event.target.value)}
                />
              </div>
            )}
            <div
              className={
                draft.kind === "hourly"
                  ? "space-y-2"
                  : "space-y-2 sm:col-span-2"
              }
            >
              <Label htmlFor={`${id}-amount`}>{amountLabel}</Label>
              <Input
                id={`${id}-amount`}
                inputMode="decimal"
                disabled={saving}
                value={draft.amount}
                onChange={(event) => change("amount", event.target.value)}
              />
            </div>
            <output className="flex items-center justify-between gap-3 rounded-md border bg-muted/40 px-3 py-2 text-sm sm:col-span-2">
              <span>{t.nonconformityCost}</span>
              <span className="font-semibold tabular-nums">
                {money(cost, locale)}
              </span>
            </output>
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={saving}>
                {t.cancel}
              </Button>
            </DialogClose>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="size-4 animate-spin" />}
              {saving ? t.saving : t.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SbStommeForma2Nonconformities({
  siteId,
  organizationLanguage,
  records,
  canManage,
  onSaved,
}: Omit<EditorProps, "record"> & {
  records: SbStommeForma2Nonconformity[];
  canManage: boolean;
}) {
  const t = getForma2AnalyticsCopy(organizationLanguage);
  const locale = getForma2AnalyticsLocale(organizationLanguage);
  const editorProps = { siteId, organizationLanguage, onSaved };
  return (
    <section className="mt-3 border-y" aria-label={t.nonconformities}>
      <div className="flex flex-wrap items-center gap-3 border-b bg-muted/60 px-4 py-2">
        <h3 className="text-sm font-semibold">{t.nonconformities}</h3>
        {canManage && <NonconformityEditor {...editorProps} />}
      </div>
      {records.length ? (
        <>
          <Table
            aria-label={t.nonconformities}
            className="min-w-[700px] text-xs"
          >
            <TableHeader>
              <TableRow>
                <TableHead className="w-[40%] pl-4">
                  {t.nonconformityDescription}
                </TableHead>
                <TableHead className="text-right">
                  {t.nonconformityQuantity}
                </TableHead>
                <TableHead>{t.unit}</TableHead>
                <TableHead>{t.nonconformityPricing}</TableHead>
                <TableHead className="pr-4 text-right">
                  {t.nonconformityCost}
                </TableHead>
                {canManage && (
                  <TableHead
                    aria-label={t.editNonconformity}
                    className="w-10"
                  />
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {records.map((record) => (
                <TableRow key={record.id}>
                  <TableCell className="whitespace-normal break-words pl-4 font-medium">
                    {record.description}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {quantityText(record.quantity, locale)}
                  </TableCell>
                  <TableCell>
                    {sbStommeNonconformityUnitLabel(
                      record.unit,
                      locale.startsWith("lv"),
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground tabular-nums">
                    {pricingText(record, t, locale)}
                  </TableCell>
                  <TableCell className="pr-4 text-right font-medium tabular-nums">
                    {money(sbStommeNonconformityCost(record), locale)}
                  </TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      <NonconformityEditor {...editorProps} record={record} />
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div
            className={`flex items-center justify-between gap-3 border-t bg-muted/50 px-4 py-2 text-xs font-semibold ${canManage ? "sm:pr-14" : ""}`}
            aria-live="polite"
          >
            <span>{t.nonconformityTotal}</span>
            <span className="shrink-0 tabular-nums">
              {money(sbStommeNonconformityTotal(records), locale)}
            </span>
          </div>
        </>
      ) : (
        <p className="px-4 py-4 text-xs text-muted-foreground">
          {t.nonconformityEmpty}
        </p>
      )}
    </section>
  );
}
