"use client";

import { useCallback } from "react";
import { useSbSection } from "./SbWorkspaceData";
import { Button } from "@/components/ui/button";
import { DefaultConstructionForma2View } from "@/flows/default-construction/frontend/DefaultConstructionForma2View";
import { Forma2RefreshContext } from "@/flows/default-construction/frontend/forma2-client-refresh";
import { upsertSbStommeForma2Nonconformity } from "./forma2-nonconformities";
import type { ManagerRole } from "./permissions";
import { SbStommeForma2Nonconformities } from "./SbStommeForma2Nonconformities";
import { SbStommeLoading } from "./SbStommeLoading";
import {
  type SbStommeForma2Payload,
  useSbStommeProjectCache,
  useSbStommeProjectData,
} from "./SbStommeProjectCache";

type Props = { siteId: string; role?: ManagerRole; projectName?: string };

export function SbStommeForma2(props: Props) {
  return (
    <Forma2Page key={`${props.siteId}:${props.role ?? "read"}`} {...props} />
  );
}

function Forma2Page({ siteId, role, projectName }: Props) {
  const { forma2 } = useSbStommeProjectCache();
  const load = useCallback(async () => {
    const response = await fetch(
      `/api/sites/${encodeURIComponent(siteId)}/sbstomme/forma2`,
      { cache: "no-store" },
    );
    if (!response.ok) throw new Error("Neizdevās ielādēt Forma 2.");
    return (await response.json()) as SbStommeForma2Payload;
  }, [siteId]);
  const section = useSbSection("forma2");
  const fallback = useSbStommeProjectData(forma2, {
    enabled: !section.managed,
    siteId,
    role,
    load,
  });
  const { data, failed, reload, patch } = section.managed ? section : fallback;

  if (failed)
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-md border p-4 text-sm">
        <p role="alert">Neizdevās ielādēt Forma 2.</p>
        <Button type="button" size="sm" variant="outline" onClick={reload}>
          Mēģināt vēlreiz
        </Button>
      </div>
    );

  if (!data) return <SbStommeLoading view="forma2" projectName={projectName} />;

  return (
    <Forma2RefreshContext.Provider value={reload}>
      <div data-performance-ready="sbstomme-forma2">
        <DefaultConstructionForma2View
          siteId={siteId}
          {...data}
          canDeleteImport={data.canDeleteImport === true}
          showAdditionalWorks
          canManageAdditionalWorks={data.canManageAdditionalWorks === true}
          nonconformitiesSection={
            <SbStommeForma2Nonconformities
              siteId={siteId}
              organizationLanguage={data.organizationLanguage}
              records={data.data.nonconformities ?? []}
              canManage={
                data.canManageNonconformities === true && !data.data.isDemo
              }
              onSaved={(record) =>
                patch((current) => ({
                  ...current,
                  data: {
                    ...current.data,
                    nonconformities: upsertSbStommeForma2Nonconformity(
                      current.data.nonconformities ?? [],
                      record,
                    ),
                  },
                }))
              }
            />
          }
        />
      </div>
    </Forma2RefreshContext.Provider>
  );
}
