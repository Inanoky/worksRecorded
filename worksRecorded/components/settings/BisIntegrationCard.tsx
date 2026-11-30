"use client";

import { useContext } from "react";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { SubmitButton } from "@/components/dashboard/SubmitButtons";
import {
  assignBisCaseToSiteAction,
  completeBisManualAuthorizationAction,
  disconnectBisAction,
  setBisConstructionRoundForSiteAction,
} from "@/server/actions/bis-settings-actions";
import { getSiteSettingsMessages, normalizeOrganizationLanguage } from "@/lib/dashboard-i18n";
import { BisConnectionTutorialDialog } from "@/components/settings/BisConnectionTutorialDialog";
import { SettingsRefreshContext } from "@/components/settings/SettingsRefreshContext";

type BisCaseOption = {
  id: string;
  caseNumber: string | null;
  constructionName: string | null;
  stageName: string | null;
};

type BisConstructionRoundOption = {
  id: string;
  name: string | null;
  roundNumber: number | null;
  status: string | null;
  label: string;
};

export function BisIntegrationCard({
  organizationLanguage,
  siteId,
  isConnected,
  selectedCase,
  selectedConstructionRound,
  availableCases,
  availableConstructionRounds,
  statusMessage,
  hasManualAuthorizationCode,
  manualAuthorizeHref,
  useHostedAuthorization,
  showManualAuthorizationInput,
  hostedConnection,
}: {
  organizationLanguage?: string | null;
  siteId: string;
  isConnected: boolean;
  selectedCase: {
    id: string | null;
    caseNumber: string | null;
    name: string | null;
    stage: string | null;
  };
  selectedConstructionRound: {
    id: string | null;
    name: string | null;
    roundNumber: number | null;
    status: string | null;
  };
  availableCases: BisCaseOption[];
  availableConstructionRounds: BisConstructionRoundOption[];
  statusMessage?: string | null;
  hasManualAuthorizationCode: boolean;
  manualAuthorizeHref: string;
  useHostedAuthorization: boolean;
  showManualAuthorizationInput: boolean;
  hostedConnection?: {
    href: string;
    description: string;
    emptyCases: string;
    disconnect: (formData: FormData) => Promise<void>;
    assignCase: (formData: FormData) => Promise<void>;
    selectRound: (formData: FormData) => Promise<void>;
  };
}) {
  const t = getSiteSettingsMessages(normalizeOrganizationLanguage(organizationLanguage));
  const hostedAuthorizeHref = hostedConnection?.href ?? `/api/bis/connect?siteId=${encodeURIComponent(siteId)}&returnTo=${encodeURIComponent(`/dashboard/sites/${siteId}/settings`)}`;
  const refresh = useContext(SettingsRefreshContext);
  const afterSave = (action: (formData: FormData) => Promise<void>) =>
    refresh ? async (formData: FormData) => {
      try {
        await action(formData);
      } finally {
        refresh();
      }
    } : action;

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>{t.bisIntegration}</CardTitle>
        <CardDescription>
          {hostedConnection?.description ?? t.bisDescription}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {statusMessage ? (
          <div className="rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
            {statusMessage}
          </div>
        ) : null}

        <div className="rounded-lg border p-4">
          <div className="text-sm font-medium">{t.connectionStatus}</div>
          <p className="mt-1 text-sm text-muted-foreground">
            {isConnected
              ? t.connected
              : t.disconnected}
          </p>

          <div className="mt-4 flex flex-wrap gap-3">
            {!isConnected ? (
              useHostedAuthorization ? (
                <div className="space-y-3">
                  <BisConnectionTutorialDialog
                    connectHref={hostedAuthorizeHref}
                    triggerLabel={t.connectBis}
                    title={t.bisTutorialTitle}
                    description={t.bisTutorialDescription}
                    continueLabel={t.continue}
                    nativeNavigation={Boolean(hostedConnection)}
                  />

                  {!hostedConnection ? <div className="max-w-2xl rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                    <p className="font-medium text-foreground">Hosted BIS connection</p>
                    <ol className="mt-2 list-decimal space-y-1 pl-4">
                      <li>Click <span className="font-medium text-foreground">Connect BIS</span>.</li>
                      <li>Complete BIS authorization and consent.</li>
                      <li>BIS redirects back to WorksRecorded callback route, and the app exchanges the authorization code automatically.</li>
                    </ol>
                  </div> : null}
                </div>
              ) : (
                <div className="space-y-3">
                  <BisConnectionTutorialDialog
                    connectHref={manualAuthorizeHref}
                    triggerLabel={t.openBisAuthorization}
                    title={t.bisTutorialTitle}
                    description={t.bisTutorialDescription}
                    continueLabel={t.continue}
                    openInNewTab
                  />

                  <div className="max-w-2xl rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                    <p className="font-medium text-foreground">{t.manualBisConnection}</p>
                    <ol className="mt-2 list-decimal space-y-1 pl-4">
                      <li>{t.openBisAuthorizationStep}</li>
                      <li>{t.copyCodeStep}</li>
                      {showManualAuthorizationInput ? (
                        <li>{t.pasteCodeStep}</li>
                      ) : (
                        <li>{t.setEnvCodeStep}</li>
                      )}
                      <li>{t.exchangeCodeStep}</li>
                    </ol>
                  </div>

                  <form action={afterSave(completeBisManualAuthorizationAction)} className="space-y-2 max-w-2xl">
                    <input type="hidden" name="siteId" value={siteId} />
                    {showManualAuthorizationInput ? (
                      <>
                        <label className="block text-xs font-medium text-foreground" htmlFor="bis-manual-authorization-code">
                          Authorization code (optional if environment variable is set)
                        </label>
                        <input
                          id="bis-manual-authorization-code"
                          name="authorizationCode"
                          type="text"
                          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                          placeholder="Paste BIS authorization code"
                        />
                      </>
                    ) : null}
                    <SubmitButton
                      text="Complete BIS connection"
                      variant="secondary"
                      className="w-fit"
                    />
                  </form>

                  {!hasManualAuthorizationCode && showManualAuthorizationInput ? (
                    <p className="text-xs text-muted-foreground">Paste an authorization code above, or set <code>BIS_AUTHORIZATION_CODE</code> in the environment before completing the connection.</p>
                  ) : null}
                </div>
              )
            ) : (
              <form action={afterSave(hostedConnection?.disconnect ?? disconnectBisAction)}>
                <input type="hidden" name="siteId" value={siteId} />
                <SubmitButton text={t.disconnectBis} variant="destructive" className="w-fit" />
              </form>
            )}
          </div>
        </div>

        <div className="rounded-lg border p-4">
          <div className="text-sm font-medium">{t.bisCaseForSite}</div>
          {selectedCase.id ? (
            <div className="mt-2 space-y-1 text-sm text-muted-foreground">
              <p>
                <span className="font-medium text-foreground">Case:</span>{" "}
                {selectedCase.caseNumber || selectedCase.id}
              </p>
              <p>
                <span className="font-medium text-foreground">Project:</span>{" "}
                {selectedCase.name || "—"}
              </p>
              <p>
                <span className="font-medium text-foreground">Stage:</span>{" "}
                {selectedCase.stage || "—"}
              </p>
              <p className="pt-1 text-xs">
                This selection is locked for the site and cannot be changed.
              </p>
            </div>
          ) : isConnected ? (
            availableCases.length > 0 ? (
              <form
                action={afterSave(hostedConnection?.assignCase ?? assignBisCaseToSiteAction)}
                className="mt-3 space-y-3"
              >
                <input type="hidden" name="siteId" value={siteId} />
                <select
                  name="bisCaseId"
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  required
                  defaultValue=""
                >
                  <option value="" disabled>
                    {t.selectBisCase}
                  </option>
                  {availableCases.map((bisCase) => (
                    <option key={bisCase.id} value={bisCase.id}>
                      {bisCase.caseNumber || bisCase.id} — {bisCase.constructionName || "Unnamed case"}
                      {bisCase.stageName ? ` (${bisCase.stageName})` : ""}
                    </option>
                  ))}
                </select>

                <SubmitButton text={t.saveBisCase} className="w-fit" />
              </form>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">
                {hostedConnection?.emptyCases ?? t.noCases}
              </p>
            )
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              {t.connectFirst}
            </p>
          )}

          {selectedCase.id ? (
            <div className="mt-5 border-t pt-4">
              <div className="text-sm font-medium">{t.constructionRound}</div>
              {availableConstructionRounds.length > 0 ? (
                <form action={afterSave(hostedConnection?.selectRound ?? setBisConstructionRoundForSiteAction)} className="mt-3 space-y-3">
                  <input type="hidden" name="siteId" value={siteId} />
                  <select
                    key={selectedConstructionRound.id ?? "unselected"}
                    name="bisConstructionRoundId"
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                    defaultValue={selectedConstructionRound.id ?? ""}
                    required
                  >
                    <option value="" disabled>
                      {t.selectConstructionRound}
                    </option>
                    {availableConstructionRounds.map((round) => (
                      <option key={round.id} value={round.id}>
                        {round.label}
                      </option>
                    ))}
                  </select>
                  {selectedConstructionRound.id ? (
                    <p className="text-xs text-muted-foreground">
                      {t.selectedConstructionRound}:{" "}
                      {selectedConstructionRound.roundNumber != null
                        ? `${selectedConstructionRound.roundNumber}. `
                        : ""}
                      {selectedConstructionRound.name || selectedConstructionRound.id}
                      {selectedConstructionRound.status ? ` (${selectedConstructionRound.status})` : ""}
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      {t.constructionRoundMissing}
                    </p>
                  )}
                  <SubmitButton text={t.saveConstructionRound} className="w-fit" />
                </form>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">
                  {t.noConstructionRounds}
                </p>
              )}
            </div>
          ) : null}
        </div>
      </CardContent>

      <CardFooter className="text-xs text-muted-foreground">
        {t.disconnectNote}
      </CardFooter>
    </Card>
  );
}
