export type WeatherCoordinates = { latitude: number; longitude: number };
export type SiteAreaPoint = { lat: number; lng: number };

export function isWeatherLocation(
  value?: WeatherCoordinates | null,
): value is WeatherCoordinates {
  return (
    !!value &&
    Number.isFinite(value.latitude) &&
    Number.isFinite(value.longitude) &&
    Math.abs(value.latitude) <= 90 &&
    Math.abs(value.longitude) <= 180
  );
}

export function sameSitePoint(a: SiteAreaPoint, b: SiteAreaPoint) {
  return a.lat === b.lat && a.lng === b.lng;
}

export function parseSiteArea(raw: unknown): SiteAreaPoint[] | null {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }

  if (value && typeof value === "object" && !Array.isArray(value)) {
    const feature = value as { geometry?: unknown };
    const geometry = (feature.geometry ?? value) as {
      type?: unknown;
      coordinates?: unknown;
    };
    if (geometry.type !== "Polygon" || !Array.isArray(geometry.coordinates))
      return null;
    const ring = geometry.coordinates[0];
    if (!Array.isArray(ring)) return null;
    value = ring.map((point: unknown) =>
      Array.isArray(point) ? { lat: point[1], lng: point[0] } : null,
    );
  }

  if (!Array.isArray(value)) return null;
  const points: SiteAreaPoint[] = [];
  for (const point of value) {
    if (!point || typeof point !== "object") return null;
    const { lat, lng } = point as Partial<SiteAreaPoint>;
    if (
      typeof lat !== "number" ||
      typeof lng !== "number" ||
      !isWeatherLocation({ latitude: lat, longitude: lng })
    )
      return null;
    points.push({ lat, lng });
  }
  if (points.length > 1 && sameSitePoint(points[0], points[points.length - 1]))
    points.pop();
  return points.length >= 3 ? points : null;
}

export function siteAreaCenter(
  points: SiteAreaPoint[],
): WeatherCoordinates | null {
  if (points.length < 3) return null;
  const origin = points[0];
  let twiceArea = 0;
  let longitudeSum = 0;
  let latitudeSum = 0;
  for (let i = 0; i < points.length; i++) {
    const current = points[i];
    const next = points[(i + 1) % points.length];
    const x1 = current.lng - origin.lng;
    const y1 = current.lat - origin.lat;
    const x2 = next.lng - origin.lng;
    const y2 = next.lat - origin.lat;
    const cross = x1 * y2 - x2 * y1;
    twiceArea += cross;
    longitudeSum += (x1 + x2) * cross;
    latitudeSum += (y1 + y2) * cross;
  }
  if (!twiceArea) return null;
  const center = {
    latitude: Number((origin.lat + latitudeSum / (3 * twiceArea)).toFixed(9)),
    longitude: Number((origin.lng + longitudeSum / (3 * twiceArea)).toFixed(9)),
  };
  return isWeatherLocation(center) ? center : null;
}

const coordinateFormat = new Intl.NumberFormat("en-US", {
  useGrouping: false,
  maximumFractionDigits: 9,
});

export function siteMapLink(point: WeatherCoordinates) {
  const latitude = coordinateFormat.format(point.latitude);
  const longitude = coordinateFormat.format(point.longitude);
  return `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=18/${latitude}/${longitude}`;
}

function readCoordinates(latitude: string | null, longitude: string | null) {
  const decimal = /^-?\d+(?:\.\d+)?$/;
  if (
    !latitude ||
    !longitude ||
    !decimal.test(latitude) ||
    !decimal.test(longitude)
  )
    return null;
  const point = { latitude: Number(latitude), longitude: Number(longitude) };
  return isWeatherLocation(point) ? point : null;
}

export function siteWeatherMapLocation(link: string | null) {
  if (!link) return null;
  try {
    const url = new URL(link);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    if (
      url.hostname === "www.openstreetmap.org" ||
      url.hostname === "openstreetmap.org"
    ) {
      if (url.searchParams.has("mlat") || url.searchParams.has("mlon")) {
        return readCoordinates(
          url.searchParams.get("mlat"),
          url.searchParams.get("mlon"),
        );
      }
      const [, latitude, longitude] =
        /^#map=\d+(?:\.\d+)?\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)(?:&|$)/.exec(
          url.hash,
        ) ?? [];
      return readCoordinates(latitude ?? null, longitude ?? null);
    }

    const googleHost =
      url.hostname === "www.google.com" || url.hostname === "google.com";
    if (
      url.hostname !== "maps.google.com" &&
      !(googleHost && /^\/maps(?:\/|$)/.test(url.pathname))
    )
      return null;
    const explicit =
      url.searchParams.get("query") ??
      url.searchParams.get("center") ??
      url.searchParams.get("q") ??
      url.searchParams.get("ll") ??
      "";
    const match =
      /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(explicit) ??
      /\/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?=[,/]|$)/.exec(url.pathname);
    return match ? readCoordinates(match[1], match[2]) : null;
  } catch {
    return null;
  }
}
