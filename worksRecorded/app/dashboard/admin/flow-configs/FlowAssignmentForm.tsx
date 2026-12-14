"use client";

import { Loader2 } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";

import { useRefreshSettings } from "@/components/settings/SettingsRefreshContext";
import { Button } from "@/components/ui/button";
import {
  isSbStommePilotOrganization,
  pilotSiteId,
} from "@/flows/sbstomme-construction/scope";
import type { FlowAssignmentRow } from "@/lib/flows/assignments-server";
import { FLOW_MODULE_KEYS, type FlowModuleDefinition } from "@/lib/flows/types";
import {
  type AssignFlowState,
  assignFlowToOrganizationAction,
} from "./actions";

type OrganizationOption = {
  id: string;
  name: string;
  sites: { id: string; name: string }[];
  _count: {
    sites: number;
    users: number;
  };
};

export function FlowAssignmentForm({
  organizations,
  modules,
  assignments,
}: {
  organizations: OrganizationOption[];
  modules: FlowModuleDefinition[];
  assignments: FlowAssignmentRow[];
}) {
  const [organizationId, setOrganizationId] = useState("");
  const [flow, setFlow] = useState<string>(
    FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION,
  );
  const projects =
    organizations.find((org) => org.id === organizationId)?.sites ?? [];
  const assignment = assignments.find(
    (entry) => entry.enabled && entry.organizationId === organizationId,
  );
  const currentPilot = pilotSiteId(assignment ?? null) ?? "";
  const availableModules = modules.filter(
    (module) =>
      module.key !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION ||
      isSbStommePilotOrganization(organizationId),
  );

  const refreshSettings = useRefreshSettings();
  const [state, formAction] = useActionState<AssignFlowState, FormData>(
    assignFlowToOrganizationAction,
    null,
  );

  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      toast.success(state.message);
      refreshSettings();
      return;
    }
    toast.error(state.message);
  }, [state, refreshSettings]);

  return (
    <form action={formAction} className="space-y-4">
      <OrganizationSelect
        organizations={organizations}
        value={organizationId}
        onChange={(id) => {
          setOrganizationId(id);
          if (
            flow === FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION &&
            !isSbStommePilotOrganization(id)
          ) {
            setFlow(FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION);
          }
        }}
      />
      <FlowModuleSelect
        modules={availableModules}
        value={flow}
        onChange={setFlow}
      />
      {flow === FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION && (
        <label className="block space-y-2 text-sm">
          <span>WhatsApp testa projekts (pēc izvēles)</span>
          <select
            key={`${organizationId}:${currentPilot}`}
            name="pilotSiteId"
            defaultValue={currentPilot}
            className="w-full rounded-md border bg-background px-3 py-2"
          >
            <option value="">Bez WhatsApp pilota</option>
            {projects.map((site) => (
              <option key={site.id} value={site.id}>
                {site.name}
              </option>
            ))}
          </select>
          <span className="block text-xs text-muted-foreground">
            Darbu žurnāls būs sākumskats visos organizācijas projektos.
            Izvēloties WhatsApp testa projektu, jūs kļūsiet par tā vadītāju.
          </span>
        </label>
      )}
      <SaveButton />
    </form>
  );
}

function OrganizationSelect({
  organizations,
  value,
  onChange,
}: {
  value: string;
  organizations: OrganizationOption[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="block text-sm">
      <span className="text-xs text-muted-foreground">Organization</span>
      <select
        name="organizationId"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm"
      >
        <option value="">Select organization...</option>
        {organizations.map((organization) => (
          <option key={organization.id} value={organization.id}>
            {organization.name} - {organization._count.sites} sites -{" "}
            {organization._count.users} users
          </option>
        ))}
      </select>
    </label>
  );
}

function FlowModuleSelect({
  modules,
  value,
  onChange,
}: {
  value: string;
  modules: FlowModuleDefinition[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="block text-sm">
      <span className="text-xs text-muted-foreground">Flow module</span>
      <select
        name="flowModuleKey"
        onChange={(event) => onChange(event.target.value)}
        value={value}
        className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm"
      >
        {modules.map((module) => (
          <option key={module.key} value={module.key}>
            {module.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function SaveButton() {
  const { pending } = useFormStatus();

  return (
    <Button
      type="submit"
      className="w-full"
      disabled={pending}
      aria-disabled={pending}
    >
      {pending ? (
        <span className="inline-flex items-center gap-2">
          <Loader2 className="size-4 animate-spin" />
          Saving...
        </span>
      ) : (
        "Save assignment"
      )}
    </Button>
  );
}
