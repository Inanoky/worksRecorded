"use client";

import React from "react";
import { useRefreshSettings } from "@/components/settings/SettingsRefreshContext";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal } from "lucide-react";
import {
  type WorkerLanguage,
  workerLanguage,
  workerLanguageLabels,
} from "@/flows/sbstomme-construction/whatsapp-language";
import { COUNTRY_CALLING_CODES } from "@/lib/constants/countryCallingCodes";
import { getToastMessages, getWorkersUiMessages, normalizeOrganizationLanguage } from "@/lib/dashboard-i18n";
import {
  createOrganizationWorker,
  deleteOrganizationWorker,
  sendManualReminder,
  updateWorkerOrganizationSettings,
} from "@/server/actions/settings-actions";

type WorkerRow = {
  id: string;
  name: string | null;
  surname: string | null;
  role: string | null;
  phone: string | null;
  whatsappLanguage?: string | null;
  siteId: string | null;
  reminderTime: string | Date | null;
  remindersEnabled: boolean | null;
  reminderText: string | null;
};

type ProjectOption = { id: string; name: string };

type Props = {
  orgId: string;
  workers: WorkerRow[];
  projects: ProjectOption[];
  organizationLanguage?: string | null;
  hideReminders?: boolean;
  showWhatsappLanguage?: boolean;
  hideProjectAssignment?: boolean;
};

type WorkerFormState = {
  id: string;
  name: string;
  surname: string;
  role: string;
  countryCode: string;
  phone: string;
  whatsappLanguage: WorkerLanguage;
  siteId: string;
  reminderTime: string;
  remindersEnabled: boolean;
  reminderText: string;
};

const DEFAULT_COUNTRY_CODE = "371";
const WORKER_ROLE_OPTIONS = ["worker", "quality_control"] as const;
const normalizePhonePart = (raw: string) => (raw || "").replace(/\D/g, "");
const NAME_REGEX = /^[\p{L}' -]+$/u;
const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MIN_NAME_LENGTH = 2;
const MAX_NAME_LENGTH = 50;
const MAX_REMINDER_TEXT_LENGTH = 300;

function WorkerLanguageField({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: WorkerLanguage;
  onChange: (language: WorkerLanguage) => void;
  disabled: boolean;
}) {
  const id = React.useId();
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(workerLanguage(event.target.value))}
      >
        {Object.entries(workerLanguageLabels).map(([code, name]) => (
          <option key={code} value={code}>{name}</option>
        ))}
      </select>
    </div>
  );
}

function splitPhone(phone: string | null | undefined) {
  const digits = normalizePhonePart(phone || "");
  if (!digits) return { countryCode: DEFAULT_COUNTRY_CODE, phone: "" };

  const codesByLength = [...COUNTRY_CALLING_CODES]
    .sort((a, b) => b.dialCode.length - a.dialCode.length)
    .map((item) => item.dialCode);

  const matchedCode = codesByLength.find((code) => digits.startsWith(code));
  if (!matchedCode) return { countryCode: DEFAULT_COUNTRY_CODE, phone: digits };

  return { countryCode: matchedCode, phone: digits.slice(matchedCode.length) };
}

function toHHmm(dt: string | Date | null | undefined) {
  if (!dt) return "";
  const d = new Date(dt);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

function getWorkerValidationMessages(language: string) {
  const isLatvian = language === "lv";

  return {
    tooShort: (field: string) =>
      isLatvian
        ? `${field} jābūt vismaz ${MIN_NAME_LENGTH} rakstzīmes garam.`
        : `${field} must be at least ${MIN_NAME_LENGTH} characters.`,
    tooLong: (field: string) =>
      isLatvian
        ? `${field} nedrīkst pārsniegt ${MAX_NAME_LENGTH} rakstzīmes.`
        : `${field} must be at most ${MAX_NAME_LENGTH} characters.`,
    invalidName: (field: string) =>
      isLatvian
        ? `${field} drīkst saturēt tikai burtus, atstarpes, apostrofu un defisi.`
        : `${field} can contain only letters, spaces, apostrophes, and hyphens.`,
    invalidReminderTime: isLatvian
      ? "Atgādinājuma laikam jābūt formātā HH:MM."
      : "Reminder time must use HH:MM format.",
    reminderTextTooLong: isLatvian
      ? `Atgādinājuma teksts nedrīkst pārsniegt ${MAX_REMINDER_TEXT_LENGTH} rakstzīmes.`
      : `Reminder text must be at most ${MAX_REMINDER_TEXT_LENGTH} characters.`,
    invalidProject: isLatvian
      ? "Izvēlētais projekts nav pieejams šajā organizācijā."
      : "Selected project is not available in this organization.",
  };
}

export function WorkersSettingsTable({
  orgId,
  workers,
  projects,
  organizationLanguage,
  hideReminders = false,
  showWhatsappLanguage = false,
  hideProjectAssignment = false,
}: Props) {
  const refreshSettings = useRefreshSettings();
  const language = normalizeOrganizationLanguage(organizationLanguage);
  const t = getWorkersUiMessages(language);
  const toastMessages = getToastMessages(language);
  const [addOpen, setAddOpen] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();

  const [newWorker, setNewWorker] = React.useState<WorkerFormState>({
    id: "",
    name: "",
    surname: "",
    role: "worker",
    countryCode: DEFAULT_COUNTRY_CODE,
    phone: "",
    whatsappLanguage: "lv",
    siteId: "none",
    reminderTime: "",
    remindersEnabled: false,
    reminderText: "",
  });

  const [editWorker, setEditWorker] = React.useState<WorkerFormState>(newWorker);
  const workerRoleLabel = React.useCallback(
    (role: string | null | undefined) =>
      role === "quality_control" ? t.qualityControlRole : t.workerRole,
    [t.qualityControlRole, t.workerRole],
  );

  function validateWorkerInput(worker: WorkerFormState, mode: "create" | "edit") {
    const messages = getWorkerValidationMessages(language);

    if (mode === "edit" && !worker.id) {
      return toastMessages.correctForm;
    }

    const firstName = worker.name.trim();
    if (!firstName) return toastMessages.fieldRequired(t.firstName);
    if (firstName.length < MIN_NAME_LENGTH) return messages.tooShort(t.firstName);
    if (firstName.length > MAX_NAME_LENGTH) return messages.tooLong(t.firstName);
    if (!NAME_REGEX.test(firstName)) return messages.invalidName(t.firstName);

    const lastName = worker.surname.trim();
    if (!lastName) return toastMessages.fieldRequired(t.lastName);
    if (lastName.length < MIN_NAME_LENGTH) return messages.tooShort(t.lastName);
    if (lastName.length > MAX_NAME_LENGTH) return messages.tooLong(t.lastName);
    if (!NAME_REGEX.test(lastName)) return messages.invalidName(t.lastName);

    if (!worker.countryCode) return toastMessages.fieldRequired(t.countryCode);

    const normalizedPhone = normalizePhonePart(worker.phone);
    if (normalizedPhone && normalizedPhone.length < 7) {
      return toastMessages.phoneTooShort;
    }
    if (normalizedPhone && normalizedPhone.length > 15) {
      return toastMessages.phoneTooLong;
    }

    if (!hideReminders && worker.reminderTime && !HHMM_REGEX.test(worker.reminderTime)) {
      return messages.invalidReminderTime;
    }

    if (!hideReminders && worker.reminderText.length > MAX_REMINDER_TEXT_LENGTH) {
      return messages.reminderTextTooLong;
    }

    if (
      !hideProjectAssignment &&
      worker.siteId !== "none" &&
      worker.siteId &&
      !projects.some((project) => project.id === worker.siteId)
    ) {
      return messages.invalidProject;
    }

    return null;
  }

  function openEdit(worker: WorkerRow) {
    const parsedPhone = splitPhone(worker.phone);
    setEditWorker({
      id: worker.id,
      name: worker.name ?? "",
      surname: worker.surname ?? "",
      role: worker.role ?? "worker",
      countryCode: parsedPhone.countryCode,
      phone: parsedPhone.phone,
      whatsappLanguage: workerLanguage(worker.whatsappLanguage),
      siteId: worker.siteId ?? "none",
      reminderTime: toHHmm(worker.reminderTime),
      remindersEnabled: !!worker.remindersEnabled,
      reminderText: worker.reminderText ?? "",
    });
    setEditOpen(true);
  }

  function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validationError = validateWorkerInput(newWorker, "create");
    if (validationError) {
      toast.error(validationError);
      return;
    }

    startTransition(async () => {
      const res = await createOrganizationWorker({
        organizationId: orgId,
        name: newWorker.name.trim(),
        surname: newWorker.surname.trim(),
        role: newWorker.role === "worker" ? null : newWorker.role,
        phone: newWorker.phone ? `${newWorker.countryCode}${normalizePhonePart(newWorker.phone)}` : null,
        ...(showWhatsappLanguage ? { whatsappLanguage: newWorker.whatsappLanguage } : {}),
        ...(!hideProjectAssignment ? { siteId: newWorker.siteId === "none" ? null : newWorker.siteId } : {}),
      });

    if (res.ok) {
        toast.success(toastMessages.workerCreated);
        setAddOpen(false);
        setNewWorker((prev) => ({
          ...prev,
          name: "",
          surname: "",
          role: "worker",
          phone: "",
          siteId: "none",
          whatsappLanguage: "lv",
        }));
        refreshSettings();
      } else {
        toast.error(toastMessages.failedCreateWorker);
      }
    });
  }

  function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validationError = validateWorkerInput(editWorker, "edit");
    if (validationError) {
      toast.error(validationError);
      return;
    }

    startTransition(async () => {
      const res = await updateWorkerOrganizationSettings(editWorker.id, {
        name: editWorker.name.trim(),
        surname: editWorker.surname.trim(),
        role: editWorker.role === "worker" ? null : editWorker.role,
        phone: editWorker.phone ? `${editWorker.countryCode}${normalizePhonePart(editWorker.phone)}` : null,
        ...(showWhatsappLanguage ? { whatsappLanguage: editWorker.whatsappLanguage } : {}),
        ...(!hideProjectAssignment ? { siteId: editWorker.siteId === "none" ? null : editWorker.siteId } : {}),
        ...(!hideReminders
          ? {
              reminderTime: editWorker.reminderTime ? new Date(`1970-01-01T${editWorker.reminderTime}:00.000Z`) : null,
              remindersEnabled: editWorker.remindersEnabled,
              reminderText: editWorker.reminderText.trim() || null,
            }
          : {}),
        timezone: "Europe/Riga",
      });

      if (res.ok) {
        toast.success(toastMessages.workerUpdated);
        setEditOpen(false);
        refreshSettings();
      } else {
        toast.error(toastMessages.failedUpdateWorker);
      }
    });
  }

  async function handleDelete(workerId: string) {
    const confirmed = window.confirm(t.deleteWorkerConfirm);
    if (!confirmed) return;

    const res = await deleteOrganizationWorker(workerId);
    if (res.ok) {
      toast.success(toastMessages.workerDeleted);
      refreshSettings();
    } else {
      toast.error(toastMessages.failedDeleteWorker);
    }
  }

  async function handleSendNow(worker: WorkerRow) {
    try {
      await sendManualReminder({
        targetType: "worker",
        targetId: worker.id,
        reminderText: worker.reminderText?.trim() || null,
      });
      toast.success(toastMessages.reminderSent);
    } catch (error: any) {
      toast.error(error?.message ?? toastMessages.failedSendReminder);
    }
  }

  return (
    <Card className="mt-6">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle>{t.workersSettings}</CardTitle>

        <Dialog open={addOpen} onOpenChange={setAddOpen}>
          <DialogTrigger asChild>
            <Button size="sm">{t.addWorker}</Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
            <DialogHeader>
              <DialogTitle>{t.addWorker}</DialogTitle>
              <DialogDescription>
                {hideProjectAssignment ? t.workerOrganizationAccess : t.createWorkerAndSetProjectAssignment}
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleAddSubmit} className="space-y-3">
              <div className="space-y-1">
                <Label>{t.firstName}</Label>
                <Input value={newWorker.name} onChange={(e) => setNewWorker((p) => ({ ...p, name: e.target.value }))} required />
              </div>
              <div className="space-y-1">
                <Label>{t.lastName}</Label>
                <Input value={newWorker.surname} onChange={(e) => setNewWorker((p) => ({ ...p, surname: e.target.value }))} required />
              </div>
              <div className="space-y-1">
                <Label>{t.role}</Label>
                <Select value={newWorker.role} onValueChange={(v) => setNewWorker((p) => ({ ...p, role: v }))}>
                  <SelectTrigger><SelectValue placeholder={t.role} /></SelectTrigger>
                  <SelectContent>
                    {WORKER_ROLE_OPTIONS.map((option) => (
                      <SelectItem key={option} value={option}>{workerRoleLabel(option)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>{t.phone}</Label>
                <div className="flex gap-2">
                  <Select value={newWorker.countryCode} onValueChange={(v) => setNewWorker((p) => ({ ...p, countryCode: v }))}>
                    <SelectTrigger className="w-[220px]"><SelectValue placeholder={t.countryCode} /></SelectTrigger>
                    <SelectContent>
                      {COUNTRY_CALLING_CODES.map((country) => (
                        <SelectItem key={`${country.iso2}-${country.dialCode}`} value={country.dialCode}>
                          {country.name} (+{country.dialCode})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input value={newWorker.phone} onChange={(e) => setNewWorker((p) => ({ ...p, phone: normalizePhonePart(e.target.value) }))} />
                </div>
              </div>
              {showWhatsappLanguage && (
                <WorkerLanguageField
                  label={t.whatsappLanguage}
                  value={newWorker.whatsappLanguage}
                  onChange={(whatsappLanguage) => setNewWorker((p) => ({ ...p, whatsappLanguage }))}
                  disabled={pending}
                />
              )}
              {!hideProjectAssignment && (
                <div className="space-y-1">
                  <Label>{t.project}</Label>
                  <Select value={newWorker.siteId} onValueChange={(v) => setNewWorker((p) => ({ ...p, siteId: v }))}>
                    <SelectTrigger><SelectValue placeholder={t.project} /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t.noProject}</SelectItem>
                      {projects.map((project) => (
                        <SelectItem key={project.id} value={project.id}>{project.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setAddOpen(false)} disabled={pending}>{t.cancel}</Button>
                <Button type="submit" disabled={pending}>{pending ? "..." : t.addWorker}</Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </CardHeader>

      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.worker}</TableHead>
              <TableHead>{t.role}</TableHead>
              <TableHead>{t.phone}</TableHead>
              {showWhatsappLanguage && <TableHead>{t.whatsappLanguage}</TableHead>}
              {!hideProjectAssignment && <TableHead>{t.project}</TableHead>}
              {!hideReminders ? (
                <>
                  <TableHead>{t.reminderTime}</TableHead>
                  <TableHead>{t.reminderEnabled}</TableHead>
                  <TableHead>{t.reminderText}</TableHead>
                </>
              ) : null}
              <TableHead>{t.actions}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {workers.map((worker) => (
              <TableRow key={worker.id}>
                <TableCell>{`${worker.name ?? ""} ${worker.surname ?? ""}`.trim() || t.unnamed}</TableCell>
                <TableCell>{workerRoleLabel(worker.role)}</TableCell>
                <TableCell>{worker.phone ?? ""}</TableCell>
                {showWhatsappLanguage && (
                  <TableCell>{workerLanguageLabels[workerLanguage(worker.whatsappLanguage)]}</TableCell>
                )}
                {!hideProjectAssignment && <TableCell>{projects.find((p) => p.id === worker.siteId)?.name ?? t.noProject}</TableCell>}
                {!hideReminders ? (
                  <>
                    <TableCell>{toHHmm(worker.reminderTime) || "-"}</TableCell>
                    <TableCell>{worker.remindersEnabled ? t.enabled : t.disabled}</TableCell>
                    <TableCell>{worker.reminderText ?? ""}</TableCell>
                  </>
                ) : null}
                <TableCell>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon" variant="ghost"><MoreHorizontal /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuLabel>{t.actions}</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => openEdit(worker)}>{t.edit}</DropdownMenuItem>
                      {!hideReminders ? (
                        <DropdownMenuItem onClick={() => handleSendNow(worker)}>{t.sendNow}</DropdownMenuItem>
                      ) : null}
                      <DropdownMenuItem className="text-red-600" onClick={() => handleDelete(worker.id)}>{t.delete}</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t.editWorker}</DialogTitle>
            <DialogDescription>{t.allWorkerEditsDoneInThisModal}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEditSubmit} className="space-y-3">
            <div className="space-y-1">
              <Label>{t.firstName}</Label>
              <Input value={editWorker.name} onChange={(e) => setEditWorker((p) => ({ ...p, name: e.target.value }))} required />
            </div>
            <div className="space-y-1">
              <Label>{t.lastName}</Label>
              <Input value={editWorker.surname} onChange={(e) => setEditWorker((p) => ({ ...p, surname: e.target.value }))} required />
            </div>
            <div className="space-y-1">
              <Label>{t.role}</Label>
              <Select value={editWorker.role} onValueChange={(v) => setEditWorker((p) => ({ ...p, role: v }))}>
                <SelectTrigger><SelectValue placeholder={t.role} /></SelectTrigger>
                <SelectContent>
                  {WORKER_ROLE_OPTIONS.map((option) => (
                    <SelectItem key={option} value={option}>{workerRoleLabel(option)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>{t.phone}</Label>
              <div className="flex gap-2">
                <Select value={editWorker.countryCode} onValueChange={(v) => setEditWorker((p) => ({ ...p, countryCode: v }))}>
                  <SelectTrigger className="w-[220px]"><SelectValue placeholder={t.countryCode} /></SelectTrigger>
                  <SelectContent>
                    {COUNTRY_CALLING_CODES.map((country) => (
                      <SelectItem key={`${country.iso2}-${country.dialCode}`} value={country.dialCode}>
                        {country.name} (+{country.dialCode})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input value={editWorker.phone} onChange={(e) => setEditWorker((p) => ({ ...p, phone: normalizePhonePart(e.target.value) }))} />
              </div>
            </div>
            {showWhatsappLanguage && (
              <WorkerLanguageField
                label={t.whatsappLanguage}
                value={editWorker.whatsappLanguage}
                onChange={(whatsappLanguage) => setEditWorker((p) => ({ ...p, whatsappLanguage }))}
                disabled={pending}
              />
            )}
            {!hideProjectAssignment && (
              <div className="space-y-1">
                <Label>{t.project}</Label>
                <Select value={editWorker.siteId} onValueChange={(v) => setEditWorker((p) => ({ ...p, siteId: v }))}>
                  <SelectTrigger><SelectValue placeholder={t.project} /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t.noProject}</SelectItem>
                    {projects.map((project) => (
                      <SelectItem key={project.id} value={project.id}>{project.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {!hideReminders ? (
              <>
                <div className="space-y-1">
                  <Label>{t.reminderTime}</Label>
                  <Input type="time" step={60} lang="en-GB" value={editWorker.reminderTime} onChange={(e) => setEditWorker((p) => ({ ...p, reminderTime: e.target.value }))} />
                </div>
                <label className="inline-flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={editWorker.remindersEnabled} onChange={(e) => setEditWorker((p) => ({ ...p, remindersEnabled: e.target.checked }))} />
                  {t.reminderEnabled}
                </label>
                <div className="space-y-1">
                  <Label>{t.reminderText}</Label>
                  <Input value={editWorker.reminderText} onChange={(e) => setEditWorker((p) => ({ ...p, reminderText: e.target.value }))} />
                </div>
              </>
            ) : null}
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="ghost" onClick={() => setEditOpen(false)} disabled={pending}>{t.cancel}</Button>
              <Button type="submit" disabled={pending}>{pending ? "..." : t.saveChanges}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
