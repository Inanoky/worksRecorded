import {
  parseSiteArea,
  siteAreaCenter,
  siteMapLink,
  siteWeatherMapLocation,
} from "./site-location";

const area = [
  { lat: 59.3321, lng: 18.0611 },
  { lat: 59.3321, lng: 18.0627 },
  { lat: 59.3327, lng: 18.0627 },
  { lat: 59.3327, lng: 18.0611 },
];
const center = { latitude: 59.3324, longitude: 18.0619 };

it("loads previously stored arrays and GeoJSON features without duplicating the closing point", () => {
  const ring = [...area, area[0]].map(({ lat, lng }) => [lng, lat]);
  const geometry = { type: "Polygon", coordinates: [ring] };
  expect(parseSiteArea(area)).toEqual(area);
  expect(parseSiteArea(JSON.stringify([...area, area[0]]))).toEqual(area);
  expect(parseSiteArea({ type: "Feature", geometry })).toEqual(area);
  expect(parseSiteArea(geometry)).toEqual(area);
});

it("uses the area center in either drawing direction, including for a small construction site", () => {
  expect(siteAreaCenter(area)).toEqual(center);
  expect(siteAreaCenter([...area].reverse())).toEqual(center);
  expect(siteWeatherMapLocation(siteMapLink(center))).toEqual(center);
});

it("uses the polygon centroid for an irregular area", () => {
  expect(
    siteAreaCenter([
      { lat: 59, lng: 18 },
      { lat: 59, lng: 21 },
      { lat: 62, lng: 18 },
    ]),
  ).toEqual({ latitude: 60, longitude: 19 });
});

it("rejects degenerate and invalid areas", () => {
  expect(parseSiteArea(null)).toBeNull();
  expect(parseSiteArea("bad json")).toBeNull();
  expect(parseSiteArea(area.slice(0, 2))).toBeNull();
  expect(parseSiteArea([{ lat: 91, lng: 18 }, ...area])).toBeNull();
  expect(
    siteAreaCenter([
      { lat: 59, lng: 18 },
      { lat: 59, lng: 19 },
      { lat: 59, lng: 20 },
    ]),
  ).toBeNull();
});
