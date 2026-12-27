import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { SbStommeReportPhotos } from "./SbStommeReportPhotos";

const photos = Array.from(
  { length: 10 },
  (_, index) => `https://utfs.io/f/photo-${index + 1}`,
);

it.each([
  { value: undefined },
  { value: null },
  { value: [] },
  { value: ["", "javascript:alert(1)"] },
])(
  "provides no photo control when there are no usable attachments ($value)",
  ({ value }) => {
    render(<SbStommeReportPhotos photos={value} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
  },
);

it("opens a single attachment in the English diary without unnecessary navigation", () => {
  render(
    <SbStommeReportPhotos
      photos={[photos[0]]}
      author="Anna Testa"
      compact
      language="en"
    />,
  );
  expect(screen.queryByRole("img")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "1 photo" }));
  const viewer = within(screen.getByRole("dialog", { name: "Report photos" }));
  expect(viewer.getByRole("img")).toHaveAttribute("src", photos[0]);
  expect(viewer.getByText("Report submitted by Anna Testa")).toBeVisible();
  expect(viewer.queryByRole("button", { name: "Next photo" })).toBeNull();
  expect(viewer.getByRole("button", { name: "Zoom in" })).toBeEnabled();
});

it("browses all ten images and resets wheel zoom on image changes and reopening", async () => {
  render(<SbStommeReportPhotos photos={photos} />);
  expect(screen.queryByRole("dialog")).toBeNull();
  const previews = within(screen.getByRole("list", { name: "Ziņojuma foto" }));
  expect(previews.getAllByAltText("")).toHaveLength(10);
  for (const [index, url] of photos.entries()) {
    const preview = within(
      previews.getByRole("button", { name: `Foto ${index + 1}` }),
    ).getByAltText("");
    expect(preview).toHaveAttribute("loading", "lazy");
    expect(preview.getAttribute("src")).toContain(
      `/_next/image?url=${encodeURIComponent(url)}&w=`,
    );
  }
  const trigger = previews.getByRole("button", { name: "Foto 9" });
  fireEvent.click(trigger);
  const dialog = screen.getByRole("dialog", { name: "Ziņojuma foto" });
  const viewer = within(dialog);
  expect(viewer.getAllByRole("img")).toHaveLength(1);
  expect(viewer.getByRole("img")).toHaveAttribute("src", photos[8]);
  expect(viewer.getByLabelText("Foto numurs")).toHaveTextContent("9 / 10");
  const viewport = viewer.getByRole("region", {
    name: "Foto tālummaiņas skats",
  });
  const wheel = new WheelEvent("wheel", {
    deltaY: -120,
    bubbles: true,
    cancelable: true,
  });
  fireEvent(viewport, wheel);
  expect(wheel.defaultPrevented).toBe(true);
  expect(viewer.getByLabelText("Tālummaiņa")).toHaveTextContent("125%");

  fireEvent.keyDown(dialog, { key: "ArrowRight" });
  expect(viewer.getByRole("img")).toHaveAttribute("src", photos[9]);
  expect(viewer.getByLabelText("Tālummaiņa")).toHaveTextContent("100%");
  fireEvent.click(viewer.getByRole("button", { name: "Nākamais foto" }));
  expect(viewer.getByRole("img")).toHaveAttribute("src", photos[0]);
  fireEvent.click(viewer.getByRole("button", { name: "Iepriekšējais foto" }));
  expect(viewer.getByRole("img")).toHaveAttribute("src", photos[9]);
  fireEvent.click(viewer.getByRole("button", { name: "Pietuvināt" }));
  expect(viewer.getByLabelText("Tālummaiņa")).toHaveTextContent("150%");

  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(trigger).toHaveFocus());
  expect(previews.getAllByAltText("")).toHaveLength(10);
  fireEvent.click(trigger);
  const reopened = within(screen.getByRole("dialog"));
  expect(reopened.getByRole("img")).toHaveAttribute("src", photos[8]);
  expect(reopened.getByLabelText("Tālummaiņa")).toHaveTextContent("100%");
});

it("keeps older external photos and a labelled control when a preview fails", () => {
  const legacyUrl = "https://example.com/legacy.jpg";
  render(<SbStommeReportPhotos photos={[photos[0], legacyUrl]} />);
  const optimized = within(screen.getByRole("button", { name: "Foto 1" }));
  const legacy = within(screen.getByRole("button", { name: "Foto 2" }));
  expect(legacy.getByAltText("")).toHaveAttribute("src", legacyUrl);

  fireEvent.error(optimized.getByAltText(""));
  expect(optimized.getByAltText("")).toHaveAttribute("src", photos[0]);
  fireEvent.error(optimized.getByAltText(""));
  expect(optimized.queryByAltText("")).not.toBeInTheDocument();
  expect(optimized.getByText("Foto 1")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Foto 1" }));
  expect(within(screen.getByRole("dialog")).getByRole("img")).toHaveAttribute(
    "src",
    photos[0],
  );
});

it("closes a viewer when the selected photo is removed during a report refresh", () => {
  const { rerender } = render(
    <SbStommeReportPhotos photos={photos.slice(0, 3)} />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Foto 2" }));
  rerender(<SbStommeReportPhotos photos={[photos[0], photos[2]]} />);
  expect(screen.queryByRole("dialog")).toBeNull();
  rerender(<SbStommeReportPhotos photos={photos.slice(0, 3)} />);
  expect(screen.queryByRole("dialog")).toBeNull();
});
