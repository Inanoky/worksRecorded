"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as MapLibreMap } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type GeoJSONStoreFeatures,
  TerraDraw,
  TerraDrawPolygonMode,
  TerraDrawSelectMode,
} from "terra-draw";
import { Button } from "@/components/ui/button";
import {
  parseSiteArea,
  type SiteAreaPoint,
  sameSitePoint,
  siteAreaCenter,
  siteWeatherMapLocation,
  type WeatherCoordinates,
} from "@/lib/site-location";

const mapStyle =
  process.env.NEXT_PUBLIC_PROJECT_MAP_STYLE_URL ||
  "https://tiles.openfreemap.org/styles/liberty";

type GeoMapProps = {
  initialPolygon?: SiteAreaPoint[] | null;
  initialMapLink?: string | null;
  latvian?: boolean;
  onAreaLocationChange?: (location: WeatherCoordinates) => void;
};

type MapStatus = "loading" | "ready" | "drawing" | "invalid" | "error";

function polygonFeature(points: SiteAreaPoint[]): GeoJSONStoreFeatures {
  const ring = points.map(({ lat, lng }) => [lng, lat]);
  return {
    type: "Feature",
    properties: { mode: "polygon" },
    geometry: {
      type: "Polygon",
      coordinates: [[...ring, ring[0]]],
    },
  };
}

function areaFromFeature(feature?: GeoJSONStoreFeatures) {
  return feature?.geometry.type === "Polygon" ? parseSiteArea(feature) : null;
}

function polygonsMatch(a: SiteAreaPoint[], b: SiteAreaPoint[]) {
  return (
    a.length === b.length &&
    a.every((point, index) => sameSitePoint(point, b[index]))
  );
}

function areaFeatures(draw: TerraDraw) {
  return draw
    .getSnapshot()
    .filter(
      (feature) =>
        feature.geometry.type === "Polygon" &&
        !feature.properties?.currentlyDrawing,
    );
}

export default function GeoMap({
  initialPolygon,
  initialMapLink,
  latvian = false,
  onAreaLocationChange,
}: GeoMapProps) {
  const containerRef = useRef<HTMLElement | null>(null);
  const drawRef = useRef<TerraDraw | null>(null);
  const initialArea = useMemo(
    () => parseSiteArea(initialPolygon) ?? [],
    [initialPolygon],
  );
  const polygonRef = useRef(initialArea);
  const [polygon, setPolygon] = useState(initialArea);
  const [changed, setChanged] = useState(false);
  const [status, setStatus] = useState<MapStatus>("loading");

  const publishArea = useCallback(
    (points: SiteAreaPoint[]) => {
      if (polygonsMatch(polygonRef.current, points)) return;
      const location = points.length ? siteAreaCenter(points) : null;
      if (points.length && !location) return;
      polygonRef.current = points;
      setPolygon(points);
      setChanged(true);
      if (location) onAreaLocationChange?.(location);
    },
    [onAreaLocationChange],
  );

  useEffect(() => {
    let cancelled = false;
    let map: MapLibreMap | undefined;
    let drawingTool: TerraDraw | undefined;
    polygonRef.current = initialArea;
    setPolygon(initialArea);
    setChanged(false);
    setStatus("loading");

    async function init() {
      try {
        const [maplibre, { TerraDrawMapLibreGLAdapter }] = await Promise.all([
          import("maplibre-gl"),
          import("terra-draw-maplibre-gl-adapter"),
        ]);
        if (cancelled || !containerRef.current) return;
        const savedLocation = siteWeatherMapLocation(initialMapLink ?? null);
        const point =
          initialArea[0] ??
          (savedLocation
            ? { lat: savedLocation.latitude, lng: savedLocation.longitude }
            : { lat: 56.9496, lng: 24.1052 });

        const instance = new maplibre.Map({
          container: containerRef.current,
          style: mapStyle,
          center: [point.lng, Math.max(-85, Math.min(85, point.lat))],
          zoom: initialArea.length || savedLocation ? 17 : 12,
          dragRotate: false,
          pitchWithRotate: false,
          renderWorldCopies: false,
        });
        map = instance;
        instance.addControl(
          new maplibre.NavigationControl({ showCompass: false }),
          "top-right",
        );
        instance.on("error", () => {
          if (!cancelled && !drawingTool) setStatus("error");
        });
        instance.once("load", () => {
          if (cancelled) return;
          try {
            const draw = new TerraDraw({
              adapter: new TerraDrawMapLibreGLAdapter({
                map: instance,
                coordinatePrecision: 9,
              }),
              modes: [
                new TerraDrawSelectMode({
                  flags: {
                    polygon: {
                      feature: {
                        draggable: true,
                        rotateable: false,
                        coordinates: {
                          midpoints: true,
                          draggable: true,
                          deletable: true,
                        },
                      },
                    },
                  },
                }),
                new TerraDrawPolygonMode({
                  editable: true,
                  styles: {
                    fillColor: "#176c7a",
                    fillOpacity: 0.22,
                    outlineColor: "#126577",
                    outlineWidth: 3,
                  },
                }),
              ],
            });
            drawingTool = draw;
            drawRef.current = draw;
            draw.start();
            draw.setMode("select");
            if (initialArea.length) {
              draw.addFeatures([polygonFeature(initialArea)]);
              const bounds = new maplibre.LngLatBounds();
              for (const { lat, lng } of initialArea) bounds.extend([lng, lat]);
              instance.fitBounds(bounds, {
                padding: 48,
                maxZoom: 19,
                duration: 0,
              });
            }

            draw.on("change", () => {
              if (cancelled || draw.getMode() !== "select") return;
              const [feature] = areaFeatures(draw);
              const points = areaFromFeature(feature);
              if (points) publishArea(points);
              else if (!feature) publishArea([]);
            });
            draw.on("finish", (id, context) => {
              if (
                cancelled ||
                context.action !== "draw" ||
                context.mode !== "polygon"
              )
                return;
              const points = areaFromFeature(draw.getSnapshotFeature(id));
              if (!points || !siteAreaCenter(points)) {
                draw.removeFeatures([id]);
                draw.setMode("select");
                setStatus("invalid");
                return;
              }
              const otherIds = areaFeatures(draw).flatMap((feature) =>
                feature.id !== undefined && feature.id !== id
                  ? [feature.id]
                  : [],
              );
              if (otherIds.length) draw.removeFeatures(otherIds);
              draw.setMode("select");
              publishArea(points);
              setStatus("ready");
            });
            setStatus("ready");
          } catch (error) {
            if (!cancelled) setStatus("error");
            console.error("Could not start project area editor", error);
          }
        });
      } catch (error) {
        if (!cancelled) setStatus("error");
        console.error("Could not load project map", error);
      }
    }

    void init();
    return () => {
      cancelled = true;
      if (drawRef.current === drawingTool) drawRef.current = null;
      if (drawingTool?.enabled) drawingTool.stop();
      map?.remove();
    };
  }, [initialArea, initialMapLink, publishArea]);

  const isReady =
    status === "ready" || status === "drawing" || status === "invalid";
  const center = siteAreaCenter(polygon);

  const handleDraw = () => {
    drawRef.current?.setMode("polygon");
    setStatus("drawing");
  };

  const handleEdit = () => {
    const draw = drawRef.current;
    if (!draw) return;
    draw.setMode("select");
    const feature = areaFeatures(draw)[0];
    if (feature?.id !== undefined) draw.selectFeature(feature.id);
    setStatus("ready");
  };

  const handleClear = () => {
    const draw = drawRef.current;
    if (!draw) return;
    draw.setMode("select");
    draw.clear();
    publishArea([]);
    setStatus("ready");
  };

  const statusText = {
    loading: latvian ? "Ielādē karti…" : "Loading map…",
    ready: polygon.length
      ? latvian
        ? "Atlasiet teritoriju kartē, lai pārvietotu tās stūrus."
        : "Select the area on the map to move its corners."
      : latvian
        ? "Pietuviniet kartē objekta atrašanās vietu un atzīmējiet tā robežas."
        : "Zoom in to the project location and outline the area.",
    drawing: latvian
      ? "Atzīmējiet stūrus kartē un nospiediet sākuma punktu, lai aizvērtu teritoriju."
      : "Mark the corners on the map and select the first point to close the area.",
    invalid: latvian
      ? "Teritorijai vajadzīgi vismaz trīs derīgi stūri."
      : "The area needs at least three valid corners.",
    error: latvian
      ? "Karti neizdevās ielādēt. Pārlādējiet lapu, lai mēģinātu vēlreiz."
      : "The map could not be loaded. Reload the page to try again.",
  }[status];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={status === "drawing" ? "default" : "outline"}
          onClick={handleDraw}
          disabled={!isReady}
          aria-pressed={status === "drawing"}
        >
          {latvian ? "Uzzīmēt teritoriju" : "Draw site area"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={handleEdit}
          disabled={!isReady || !polygon.length}
        >
          {latvian ? "Labot teritoriju" : "Edit area"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={handleClear}
          disabled={!isReady || (!polygon.length && status !== "drawing")}
        >
          {latvian ? "Notīrīt teritoriju" : "Clear area"}
        </Button>
      </div>
      <section
        ref={containerRef}
        aria-label={latvian ? "Objekta teritorijas karte" : "Project area map"}
        className="h-[24rem] w-full overflow-hidden rounded-lg border sm:h-[36rem]"
      />
      <input
        type="hidden"
        name="geofencePolygon"
        value={polygon.length ? JSON.stringify(polygon) : ""}
        disabled={!changed}
        readOnly
      />
      <div
        className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground"
        aria-live="polite"
      >
        <span>{statusText}</span>
        {center && (
          <span>
            {latvian ? "Teritorijas centrs" : "Area center"}{" "}
            {center.latitude.toFixed(5)}, {center.longitude.toFixed(5)}
          </span>
        )}
      </div>
    </div>
  );
}
