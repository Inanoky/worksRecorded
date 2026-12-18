import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { GeoJSONStoreFeatures } from "terra-draw";
import GeoMap from "./geomap";

const existingArea = [
  { lat: 56.94, lng: 24.09 },
  { lat: 56.94, lng: 24.11 },
  { lat: 56.96, lng: 24.11 },
  { lat: 56.96, lng: 24.09 },
];

const replacement = [
  { lat: 56.96, lng: 24.11 },
  { lat: 56.96, lng: 24.13 },
  { lat: 56.98, lng: 24.13 },
  { lat: 56.98, lng: 24.11 },
];

const mockState: {
  mode: string;
  features: GeoJSONStoreFeatures[];
  change?: () => void;
  finish?: (id: string, context: { action: string; mode: string }) => void;
} = { mode: "select", features: [] };

function feature(
  id: string,
  points: typeof existingArea,
): GeoJSONStoreFeatures {
  const ring = [...points, points[0]].map(({ lat, lng }) => [lng, lat]);
  return {
    id,
    type: "Feature",
    geometry: { type: "Polygon", coordinates: [ring] },
    properties: { mode: "polygon" },
  };
}

const mockMap = {
  addControl: jest.fn(),
  fitBounds: jest.fn(),
  once: jest.fn((_event: string, callback: () => void) => callback()),
  on: jest.fn(),
  remove: jest.fn(),
};

const mockDraw = {
  enabled: true,
  start: jest.fn(),
  stop: jest.fn(),
  getMode: () => mockState.mode,
  setMode: jest.fn((mode: string) => {
    mockState.mode = mode;
  }),
  getSnapshot: () => mockState.features,
  getSnapshotFeature: (id: string) =>
    mockState.features.find((item) => item.id === id),
  addFeatures: jest.fn((features: GeoJSONStoreFeatures[]) => {
    mockState.features = features.map((item) => ({ ...item, id: "original" }));
  }),
  removeFeatures: jest.fn((ids: string[]) => {
    mockState.features = mockState.features.filter(
      (item) => !ids.includes(String(item.id)),
    );
    mockState.change?.();
  }),
  selectFeature: jest.fn(),
  clear: jest.fn(() => {
    mockState.features = [];
    mockState.change?.();
  }),
  on: jest.fn(
    (
      event: "change" | "finish",
      callback: (() => void) | NonNullable<typeof mockState.finish>,
    ) => {
      if (event === "change") mockState.change = callback as () => void;
      else mockState.finish = callback;
    },
  ),
};

jest.mock("maplibre-gl", () => ({
  Map: jest.fn(() => mockMap),
  NavigationControl: jest.fn(),
  LngLatBounds: jest.fn(() => ({ extend: jest.fn() })),
}));

jest.mock("terra-draw", () => ({
  TerraDraw: jest.fn(() => mockDraw),
  TerraDrawSelectMode: jest.fn(),
  TerraDrawPolygonMode: jest.fn(),
}));

jest.mock("terra-draw-maplibre-gl-adapter", () => ({
  TerraDrawMapLibreGLAdapter: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockState.mode = "select";
  mockState.features = [];
  mockState.change = undefined;
  mockState.finish = undefined;
});

function submittedArea() {
  return new FormData(
    screen.getByRole<HTMLFormElement>("form", { name: "Project" }),
  ).get("geofencePolygon");
}

it("restores the saved area and only submits a replacement after drawing is complete", async () => {
  const onAreaLocationChange = jest.fn();
  const { unmount } = render(
    <form aria-label="Project">
      <GeoMap
        initialPolygon={existingArea}
        latvian
        onAreaLocationChange={onAreaLocationChange}
      />
    </form>,
  );

  const drawButton = screen.getByRole("button", { name: "Uzzīmēt teritoriju" });
  await waitFor(() => expect(drawButton).toBeEnabled());
  expect(mockDraw.addFeatures).toHaveBeenCalledTimes(1);
  expect(mockMap.fitBounds).toHaveBeenCalledTimes(1);
  expect(submittedArea()).toBeNull();
  expect(onAreaLocationChange).not.toHaveBeenCalled();

  fireEvent.click(drawButton);
  act(() => {
    mockState.features.push({
      ...feature("new", replacement),
      properties: { mode: "polygon", currentlyDrawing: true },
    });
    mockState.change?.();
  });
  expect(submittedArea()).toBeNull();

  act(() => {
    mockState.features[1] = feature("new", replacement);
    mockState.finish?.("new", { action: "draw", mode: "polygon" });
  });
  expect(submittedArea()).toBe(JSON.stringify(replacement));
  expect(mockDraw.removeFeatures).toHaveBeenCalledWith(["original"]);
  expect(onAreaLocationChange).toHaveBeenLastCalledWith({
    latitude: 56.97,
    longitude: 24.12,
  });

  fireEvent.click(screen.getByRole("button", { name: "Labot teritoriju" }));
  expect(mockDraw.selectFeature).toHaveBeenCalledWith("new");
  const edited = replacement.map(({ lat, lng }) => ({ lat, lng: lng + 1 }));
  act(() => {
    mockState.features = [feature("new", edited)];
    mockState.change?.();
  });
  expect(submittedArea()).toBe(JSON.stringify(edited));
  expect(onAreaLocationChange).toHaveBeenLastCalledWith({
    latitude: 56.97,
    longitude: 25.12,
  });

  fireEvent.click(screen.getByRole("button", { name: "Notīrīt teritoriju" }));
  expect(submittedArea()).toBe("");
  expect(mockDraw.clear).toHaveBeenCalledTimes(1);
  unmount();
  expect(mockDraw.stop).toHaveBeenCalledTimes(1);
  expect(mockMap.remove).toHaveBeenCalledTimes(1);
});
