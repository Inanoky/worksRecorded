"use client";

import {
  Check,
  Loader2,
  Pencil,
  Plus,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  getDefaultConstructionSiteDiaryOptions,
  saveDefaultConstructionSiteDiaryOptions,
  saveSbStommeInspectionProblems,
} from "@/flows/default-construction/backend/site-diary-options-actions";
import { normalizeForma2WorkOptionKey } from "@/flows/default-construction/lib/forma2-work-options-manifest";
import { matchesPersistedWorkSearch } from "@/flows/default-construction/lib/site-diary-options-search";
import { groupDefaultConstructionSiteDiaryWorks } from "@/flows/default-construction/lib/site-diary-work-order";
import {
  inspectionProblemSettingsSchema,
  MAX_INSPECTION_PROBLEM_TITLE_LENGTH,
  MAX_PROJECT_INSPECTION_PROBLEMS,
} from "@/flows/sbstomme-construction/inspection-fields";
import {
  sbStommeWorkPlanLabels,
  sbStommeWorkPlanSchema,
} from "@/flows/sbstomme-construction/work-plan";
import {
  getSiteDiaryDialogMessages,
  normalizeOrganizationLanguage,
} from "@/lib/dashboard-i18n";
import { cn } from "@/lib/utils/utils";

const MAX_OPTION_LENGTH = 200;
type ManagedField = "Location" | "Works" | "InspectionProblems";
type InspectionProblemRow = { id: string; title: string };
type InspectionProblemDraft = {
  savedTitles: string[];
  rows: InspectionProblemRow[];
};
type WorkDraft = {
  id: string;
  savedWork: string;
  work: string;
  unit: string;
  laborNormHoursPerUnit: string;
  hourlyCost: string;
  plannedLaborNorm: string;
  plannedHourlyCost: string;
  costCalculationMode: "hourly" | "output";
  source?:
    | {
        type: "forma2";
        documentId: string;
        positionId: string;
        ownedByForma2: boolean;
      }
    | {
        type: "systemDefault";
        locked: true;
      };
};

const PRODUCTIVITY_MESSAGES = {
  en: {
    workName: "Work",
    unit: "Unit",
    timeNorm: "Time norm",
    normHint: "hours / unit",
    hourlyCost: "Hourly cost",
    hourlyCostHint: "EUR / hour",
    costMode: "Payment method",
    hourlyMode: "Hourly",
    outputMode: "Output",
    forma2Managed:
      "This work name is managed by the active Forma 2. Replace or remove the Forma 2 document to change it.",
    systemDefaultManaged:
      "This default work name is required for AI matching and cannot be changed.",
    systemDefaultBadge: "Default",
    costModeHint:
      "Output: planned and factual costs both follow completed quantity × output rate. Hourly rate: factual cost follows recorded hours × hourly rate.",
    selectUnit: "No unit",
    addWork: "Add work",
    customWorksGroup: "Custom and Forma 2 works",
    defaultWorksGroup: "Default works",
    invalidNorm: "Time norm must be a number greater than zero.",
    invalidHourlyCost:
      "Hourly cost must be a number equal to or greater than zero.",
    unitRequired: "Select a unit when a time norm is set.",
  },
  lv: {
    workName: "Darbs",
    unit: "Mērv.",
    timeNorm: "Laika norma",
    normHint: "stundas / mērv.",
    hourlyCost: "Stundas likme",
    hourlyCostHint: "EUR / stundā",
    costMode: "Apmaksas veids",
    hourlyMode: "Stundas likme",
    outputMode: "Izpilde",
    forma2Managed:
      "Šī darba nosaukumu pārvalda aktīvā Forma 2. Lai to mainītu, aizstājiet vai noņemiet Formas 2 dokumentu.",
    systemDefaultManaged:
      "Šis noklusējuma darbs ir nepieciešams AI atpazīšanai, tāpēc nosaukumu nevar mainīt.",
    systemDefaultBadge: "Noklusējums",
    costModeHint:
      "Izpilde: plāna un faktiskās izmaksas = izpildītais daudzums × izpildes likme. Stundas likme: faktiskās izmaksas = reģistrētās stundas × stundas likme.",
    selectUnit: "Nav norādīta",
    addWork: "Pievienot darbu",
    customWorksGroup: "Pielāgotie un Forma 2 darbi",
    defaultWorksGroup: "Noklusējuma darbi",
    invalidNorm: "Laika normai jābūt skaitlim, kas lielāks par nulli.",
    invalidHourlyCost:
      "Stundas likmei jābūt skaitlim, kas nav mazāks par nulli.",
    unitRequired: "Ja norādīta laika norma, izvēlieties mērvienību.",
  },
} as const;

const INSPECTION_PROBLEM_MESSAGES = {
  en: {
    title: "Common problems",
    shortTitle: "Problems",
    hint: "The Darbinieks WhatsApp flow shows this project's saved inspection problems in this order.",
    limits: `Keep 1 to ${MAX_PROJECT_INSPECTION_PROBLEMS} distinct names, each up to ${MAX_INSPECTION_PROBLEM_TITLE_LENGTH} characters.`,
    invalid: "Check name lengths and duplicates. “No defects” is an inspection result.",
    name: "Problem",
    add: "Add problem",
    remove: "Delete problem",
    empty: "Add at least one problem to save the list.",
    save: "Save problems",
    close: "Close",
    saved: "Inspection problems saved.",
    conflict: "Project options changed. Reopen this dialog to load the latest list.",
    failed: "Could not save inspection problems.",
  },
  lv: {
    title: "Biežākās problēmas",
    shortTitle: "Problēmas",
    hint: "WhatsApp formā «Darbinieks» šī projekta problēmas parādās te saglabātajā secībā.",
    limits: `No 1 līdz ${MAX_PROJECT_INSPECTION_PROBLEMS} dažādiem nosaukumiem, katrs līdz ${MAX_INSPECTION_PROBLEM_TITLE_LENGTH} rakstzīmēm.`,
    invalid: "Pārbaudiet nosaukumu garumu un dublikātus. “Bez defektiem” ir pārbaudes rezultāts.",
    name: "Problēma",
    add: "Pievienot problēmu",
    remove: "Dzēst problēmu",
    empty: "Pievienojiet vismaz vienu problēmu, lai saglabātu sarakstu.",
    save: "Saglabāt problēmas",
    close: "Aizvērt",
    saved: "Biežākās problēmas saglabātas.",
    conflict: "Projekta iestatījumi mainīti. Atveriet šo logu no jauna, lai ielādētu aktuālo sarakstu.",
    failed: "Neizdevās saglabāt biežākās problēmas.",
  },
} as const;

function parseOptionalDecimal(value: string) {
  const trimmed = value.trim();
  return trimmed ? Number(trimmed.replace(",", ".")) : null;
}

export function SiteDiaryOptionsManager({
  siteId,
  organizationLanguage,
  sbStommePlanning = false,
  onSaved,
}: {
  siteId: string;
  organizationLanguage?: string | null;
  sbStommePlanning?: boolean;
  onSaved?: () => void;
}) {
  const language = normalizeOrganizationLanguage(organizationLanguage);
  const t = getSiteDiaryDialogMessages(language);
  const p = PRODUCTIVITY_MESSAGES[language === "lv" ? "lv" : "en"];
  const inspectionCopy = INSPECTION_PROBLEM_MESSAGES[language];
  const planLabels = sbStommeWorkPlanLabels[language];
  const workColumns = sbStommePlanning
    ? "min-w-[1080px] grid-cols-[minmax(190px,1fr)_88px_116px_116px_110px_148px_188px_40px]"
    : "grid-cols-[minmax(220px,1fr)_120px_135px_135px_220px_40px]";
  const [open, setOpen] = React.useState(false);
  const [selectedField, setActiveField] =
    React.useState<ManagedField>("Location");
  const activeField =
    !sbStommePlanning && selectedField === "InspectionProblems"
      ? "Location"
      : selectedField;
  const editingProblems = activeField === "InspectionProblems";
  const inspectionHintId = React.useId();
  const [inspectionDraft, setInspectionDraft] =
    React.useState<InspectionProblemDraft | null>(null);
  const inspectionFocus = React.useRef<string | null>(null);
  const [locations, setLocations] = React.useState<string[]>([]);
  const [works, setWorks] = React.useState<WorkDraft[]>([]);
  const [unitOptions, setUnitOptions] = React.useState<string[]>([]);
  const [search, setSearch] = React.useState("");
  const [newLocation, setNewLocation] = React.useState("");
  const [editingIndex, setEditingIndex] = React.useState<number | null>(null);
  const [editingValue, setEditingValue] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const nextDraftId = React.useRef(0);

  const createDraftId = React.useCallback(() => {
    const id = `site-diary-option-draft-${nextDraftId.current}`;
    nextDraftId.current += 1;
    return id;
  }, []);

  const resetEditor = React.useCallback(() => {
    setSearch("");
    setNewLocation("");
    setEditingIndex(null);
    setEditingValue("");
  }, []);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setInspectionDraft(null);
    resetEditor();

    getDefaultConstructionSiteDiaryOptions(
      siteId,
      sbStommePlanning ? { sbStommePlanning } : undefined,
    )
      .then((result) => {
        if (cancelled) return;
        setLocations(result.locations);
        const titles = result.sbStommeInspectionProblems;
        if (titles) {
          setInspectionDraft({
            savedTitles: titles,
            rows: titles.map((title) => ({ id: createDraftId(), title })),
          });
        }
        setUnitOptions(result.units);
        setWorks(
          result.productivity.works.map((row) => {
            const plan =
              result.sbStommeWorkPlans?.[
                normalizeForma2WorkOptionKey(row.work)
              ];
            return {
              id: createDraftId(),
              savedWork: row.work,
              work: row.work,
              unit: row.unit,
              laborNormHoursPerUnit: String(row.laborNormHoursPerUnit ?? ""),
              hourlyCost: String(row.hourlyCost ?? ""),
              plannedLaborNorm: String(plan?.laborNormHoursPerUnit ?? ""),
              plannedHourlyCost: String(plan?.hourlyCost ?? ""),
              costCalculationMode: row.costCalculationMode ?? "output",
              source: row.source,
            };
          }),
        );
      })
      .catch((error: any) => {
        if (!cancelled)
          toast.error(error?.message ?? t.failedUpdateDropdownOptions);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    createDraftId,
    open,
    resetEditor,
    sbStommePlanning,
    siteId,
    t.failedUpdateDropdownOptions,
  ]);

  const normalizedSearch = search.trim().toLocaleLowerCase("lv");
  const visibleLocations = locations
    .map((option, index) => ({ option, index }))
    .filter(({ option }) =>
      option.toLocaleLowerCase("lv").includes(normalizedSearch),
    );
  const visibleWorks = works
    .map((work, index) => ({ work, index }))
    .filter(({ work }) => matchesPersistedWorkSearch(work, normalizedSearch));
  const visibleWorkGroups = groupDefaultConstructionSiteDiaryWorks(
    visibleWorks,
    ({ work }) => work.work,
  );
  const hasVisibleWorks = Boolean(
    visibleWorkGroups.customWorks.length ||
      visibleWorkGroups.defaultWorks.length,
  );
  const renderedWorkGroups = [
    {
      label: p.customWorksGroup,
      rows: visibleWorkGroups.customWorks,
    },
    {
      label: p.defaultWorksGroup,
      rows: visibleWorkGroups.defaultWorks,
    },
  ].filter((group) => group.rows.length);

  const validateLocation = (rawValue: string, ignoredIndex?: number) => {
    const value = rawValue.trim();
    if (!value) {
      toast.error(t.optionCannotBeEmpty);
      return null;
    }
    if (value.length > MAX_OPTION_LENGTH) {
      toast.error(t.optionMaxLength(MAX_OPTION_LENGTH));
      return null;
    }
    if (
      locations.some(
        (option, index) =>
          index !== ignoredIndex &&
          option.toLocaleLowerCase("lv") === value.toLocaleLowerCase("lv"),
      )
    ) {
      toast.error(t.optionAlreadyExists);
      return null;
    }
    return value;
  };

  const appendLocation = () => {
    const value = validateLocation(newLocation);
    if (!value) return;
    setLocations((current) => [...current, value]);
    setNewLocation("");
  };

  const saveEditedLocation = () => {
    if (editingIndex == null) return;
    const value = validateLocation(editingValue, editingIndex);
    if (!value) return;
    setLocations((current) =>
      current.map((option, index) => (index === editingIndex ? value : option)),
    );
    setEditingIndex(null);
    setEditingValue("");
  };

  const updateWork = (index: number, patch: Partial<WorkDraft>) => {
    setWorks((current) =>
      current.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row,
      ),
    );
  };

  const inspectionRows = inspectionDraft?.rows ?? [];
  const inspectionTitles = inspectionRows.map(({ title }) => title.trim());
  const canSaveInspection =
    inspectionDraft !== null &&
    inspectionTitles.length > 0 &&
    inspectionTitles.every(Boolean) &&
    (inspectionTitles.length !== inspectionDraft.savedTitles.length ||
      inspectionTitles.some(
        (title, index) => title !== inspectionDraft.savedTitles[index],
      ));

  const updateInspectionRows = (
    update: (rows: InspectionProblemRow[]) => InspectionProblemRow[],
  ) => {
    setInspectionDraft((draft) =>
      draft ? { ...draft, rows: update(draft.rows) } : draft,
    );
  };

  const addInspectionProblem = () => {
    const id = createDraftId();
    inspectionFocus.current = id;
    updateInspectionRows((rows) => [...rows, { id, title: "" }]);
  };

  const saveInspectionProblems = async () => {
    if (!inspectionDraft || !canSaveInspection) return;
    const parsed = inspectionProblemSettingsSchema.safeParse(inspectionTitles);
    if (!parsed.success) {
      toast.error(`${inspectionCopy.invalid} ${inspectionCopy.limits}`);
      return;
    }

    setSaving(true);
    try {
      const result = await saveSbStommeInspectionProblems(
        siteId,
        parsed.data,
        inspectionDraft.savedTitles,
      );
      if (!result.ok) {
        toast.error(
          result.notice === "conflict"
            ? inspectionCopy.conflict
            : inspectionCopy.invalid,
        );
        return;
      }
      setInspectionDraft((draft) =>
        draft === inspectionDraft
          ? {
              savedTitles: result.titles,
              rows: draft.rows.map((row, index) => ({
                ...row,
                title: result.titles[index],
              })),
            }
          : draft,
      );
      toast.success(inspectionCopy.saved);
    } catch {
      toast.error(inspectionCopy.failed);
    } finally {
      setSaving(false);
    }
  };

  const saveOptions = async () => {
    if (!locations.length || !works.length) {
      toast.error(t.atLeastOneOptionRequired);
      return;
    }

    const seenWorks = new Set<string>();
    const normalizedWorks: Parameters<
      typeof saveDefaultConstructionSiteDiaryOptions
    >[0]["works"] = [];
    for (const row of works) {
      const work = row.work.trim();
      const unit = row.unit.trim();
      if (!work) {
        toast.error(t.optionCannotBeEmpty);
        return;
      }
      if (work.length > MAX_OPTION_LENGTH) {
        toast.error(t.optionMaxLength(MAX_OPTION_LENGTH));
        return;
      }
      const key = work.toLocaleLowerCase("lv");
      if (seenWorks.has(key)) {
        toast.error(t.optionAlreadyExists);
        return;
      }
      seenWorks.add(key);

      const parsedNorm = parseOptionalDecimal(row.laborNormHoursPerUnit);
      if (
        parsedNorm !== null &&
        (!Number.isFinite(parsedNorm) || parsedNorm <= 0)
      ) {
        toast.error(p.invalidNorm);
        return;
      }
      if (parsedNorm != null && !unit) {
        toast.error(p.unitRequired);
        return;
      }
      const parsedHourlyCost = parseOptionalDecimal(row.hourlyCost);
      if (
        parsedHourlyCost !== null &&
        (!Number.isFinite(parsedHourlyCost) || parsedHourlyCost < 0)
      ) {
        toast.error(p.invalidHourlyCost);
        return;
      }
      const plan = sbStommePlanning
        ? sbStommeWorkPlanSchema.safeParse({
            laborNormHoursPerUnit: parseOptionalDecimal(row.plannedLaborNorm),
            hourlyCost: parseOptionalDecimal(row.plannedHourlyCost),
          })
        : undefined;
      if (plan && !plan.success) {
        toast.error(
          plan.error.issues[0]?.path[0] === "laborNormHoursPerUnit"
            ? p.invalidNorm
            : p.invalidHourlyCost,
        );
        return;
      }
      if (plan?.data.laborNormHoursPerUnit != null && !unit) {
        toast.error(p.unitRequired);
        return;
      }
      normalizedWorks.push({
        work,
        unit,
        laborNormHoursPerUnit: parsedNorm,
        hourlyCost: parsedHourlyCost,
        costCalculationMode: row.costCalculationMode,
        ...(plan ? { sbStommePlan: plan.data } : {}),
      });
    }

    setSaving(true);
    try {
      await saveDefaultConstructionSiteDiaryOptions({
        siteId,
        locations: locations.map((value) => value.trim()),
        works: normalizedWorks,
        ...(sbStommePlanning ? { sbStommePlanning } : {}),
      });
      toast.success(t.dropdownOptionsUpdated);
      setOpen(false);
      onSaved?.();
    } catch (error: any) {
      toast.error(error?.message ?? t.failedUpdateDropdownOptions);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <Settings2 className="mr-2 h-4 w-4" />
        {sbStommePlanning
          ? `${t.locationsWorks}/${inspectionCopy.shortTitle}`
          : t.locationsWorks}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className={cn(
            "flex h-[75vh] max-h-[75vh] w-[96vw] flex-col overflow-hidden",
            sbStommePlanning
              ? "max-w-[1340px] sm:max-w-[1340px]"
              : "max-w-[1120px] sm:max-w-[1120px]",
          )}
        >
          <DialogHeader>
            <DialogTitle>{t.manageOptionsTitle}</DialogTitle>
          </DialogHeader>

          <Tabs
            value={activeField}
            onValueChange={(value) => {
              setActiveField(value as ManagedField);
              resetEditor();
            }}
          >
            <TabsList
              className={cn(
                "grid w-full",
                sbStommePlanning ? "h-auto min-h-9 grid-cols-3" : "grid-cols-2",
              )}
            >
              <TabsTrigger value="Location">{t.locationsTab}</TabsTrigger>
              <TabsTrigger value="Works">{t.worksTab}</TabsTrigger>
              {sbStommePlanning ? (
                <TabsTrigger
                  value="InspectionProblems"
                  className="whitespace-normal leading-tight"
                >
                  {inspectionCopy.title}
                </TabsTrigger>
              ) : null}
            </TabsList>
          </Tabs>

          {!editingProblems ? (
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t.searchOption}
              disabled={loading}
            />
          ) : null}

          {activeField === "Location" ? (
            <div className="flex gap-2">
              <Input
                value={newLocation}
                onChange={(event) => setNewLocation(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    appendLocation();
                  }
                }}
                maxLength={MAX_OPTION_LENGTH}
                placeholder={t.addNewOption}
                disabled={loading}
              />
              <Button
                type="button"
                variant="outline"
                onClick={appendLocation}
                disabled={loading}
              >
                {t.add}
              </Button>
            </div>
          ) : activeField === "Works" ? (
            <Button
              type="button"
              variant="outline"
              className="self-start"
              disabled={loading}
              onClick={() => {
                setSearch("");
                setWorks((current) => [
                  ...current,
                  {
                    id: createDraftId(),
                    savedWork: "",
                    work: "",
                    unit: "",
                    laborNormHoursPerUnit: "",
                    hourlyCost: "",
                    plannedLaborNorm: "",
                    plannedHourlyCost: "",
                    costCalculationMode: "output",
                    source: undefined,
                  },
                ]);
              }}
            >
              <Plus className="mr-2 h-4 w-4" />
              {p.addWork}
            </Button>
          ) : (
            <div className="flex flex-wrap items-start gap-3">
              <Button
                type="button"
                variant="outline"
                aria-describedby={inspectionHintId}
                disabled={
                  loading ||
                  saving ||
                  inspectionDraft === null ||
                  inspectionRows.length >= MAX_PROJECT_INSPECTION_PROBLEMS
                }
                onClick={addInspectionProblem}
              >
                <Plus className="mr-2 h-4 w-4" />
                {inspectionCopy.add}
              </Button>
              <p
                id={inspectionHintId}
                className="max-w-lg text-sm text-muted-foreground"
              >
                {inspectionCopy.hint} {inspectionCopy.limits}
              </p>
            </div>
          )}

          <ScrollArea
            className={cn(
              "min-h-0 flex-1 pr-6",
              sbStommePlanning &&
                "[&>[data-slot=scroll-area-viewport]]:!overflow-x-auto",
            )}
          >
            {loading ? (
              <div className="flex h-full min-h-32 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : editingProblems ? (
              inspectionRows.length ? (
                <ul
                  aria-label={inspectionCopy.title}
                  className="grid max-w-xl gap-2"
                >
                  {inspectionRows.map(({ id, title }, index) => (
                    <li
                      key={id}
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"
                    >
                      <Input
                        ref={(input) => {
                          if (input && inspectionFocus.current === id) {
                            inspectionFocus.current = null;
                            input.focus();
                          }
                        }}
                        aria-label={`${inspectionCopy.name} ${index + 1}`}
                        placeholder={inspectionCopy.name}
                        value={title}
                        maxLength={MAX_INSPECTION_PROBLEM_TITLE_LENGTH}
                        disabled={saving}
                        onChange={(event) => {
                          const nextTitle = event.target.value;
                          updateInspectionRows((rows) =>
                            rows.map((row) =>
                              row.id === id ? { ...row, title: nextTitle } : row,
                            ),
                          );
                        }}
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`${inspectionCopy.remove} ${index + 1}`}
                        title={inspectionCopy.remove}
                        disabled={saving}
                        onClick={() =>
                          updateInspectionRows((rows) =>
                            rows.filter((row) => row.id !== id),
                          )
                        }
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : inspectionDraft ? (
                <p className="text-sm text-muted-foreground">
                  {inspectionCopy.empty}
                </p>
              ) : null
            ) : activeField === "Location" ? (
              <div className="space-y-2">
                {visibleLocations.map(({ option, index }) => (
                  <div
                    key={`${option}-${index}`}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border p-2"
                  >
                    {editingIndex === index ? (
                      <Input
                        value={editingValue}
                        onChange={(event) =>
                          setEditingValue(event.target.value)
                        }
                        onKeyDown={(event) => {
                          if (event.key === "Enter") saveEditedLocation();
                        }}
                        maxLength={MAX_OPTION_LENGTH}
                        className="h-8"
                      />
                    ) : (
                      <p className="truncate text-sm" title={option}>
                        {option}
                      </p>
                    )}
                    <div className="flex items-center gap-1">
                      {editingIndex === index ? (
                        <>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={saveEditedLocation}
                            aria-label={t.saveOption}
                          >
                            <Check className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => setEditingIndex(null)}
                            aria-label={t.cancelEditingOption}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </>
                      ) : (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => {
                            setEditingIndex(index);
                            setEditingValue(option);
                          }}
                          aria-label={t.editOption}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() =>
                          setLocations((current) =>
                            current.filter((_, rowIndex) => rowIndex !== index),
                          )
                        }
                        aria-label={t.deleteOption}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                ))}
                {!visibleLocations.length ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    {t.noOptionsFound}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="space-y-2">
                <div
                  className={cn(
                    "grid gap-2 px-2 text-xs font-medium text-muted-foreground",
                    workColumns,
                  )}
                >
                  <div>{p.workName}</div>
                  <div>{p.unit}</div>
                  <div>
                    {sbStommePlanning
                      ? language === "lv"
                        ? "Aprēķina norma"
                        : "Costing norm"
                      : p.timeNorm}
                  </div>
                  <div>{p.hourlyCost}</div>
                  {sbStommePlanning ? (
                    <>
                      <div>{planLabels.laborNormHoursPerUnit}</div>
                      <div>{planLabels.hourlyCost}</div>
                    </>
                  ) : null}
                  <div title={p.costModeHint}>{p.costMode}</div>
                  <div />
                </div>
                {renderedWorkGroups.map((group) => (
                  <div key={group.label} className="space-y-2">
                    <div className="px-2 pt-3 text-xs font-semibold uppercase text-muted-foreground">
                      {group.label}
                    </div>
                    {group.rows.map(({ work, index }) => {
                      const availableUnits = Array.from(
                        new Set([...unitOptions, work.unit].filter(Boolean)),
                      );
                      const isLockedWorkName =
                        work.source?.type === "systemDefault" ||
                        (work.source?.type === "forma2" &&
                          work.source.ownedByForma2);
                      const lockedWorkTitle =
                        work.source?.type === "systemDefault"
                          ? p.systemDefaultManaged
                          : work.source?.type === "forma2" &&
                              work.source.ownedByForma2
                            ? p.forma2Managed
                            : undefined;
                      return (
                        <div
                          key={work.id}
                          className={cn(
                            "grid items-center gap-2 rounded-md border p-2",
                            workColumns,
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <Input
                              value={work.work}
                              maxLength={MAX_OPTION_LENGTH}
                              disabled={isLockedWorkName}
                              title={lockedWorkTitle}
                              onChange={(event) =>
                                updateWork(index, { work: event.target.value })
                              }
                            />
                            {work.source?.type === "systemDefault" ? (
                              <Badge
                                variant="secondary"
                                className="shrink-0"
                                title={p.systemDefaultManaged}
                              >
                                {p.systemDefaultBadge}
                              </Badge>
                            ) : null}
                            {work.source?.type === "forma2" &&
                            work.source.ownedByForma2 ? (
                              <Badge
                                variant="secondary"
                                className="shrink-0"
                                title={p.forma2Managed}
                              >
                                Forma 2
                              </Badge>
                            ) : null}
                          </div>
                          <select
                            value={work.unit}
                            onChange={(event) =>
                              updateWork(index, { unit: event.target.value })
                            }
                            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                          >
                            <option value="">{p.selectUnit}</option>
                            {availableUnits.map((unit) => (
                              <option key={unit} value={unit}>
                                {unit}
                              </option>
                            ))}
                          </select>
                          <Input
                            value={work.laborNormHoursPerUnit}
                            inputMode="decimal"
                            placeholder={p.normHint}
                            onChange={(event) =>
                              updateWork(index, {
                                laborNormHoursPerUnit: event.target.value,
                              })
                            }
                          />
                          <Input
                            value={work.hourlyCost}
                            inputMode="decimal"
                            placeholder={p.hourlyCostHint}
                            onChange={(event) =>
                              updateWork(index, {
                                hourlyCost: event.target.value,
                              })
                            }
                          />
                          {sbStommePlanning ? (
                            <>
                              <Input
                                aria-label={`${planLabels.laborNormHoursPerUnit} · ${work.work || p.workName}`}
                                inputMode="decimal"
                                placeholder={p.normHint}
                                value={work.plannedLaborNorm}
                                onChange={(event) =>
                                  updateWork(index, {
                                    plannedLaborNorm: event.target.value,
                                  })
                                }
                              />
                              <Input
                                aria-label={`${planLabels.hourlyCost} · ${work.work || p.workName}`}
                                inputMode="decimal"
                                placeholder={p.hourlyCostHint}
                                value={work.plannedHourlyCost}
                                onChange={(event) =>
                                  updateWork(index, {
                                    plannedHourlyCost: event.target.value,
                                  })
                                }
                              />
                            </>
                          ) : null}
                          <div
                            className="flex h-10 items-center justify-center gap-2 rounded-md border border-input px-2"
                            title={p.costModeHint}
                          >
                            <span
                              className={`text-xs transition-colors ${
                                work.costCalculationMode === "output"
                                  ? "font-semibold text-foreground"
                                  : "text-muted-foreground"
                              }`}
                            >
                              {p.outputMode}
                            </span>
                            <Switch
                              checked={work.costCalculationMode === "hourly"}
                              onCheckedChange={(checked) =>
                                updateWork(index, {
                                  costCalculationMode: checked
                                    ? "hourly"
                                    : "output",
                                })
                              }
                              aria-label={`${p.costMode}: ${
                                work.costCalculationMode === "hourly"
                                  ? p.hourlyMode
                                  : p.outputMode
                              }`}
                            />
                            <span
                              className={`text-xs transition-colors ${
                                work.costCalculationMode === "hourly"
                                  ? "font-semibold text-foreground"
                                  : "text-muted-foreground"
                              }`}
                            >
                              {p.hourlyMode}
                            </span>
                          </div>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() =>
                              setWorks((current) =>
                                current.filter(
                                  (_, rowIndex) => rowIndex !== index,
                                ),
                              )
                            }
                            disabled={isLockedWorkName}
                            title={lockedWorkTitle}
                            aria-label={t.deleteOption}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                ))}
                {!hasVisibleWorks ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    {t.noOptionsFound}
                  </p>
                ) : null}
              </div>
            )}
          </ScrollArea>

          <DialogFooter className="border-t pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              {editingProblems ? inspectionCopy.close : t.cancel}
            </Button>
            <Button
              type="button"
              onClick={editingProblems ? saveInspectionProblems : saveOptions}
              disabled={
                loading ||
                saving ||
                (editingProblems && !canSaveInspection)
              }
            >
              {saving ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              {editingProblems ? inspectionCopy.save : t.save}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
