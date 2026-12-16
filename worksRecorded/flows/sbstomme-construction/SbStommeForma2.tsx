"use client";

import { useCallback } from "react";
import { Button } from "@/components/ui/button";
import { DefaultConstructionForma2View } from "@/flows/default-construction/frontend/DefaultConstructionForma2View";
import { Forma2RefreshContext } from "@/flows/default-construction/frontend/forma2-client-refresh";
import type { ManagerRole } from "./permissions";
import {
  type SbStommeForma2Payload,
  useSbStommeProjectCache,
  useSbStommeProjectData,
} from "./SbStommeProjectCache";

type Props = { siteId: string; role?: ManagerRole };

export function SbStommeForma2(props: Props) {
  return (
    <Forma2Page key={`${props.siteId}:${props.role ?? "read"}`} {...props} />
  );
}

function Forma2Page({ siteId, role }: Props) {
  const { forma2 } = useSbStommeProjectCache();
  const load = useCallback(async () => {
    const response = await fetch(
      `/api/sites/${encodeURIComponent(siteId)}/sbstomme/forma2`,
      { cache: "no-store" },
    );
    if (!response.ok) throw new Error("Neizdevās ielādēt Forma 2.");
    return (await response.json()) as SbStommeForma2Payload;
  }, [siteId]);
  const { data, failed, reload } = useSbStommeProjectData(forma2, {
    siteId,
    role,
    load,
  });

  if (failed)
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-md border p-4 text-sm">
        <p role="alert">Neizdevās ielādēt Forma 2.</p>
        <Button type="button" size="sm" variant="outline" onClick={reload}>
          Mēģināt vēlreiz
        </Button>
      </div>
    );

  if (!data)
    return (
      <output className="block p-3 text-sm text-muted-foreground">
        Ielādē Forma 2…
      </output>
    );

  return (
    <Forma2RefreshContext.Provider value={reload}>
      <DefaultConstructionForma2View
        siteId={siteId}
        {...data}
        canDeleteImport={data.canDeleteImport === true}
      />
    </Forma2RefreshContext.Provider>
  );
}
