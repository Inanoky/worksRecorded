import { act, render, screen, waitFor } from "@testing-library/react";
import { FORMA2_CHANGED } from "@/flows/default-construction/frontend/forma2-client-refresh";
import { DIARY_RECORD_UPDATED } from "@/flows/default-construction/lib/diary-record-updated-event";
import { getSbStommeDiary } from "@/server/actions/sbstomme-diary";
import { SbStommeDiary } from "./SbStommeDiary";
import { SbStommeForma2 } from "./SbStommeForma2";
import { SbStommeProjectCacheProvider } from "./SbStommeProjectCache";

jest.mock("@/server/actions/sbstomme-diary", () => ({
  getSbStommeDiary: jest.fn(),
}));
jest.mock("./SbStommeAccess", () => ({ SbStommeAccess: () => null }));
jest.mock("./SbStommeDiaryEditor", () => ({ SbStommeDiaryEditor: () => null }));
jest.mock("./SbStommeForma2Nonconformities", () => ({
  SbStommeForma2Nonconformities: () => null,
}));
jest.mock("@/flows/default-construction/frontend/DefaultConstructionForma2ContractEditor", () => ({
  DefaultConstructionForma2ContractEditor: () => null,
}));
jest.mock(
  "@/flows/default-construction/frontend/DefaultConstructionForma2View",
  () => ({
    DefaultConstructionForma2View: ({
      data,
    }: {
      data: { siteName: string };
    }) => <h1>{data.siteName}</h1>,
  }),
);

const diary = jest.mocked(getSbStommeDiary);
const originalFetch = global.fetch;
const fetchForma2 = jest.fn();
const at = new Date("2026-12-16T08:00:00Z").getTime();

function journal(projectName: string) {
  return {
    snapshot: { projectName, entries: [], tasks: [] },
    canManageTeam: false,
  };
}

function report(siteName: string) {
  return {
    ok: true,
    json: async () => ({
      data: { siteName, document: null },
      organizationLanguage: "lv",
      readOnly: false,
    }),
  };
}

function reopen(
  view: "diary" | "forma2" | "other",
  siteId = "pilot",
  identity = "owner",
  role?: "foreman" | "project_manager",
) {
  return (
    <SbStommeProjectCacheProvider key={identity}>
      {view === "diary" && <SbStommeDiary siteId={siteId} role={role} />}
      {view === "forma2" && <SbStommeForma2 siteId={siteId} role={role} />}
    </SbStommeProjectCacheProvider>
  );
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(Date, "now").mockReturnValue(at);
  global.fetch = fetchForma2;
  diary.mockImplementation(async (siteId) => journal(`Žurnāls ${siteId}`));
  fetchForma2.mockResolvedValue(report("Testa Forma 2"));
});

afterEach(() => {
  jest.restoreAllMocks();
  global.fetch = originalFetch;
});

it("reopens the journal and empty Forma 2 immediately from the same dashboard session", async () => {
  const app = render(reopen("diary"));
  await screen.findByText("Žurnāls pilot");
  app.rerender(reopen("forma2"));
  await screen.findByRole("heading", { name: "Testa Forma 2" });
  app.rerender(reopen("diary"));
  expect(screen.getByText("Žurnāls pilot")).toBeVisible();
  app.rerender(reopen("forma2"));
  expect(screen.getByRole("heading", { name: "Testa Forma 2" })).toBeVisible();
  expect(diary).toHaveBeenCalledTimes(1);
  expect(fetchForma2).toHaveBeenCalledTimes(1);
});

it("shows the cached journal while one stale refresh is pending and clears it on denial", async () => {
  const app = render(reopen("diary"));
  await screen.findByText("Žurnāls pilot");
  app.rerender(reopen("other"));
  jest.mocked(Date.now).mockReturnValue(at + 31_000);
  let deny = () => {};
  diary.mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        deny = () => reject(new Error("Nav piekļuves projektam."));
      }),
  );
  app.rerender(reopen("diary"));
  expect(screen.getByText("Žurnāls pilot")).toBeVisible();
  await waitFor(() => expect(diary).toHaveBeenCalledTimes(2));
  act(() => window.dispatchEvent(new Event("focus")));
  expect(diary).toHaveBeenCalledTimes(2);
  await act(async () => deny());
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Žurnālu nevar ielādēt",
  );
  expect(screen.queryByText("Žurnāls pilot")).toBeNull();
  app.rerender(reopen("other"));
  app.rerender(reopen("diary"));
  expect(screen.queryByText("Žurnāls pilot")).toBeNull();
  await screen.findByText("Žurnāls pilot");
});

it("refreshes the related snapshot after a successful write even when it was closed", async () => {
  const app = render(reopen("forma2"));
  await screen.findByRole("heading", { name: "Testa Forma 2" });
  app.rerender(reopen("diary"));
  await screen.findByText("Žurnāls pilot");
  fetchForma2.mockResolvedValueOnce(report("Forma 2 pēc labojuma"));
  act(() =>
    window.dispatchEvent(
      new CustomEvent(DIARY_RECORD_UPDATED, { detail: { siteId: "pilot" } }),
    ),
  );
  expect(fetchForma2).toHaveBeenCalledTimes(1);
  app.rerender(reopen("forma2"));
  expect(screen.getByRole("heading", { name: "Testa Forma 2" })).toBeVisible();
  await screen.findByRole("heading", { name: "Forma 2 pēc labojuma" });
  diary.mockResolvedValueOnce(journal("Žurnāls pēc importa"));
  act(() =>
    window.dispatchEvent(
      new CustomEvent(FORMA2_CHANGED, { detail: { siteId: "pilot" } }),
    ),
  );
  app.rerender(reopen("diary"));
  await screen.findByText("Žurnāls pēc importa");
});

it("isolates cached snapshots by site and dashboard identity", async () => {
  const app = render(reopen("diary"));
  await screen.findByText("Žurnāls pilot");
  app.rerender(reopen("diary", "sibling"));
  expect(screen.queryByText("Žurnāls pilot")).toBeNull();
  await screen.findByText("Žurnāls sibling");
  app.rerender(reopen("diary", "pilot"));
  expect(screen.getByText("Žurnāls pilot")).toBeVisible();
  expect(diary).toHaveBeenCalledTimes(2);
  app.rerender(reopen("diary", "pilot", "foreman"));
  expect(screen.queryByText("Žurnāls pilot")).toBeNull();
  await screen.findByText("Žurnāls pilot");
  expect(diary).toHaveBeenCalledTimes(3);
});

it("loads a fresh Forma 2 snapshot after a project role change", async () => {
  const app = render(reopen("forma2", "pilot", "manager", "project_manager"));
  await screen.findByRole("heading", { name: "Testa Forma 2" });
  fetchForma2.mockResolvedValueOnce(report("Forma 2 darba vadītājam"));
  app.rerender(reopen("forma2", "pilot", "manager", "foreman"));
  expect(screen.queryByRole("heading", { name: "Testa Forma 2" })).toBeNull();
  await screen.findByRole("heading", { name: "Forma 2 darba vadītājam" });
  expect(fetchForma2).toHaveBeenCalledTimes(2);
});

it("discards a delayed Forma 2 response that started before the import", async () => {
  let release = (_response: ReturnType<typeof report>) => {};
  fetchForma2.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  render(reopen("forma2"));
  await waitFor(() => expect(fetchForma2).toHaveBeenCalledTimes(1));
  fetchForma2.mockResolvedValueOnce(report("Jaunā tāme"));
  act(() =>
    window.dispatchEvent(
      new CustomEvent(FORMA2_CHANGED, { detail: { siteId: "pilot" } }),
    ),
  );
  expect(
    await screen.findByRole("heading", { name: "Jaunā tāme" }),
  ).toBeVisible();
  await act(async () => release(report("Vecā tāme")));
  expect(screen.queryByRole("heading", { name: "Vecā tāme" })).toBeNull();
  expect(screen.getByRole("heading", { name: "Jaunā tāme" })).toBeVisible();
});
