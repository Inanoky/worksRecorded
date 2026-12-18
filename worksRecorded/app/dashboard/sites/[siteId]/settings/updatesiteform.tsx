"use client";

// worksRecorded\app\dashboard\sites\[siteId]\settings\updatesiteform.tsx

import { useRouter } from "next/navigation";
import { useCallback, useContext, useState, useTransition } from "react";
import { toast } from "sonner";

import { SubmitButton } from "@/components/dashboard/SubmitButtons";
import GeoMap from "@/components/settings/geomap";
import { ProjectWeatherCoordinatesFields } from "@/components/settings/ProjectWeatherCoordinatesFields";
import { SettingsRefreshContext } from "@/components/settings/SettingsRefreshContext";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  getSiteSettingsMessages,
  getToastMessages,
  normalizeOrganizationLanguage,
} from "@/lib/dashboard-i18n";
import type { SiteAreaPoint, WeatherCoordinates } from "@/lib/site-location";
import { updateSiteAction } from "@/server/actions/shared-actions";

type UpdateSiteFormProps = {
  siteId: string;
  site: {
    name: string;
    description: string;
    subdirectory: string;
    geofenceMapLink: string;
  };
  parsedPolygon: SiteAreaPoint[];
  weatherCoordinates?: WeatherCoordinates | null;
  organizationLanguage?: string | null;
  hideSiteArea?: boolean;
};

export function UpdateSiteForm({
  siteId,
  site,
  parsedPolygon,
  weatherCoordinates,
  organizationLanguage,
  hideSiteArea = false,
}: UpdateSiteFormProps) {
  const language = normalizeOrganizationLanguage(organizationLanguage);
  const t = getSiteSettingsMessages(language);
  const toastMessages = getToastMessages(language);
  const [isPending, startTransition] = useTransition();
  const refresh = useContext(SettingsRefreshContext);
  const router = useRouter();
  const [areaLocation, setAreaLocation] = useState<{
    siteId: string;
    coordinates: WeatherCoordinates;
  } | null>(null);
  const selectedCoordinates =
    areaLocation?.siteId === siteId
      ? areaLocation.coordinates
      : weatherCoordinates;
  const handleAreaLocationChange = useCallback(
    (coordinates: WeatherCoordinates) => setAreaLocation({ siteId, coordinates }),
    [siteId],
  );

  async function formAction(formData: FormData) {
    startTransition(async () => {
      try {
        const result = await updateSiteAction(formData);
        if (!result.success) {
          toast.error(result.message || toastMessages.failedSaveChanges);
          return;
        }
        toast.success(toastMessages.changesSaved);
        setAreaLocation(null);
        if (refresh) refresh();
        else if (weatherCoordinates !== undefined) router.refresh();
      } catch (error) {
        console.error("Failed to update site", error);
        toast.error(toastMessages.failedSaveChanges);
      }
    });
  }

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>{t.editSiteInfo}</CardTitle>
        <CardDescription>
          {t.editSiteDescription}
        </CardDescription>
      </CardHeader>

      <form action={formAction}>
        <input type="hidden" name="siteId" value={siteId} />

        <div className="px-6 pb-2 flex flex-col gap-4">
          <div>
            <label className="block mb-1 text-sm font-medium" htmlFor="name">
              {t.name}
            </label>
            <input
              className="w-full border rounded-lg px-3 py-2 text-base"
              name="name"
              id="name"
              type="text"
              required
              maxLength={50}
              defaultValue={site.name}
              disabled={isPending}
            />
          </div>

          <div>
            <label
              className="block mb-1 text-sm font-medium"
              htmlFor="description"
            >
              {t.description}
            </label>
            <input
              className="w-full border rounded-lg px-3 py-2 text-base"
              name="description"
              id="description"
              type="text"
              required
              maxLength={100}
              defaultValue={site.description}
              disabled={isPending}
            />
          </div>

          <div>
            <label
              className="block mb-1 text-sm font-medium"
              htmlFor="subdirectory"
            >
              {t.subdirectory}
            </label>
            <input
              className="w-full border rounded-lg px-3 py-2 text-base"
              name="subdirectory"
              id="subdirectory"
              type="text"
              required
              maxLength={100}
              defaultValue={site.subdirectory}
              disabled={isPending}
            />
          </div>

          {weatherCoordinates !== undefined && (
            <ProjectWeatherCoordinatesFields
              key={`${siteId}:${selectedCoordinates?.latitude ?? ""},${selectedCoordinates?.longitude ?? ""}`}
              coordinates={selectedCoordinates ?? null}
              disabled={isPending}
              latvian={language === "lv"}
            />
          )}

          {!hideSiteArea ? (
            <div>
              <label className="block mb-2 text-sm font-medium">
                {t.siteArea}
              </label>
              <GeoMap
                initialPolygon={parsedPolygon}
                initialMapLink={site.geofenceMapLink}
                latvian={language === "lv"}
                onAreaLocationChange={
                  weatherCoordinates !== undefined
                    ? handleAreaLocationChange
                    : undefined
                }
              />
              <p className="text-xs text-muted-foreground mt-1">
                {t.siteAreaHint}
              </p>
            </div>
          ) : null}
        </div>

        <CardFooter>
          <SubmitButton text={isPending ? t.saving : t.saveChanges} />
        </CardFooter>
      </form>
    </Card>
  );
}
