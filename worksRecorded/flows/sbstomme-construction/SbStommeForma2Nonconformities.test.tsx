import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { FORMA2_CHANGED } from "@/flows/default-construction/frontend/forma2-client-refresh";
import type { SbStommeForma2Nonconformity } from "@/flows/sbstomme-construction/forma2-nonconformities";
import { saveSbStommeForma2Nonconformity } from "@/server/actions/sbstomme-forma2-nonconformities";
import { SbStommeForma2 } from "./SbStommeForma2";
import { SbStommeProjectCacheProvider } from "./SbStommeProjectCache";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: jest.fn() }),
}));
jest.mock(
  "@/flows/default-construction/backend/forma2-analytics-actions",
  () => ({}),
);
jest.mock(
  "@/flows/default-construction/frontend/DefaultConstructionForma2Import",
  () => ({ DefaultConstructionForma2Import: () => null }),
);
jest.mock(
  "@/flows/default-construction/frontend/DefaultConstructionForma2TableScroll",
  () => ({
    DefaultConstructionForma2TableScroll: ({
      children,
    }: {
      children: React.ReactNode;
    }) => children,
  }),
);
jest.mock("@/server/actions/sbstomme-forma2-nonconformities", () => ({
  saveSbStommeForma2Nonconformity: jest.fn(),
}));

const existing: SbStommeForma2Nonconformity = {
  id: "ed55c513-a179-4ac8-930e-73b3e853566b",
  revision: 1,
  description: "Bojāti stiprinājumi",
  quantity: 3,
  unit: "gab",
  pricing: { kind: "fixed", amount: 80 },
  createdAt: "2026-12-18T10:00:00.000Z",
  updatedAt: "2026-12-18T10:00:00.000Z",
  createdBy: "manager",
  updatedBy: "manager",
};

let records: SbStommeForma2Nonconformity[];
let canManage: boolean;
const originalFetch = global.fetch;
const fetchResults = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  records = [existing];
  canManage = true;
  global.fetch = fetchResults;
  fetchResults.mockImplementation(async () => ({
    ok: true,
    json: async () => ({
      data: {
        siteName: "MyOrg testa projekts",
        document: null,
        resultRows: [],
        clientCosts: { positions: [], sources: [], allocations: [] },
        nonconformities: records,
      },
      organizationLanguage: "lv",
      readOnly: true,
      canDeleteImport: false,
      canManageNonconformities: canManage,
    }),
  }));
  jest
    .mocked(saveSbStommeForma2Nonconformity)
    .mockImplementation(async ({ siteId: _siteId, revision, ...input }) => {
      const record = { ...existing, ...input, revision: (revision ?? 0) + 1 };
      records = [...records.filter(({ id }) => id !== record.id), record];
      return { record };
    });
});

afterEach(() => {
  global.fetch = originalFetch;
});

function renderForma2(role?: "foreman" | "project_manager") {
  return render(
    <SbStommeProjectCacheProvider>
      <SbStommeForma2 siteId="myorg-project" role={role} />
    </SbStommeProjectCacheProvider>,
  );
}

it("creates an hourly repair with a measured amount in the foreman's otherwise read-only Forma 2", async () => {
  renderForma2("foreman");
  const heading = await screen.findByRole("heading", { name: "Neatbilstības" });
  expect(screen.getByText("Papildu darbi")).toBeVisible();
  expect(heading).toBeVisible();
  fireEvent.click(
    screen.getByRole("button", { name: "Pievienot neatbilstību" }),
  );
  const dialog = screen.getByRole("dialog");
  const fields = within(dialog);
  fireEvent.change(fields.getByLabelText("Apraksts"), {
    target: { value: "Nepareizi savienojumi" },
  });
  fireEvent.change(fields.getByLabelText("Apjoms"), {
    target: { value: "12,5" },
  });
  fireEvent.change(fields.getByLabelText("Mērvienība"), {
    target: { value: "m2" },
  });
  fireEvent.change(fields.getByLabelText("Izmaksu aprēķins"), {
    target: { value: "hourly" },
  });
  fireEvent.change(fields.getByLabelText("Labošanas stundas"), {
    target: { value: "3,5" },
  });
  fireEvent.change(fields.getByLabelText("Stundas likme (EUR)"), {
    target: { value: "42" },
  });
  expect(fields.getByRole("status")).toHaveTextContent(/147,00\s*€/);
  fireEvent.click(fields.getByRole("button", { name: "Saglabāt" }));
  await waitFor(() =>
    expect(saveSbStommeForma2Nonconformity).toHaveBeenCalledWith({
      siteId: "myorg-project",
      id: expect.any(String),
      description: "Nepareizi savienojumi",
      quantity: 12.5,
      unit: "m2",
      pricing: { kind: "hourly", hours: 3.5, rate: 42 },
    }),
  );
  const table = await screen.findByRole("table", { name: "Neatbilstības" });
  expect(await within(table).findByText("Nepareizi savienojumi")).toBeVisible();
  expect(
    within(screen.getByRole("region", { name: "Neatbilstības" })).getByText(
      /227,00\s*€/,
    ),
  ).toBeVisible();
});

it("edits the existing record and calculates its unit price using the selected measurement", async () => {
  renderForma2("project_manager");
  await screen.findByText(existing.description);
  fireEvent.click(screen.getByRole("button", { name: "Labot neatbilstību" }));
  const fields = within(screen.getByRole("dialog"));
  expect(fields.getByLabelText("Apraksts")).toHaveValue(existing.description);
  expect(fields.getByLabelText("Apjoms")).toHaveValue("3");
  fireEvent.change(fields.getByLabelText("Apjoms"), { target: { value: "4" } });
  fireEvent.change(fields.getByLabelText("Izmaksu aprēķins"), {
    target: { value: "unit" },
  });
  fireEvent.change(fields.getByLabelText("Cena par vienību (EUR)"), {
    target: { value: "35" },
  });
  expect(fields.getByRole("status")).toHaveTextContent(/140,00\s*€/);
  fireEvent.click(fields.getByRole("button", { name: "Saglabāt" }));
  await waitFor(() =>
    expect(saveSbStommeForma2Nonconformity).toHaveBeenCalledWith(
      expect.objectContaining({
        id: existing.id,
        revision: 1,
        quantity: 4,
        pricing: { kind: "unit", rate: 35 },
      }),
    ),
  );
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  const table = screen.getByRole("table", { name: "Neatbilstības" });
  expect(within(table).getAllByText(existing.description)).toHaveLength(1);
  expect(within(table).getByText(/140,00\s*€/)).toBeVisible();
  expect(screen.getAllByText(/140,00\s*€/)).toHaveLength(2);
});

it("allows authorized read-only viewers to see the records without mutation controls", async () => {
  canManage = false;
  renderForma2();
  const table = await screen.findByRole("table", { name: "Neatbilstības" });
  expect(within(table).getByText(existing.description)).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Pievienot neatbilstību" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Labot neatbilstību" }),
  ).not.toBeInTheDocument();
});

it("keeps the editor's original revision if another manager changes the record while the dialog is open", async () => {
  renderForma2("foreman");
  await screen.findByText(existing.description);
  fireEvent.click(screen.getByRole("button", { name: "Labot neatbilstību" }));
  records = [
    { ...existing, description: "Otra vadītāja labojums", revision: 2 },
  ];
  act(() =>
    window.dispatchEvent(
      new CustomEvent(FORMA2_CHANGED, { detail: { siteId: "myorg-project" } }),
    ),
  );
  await waitFor(() =>
    expect(screen.getByText("Otra vadītāja labojums")).toBeInTheDocument(),
  );
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByLabelText("Apraksts")).toHaveValue(existing.description);
  jest
    .mocked(saveSbStommeForma2Nonconformity)
    .mockRejectedValueOnce(new Error("Neatbilstības dati ir mainīti."));
  fireEvent.click(dialog.getByRole("button", { name: "Saglabāt" }));
  await waitFor(() =>
    expect(saveSbStommeForma2Nonconformity).toHaveBeenCalledWith(
      expect.objectContaining({ id: existing.id, revision: 1 }),
    ),
  );
  expect(screen.getByRole("dialog")).toBeVisible();
});

it("shows the empty nonconformities section and its add action independently of the estimate", async () => {
  records = [];
  renderForma2("foreman");
  expect(
    await screen.findByRole("heading", { name: "Neatbilstības" }),
  ).toBeVisible();
  expect(screen.getByText("Neatbilstības vēl nav pievienotas.")).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Pievienot neatbilstību" }),
  ).toBeEnabled();
});
