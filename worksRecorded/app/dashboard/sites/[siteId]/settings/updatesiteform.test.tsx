import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { updateSiteAction } from "@/server/actions/shared-actions";
import { UpdateSiteForm } from "./updatesiteform";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: jest.fn() }),
}));
jest.mock("@/components/settings/geomap", () => () => null);
jest.mock("@/server/actions/shared-actions", () => ({
  updateSiteAction: jest.fn(),
}));
jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn() },
}));

const site = {
  name: "MyOrg pilots",
  description: "Testa projekts",
  subdirectory: "Testa adrese",
  geofenceMapLink: "https://www.google.com/maps/@56.95,24.1,18z",
};

it("shows the saved project coordinates and submits edited values from settings", async () => {
  jest.mocked(updateSiteAction).mockResolvedValue({ success: true });
  render(
    <UpdateSiteForm
      siteId="pilot"
      site={site}
      parsedPolygon={[]}
      organizationLanguage="lv"
      weatherCoordinates={{ latitude: 56.95, longitude: 24.1 }}
    />,
  );

  const coordinates = screen.getByRole("group", {
    name: "Projekta koordinātas laikapstākļiem",
  });
  expect(coordinates).toHaveAttribute("id", "weather-location");
  expect(within(coordinates).getByLabelText("Platums")).toHaveValue("56.95");
  expect(within(coordinates).getByLabelText("Garums")).toHaveValue("24.1");
  fireEvent.change(within(coordinates).getByLabelText("Platums"), {
    target: { value: "57,01" },
  });
  fireEvent.change(within(coordinates).getByLabelText("Garums"), {
    target: { value: "24.2" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Saglabāt izmaiņas" }));

  await waitFor(() => expect(updateSiteAction).toHaveBeenCalledTimes(1));
  const [submitted] = jest.mocked(updateSiteAction).mock.calls[0];
  expect(Object.fromEntries(submitted)).toMatchObject({
    siteId: "pilot",
    weatherLatitude: "57,01",
    weatherLongitude: "24.2",
  });
});
