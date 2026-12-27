import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { RouterContext } from "next/dist/shared/lib/router-context.shared-runtime";
import type { NextRouter } from "next/router";
import { type ReactNode, useMemo, useState, useSyncExternalStore } from "react";
import ProjectDashboard from "@/app/dashboard/sites/[siteId]/dashboard/page";
import LegacyDiaryPage from "@/app/dashboard/sites/[siteId]/legacy-diary/page";
import { DashboardProjectNavigation } from "@/components/dashboard/DashboardItems";
import {
  ProjectWorkspaceProvider,
  ProjectWorkspaceViewport,
  RegisterProjectWorkspace,
} from "@/components/projects/ProjectWorkspaces";
import { useWorkspaceNavigation } from "@/components/projects/WorkspaceNavigation";
import type { WorkspaceDescriptor } from "@/components/projects/workspace-store";
import { ProjectProvider } from "@/components/providers/ProjectProvider";
import { readReportPeople } from "@/flows/sbstomme-construction/internal-report-data";
import type { ReportPerson } from "@/flows/sbstomme-construction/internal-report-query";
import { getProjectNavigationRuntimeForSite } from "@/lib/production-flow/runtime-server";
import { getSbStommeDiary } from "@/server/actions/sbstomme-diary";
import { getSbStommeInspectionPage } from "@/server/actions/sbstomme-inspections";
import { SbStommeProjectCacheProvider } from "./SbStommeProjectCache";
import { SbStommeProjectFrame } from "./SbStommeProjectFrame";

const mockRouter = {
  pathname: "/dashboard",
  asPath: "/dashboard",
  basePath: "",
  back: jest.fn(),
  forward: jest.fn(),
  push: jest.fn(),
  prefetch: jest.fn(),
  refresh: jest.fn(),
  replace: jest.fn(),
};
const routeEvent = "test:sb-stomme-route";
const locationPath = () => window.location.pathname;
const locationSearch = () => window.location.search;
const subscribeToRoutes = (notify: () => void) => {
  window.addEventListener(routeEvent, notify);
  return () => window.removeEventListener(routeEvent, notify);
};

jest.mock("next/navigation", () => ({
  usePathname: () => useSyncExternalStore(subscribeToRoutes, locationPath),
  useSearchParams: () => {
    const search = useSyncExternalStore(subscribeToRoutes, locationSearch);
    return useMemo(() => new URLSearchParams(search), [search]);
  },
  useRouter: () => mockRouter,
}));
jest.mock("next/headers", () => ({ headers: jest.fn() }));
jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("@/components/ai/AiChatLazy", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/components/client-flows/ClientFlowDashboard", () => ({
  ClientFlowDashboard: () => null,
}));
jest.mock("@/components/joyride/TourRunner", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/components/projects/workspace-access", () => ({
  getWorkspaceAccess: async (siteId: string) => projectDescriptor(siteId),
  getWorkspaceRouteContext: async (siteId: string) => ({
    descriptor: projectDescriptor(siteId),
    organizationLanguage: "lv",
  }),
}));
jest.mock("@/flows/sbstomme-construction/internal-report-data", () => ({
  readReportPeople: jest.fn(),
}));
jest.mock("@/components/sitediary/SiteDiaryList", () => ({
  __esModule: true,
  default: function StandardDiary({
    siteId,
    showRecordIds,
    sbStommeReview,
    sbStommeRole,
    initialDeviationStatus,
    initialInspectionStatus,
    initialInspectionWeek,
  }: {
    siteId: string;
    showRecordIds: boolean;
    sbStommeReview?: boolean;
    sbStommeRole?: WorkspaceDescriptor["sbStommeRole"];
    initialDeviationStatus?: string;
    initialInspectionStatus?: string;
    initialInspectionWeek?: string;
  }) {
    const [filtered, setFiltered] = useState(false);
    return (
      <>
        <h1 data-manager-role={sbStommeRole} data-deviation-status={initialDeviationStatus} data-inspection-status={initialInspectionStatus} data-inspection-week={initialInspectionWeek}>Standarta žurnāls {siteId}</h1>
        <button
          type="button"
          aria-pressed={filtered}
          onClick={() => setFiltered(true)}
        >
          Atlasīt ierakstus
        </button>
        {showRecordIds && <span>Ieraksta numurs</span>}
        {sbStommeReview && <span>WhatsApp apstiprinājumi</span>}
      </>
    );
  },
}));
jest.mock(
  "@/flows/default-construction/backend/construction-project-bootstrap",
  () => ({
    readAuthorizedConstructionBootstrap: jest.fn(),
  }),
);
jest.mock("@/flows/sbstomme-construction/local-preview", () => ({
  getLocalSbStommePreviewHost: jest.fn(),
}));
jest.mock("@/lib/bis/dashboard-status", () => ({
  getDashboardBisStatus: jest.fn(),
}));
jest.mock("@/lib/flows/resolve-flow-module-server", () => ({
  resolveFlowModuleKeyForRuntime: jest.fn(),
}));
jest.mock("@/lib/utils/db", () => ({ prisma: {} }));
jest.mock("@/lib/utils/requireUser", () => ({ requireUser: jest.fn() }));
jest.mock("@/server/actions/shared-actions", () => ({}));
jest.mock("@/server/onboarding/send-first-project-welcome-template", () => ({
  sendFirstProjectWelcomeTemplateForUserIfNeeded: jest.fn(),
}));
jest.mock("@/server/actions/sbstomme-diary", () => ({
  getSbStommeDiary: jest.fn(),
}));
jest.mock("@/server/actions/sbstomme-inspections", () => ({
  getSbStommeInspectionPage: jest.fn(),
  reviewSbStommeInspection: jest.fn(),
  setSbStommeInspectionWorkers: jest.fn(),
}));
jest.mock("@/lib/production-flow/runtime-server", () => ({
  getProjectNavigationRuntimeForSite: jest.fn(),
}));
jest.mock("@/components/fima/FimaProjectProvider", () => ({
  FimaProjectContent: jest.fn(),
}));
jest.mock("@/flows/default-construction/frontend/LimeniProjectData", () => ({
  LimeniProjectData: jest.fn(),
}));
jest.mock("@/flows/default-construction/frontend/RetainedLimeniDiary", () => ({
  RetainedLimeniDiary: jest.fn(),
}));
jest.mock("@/flows/default-construction/frontend/RetainedLimeniForma2", () => ({
  RetainedLimeniForma2: jest.fn(),
}));
jest.mock(
  "@/flows/default-construction/frontend/RetainedLimeniProjectSettings",
  () => ({ RetainedLimeniProjectSettings: jest.fn() }),
);
jest.mock("@/flows/default-construction/visual/VisualProjectView", () => ({
  VisualProjectView: jest.fn(),
}));
jest.mock("./SbStommeAccess", () => ({ SbStommeAccess: () => null }));
jest.mock("./SbStommeDiaryEditor", () => ({ SbStommeDiaryEditor: () => null }));
jest.mock("@/server/actions/sbstomme-forma2-nonconformities", () => ({
  saveSbStommeForma2Nonconformity: jest.fn(),
}));
jest.mock("@/flows/default-construction/frontend/DefaultConstructionForma2ContractEditor", () => ({
  DefaultConstructionForma2ContractEditor: () => null,
}));
jest.mock(
  "@/flows/default-construction/frontend/DefaultConstructionForma2View",
  () => ({
    DefaultConstructionForma2View: ({ siteId }: { siteId: string }) => (
      <h1>Forma 2 {siteId}</h1>
    ),
  }),
);

const projects = [
  { id: "a", name: "MyOrg A" },
  { id: "b", name: "MyOrg B" },
];
const siteIds = projects.map(({ id }) => id);
const frameOptions = {
  projectIds: siteIds,
  availableProjects: projects,
  organizationLanguage: "lv",
  canAccessSbStommeOwner: false,
  canAccessAiEvals: false,
  canAccessFlowConfigAdmin: false,
};

it("limits the sidebar to allowed projects, remembers its size and preserves the mounted page", async () => {
  const start = window.location.pathname;
  const go = (path: string) => act(() => {
    window.history.replaceState(null, "", path);
    window.dispatchEvent(new Event(routeEvent));
  });
  const frame = (owner = false) => (
    <RouterContext.Provider value={mockRouter as unknown as NextRouter}>
      <ProjectProvider>
        <ProjectWorkspaceProvider userId="manager" organizationId="myorg" sbStommeProjectIds={siteIds}>
          <SbStommeProjectFrame
            options={{ ...frameOptions, canAccessSbStommeOwner: owner }}
            defaultHeader={<header>Projects overview</header>}
            controls={<button type="button">Profile</button>}
          >
            <main><input aria-label="Draft" /></main>
          </SbStommeProjectFrame>
        </ProjectWorkspaceProvider>
      </ProjectProvider>
    </RouterContext.Provider>
  );
  try {
    go("/dashboard");
    const { rerender, unmount } = render(frame());
    expect(screen.getByText("Projects overview")).toBeVisible();
    go("/dashboard/sites/other/dashboard");
    expect(screen.queryByRole("complementary")).toBeNull();
    go("/dashboard/sites/a/dashboard");
    const draft = screen.getByLabelText("Draft");
    fireEvent.change(draft, { target: { value: "Saved filter" } });
    expect(screen.queryByText("Projects overview")).toBeNull();
    expect(screen.getByRole("button", { name: "Profile" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Darbu žurnāls" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Instrumenti" })).toHaveAttribute("href", "/dashboard/sites/a/tools");
    expect(screen.queryByRole("link", { name: "Kopsavilkums" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Noliktava" })).toBeNull();
    rerender(frame(true));
    expect(screen.getByRole("link", { name: "Kopsavilkums" })).toHaveAttribute("href", "/dashboard/sites/a/owner");
    fireEvent.click(screen.getByRole("button", { name: "Sakļaut izvēlni" }));
    expect(screen.getByRole("link", { name: "Darbu žurnāls" }).textContent).toBe("");
    go("/dashboard/sites/b/analytics");
    const budget = screen.getByRole("link", { name: "Budget" });
    expect(budget).toHaveAttribute("aria-current", "page");
    expect(budget).toHaveAttribute("href", "/dashboard/sites/b/analytics");
    expect(screen.getByLabelText("Draft")).toBe(draft);
    expect(draft).toHaveValue("Saved filter");
    unmount();
    render(frame());
    expect(screen.getByRole("button", { name: "Izvērst izvēlni" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Atvērt projekta izvēlni" }));
    const drawer = within(screen.getByRole("dialog", { name: "Projekta sadaļas" }));
    expect(drawer.getByRole("link", { name: "Budget" })).toHaveTextContent("Budget");
    expect(drawer.getByRole("link", { name: "Atskaites" })).toHaveAttribute("href", "/dashboard/sites/b/reports");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Izvērst izvēlni" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Mainīt projektu" }), { key: "Enter" });
    const search = await screen.findByRole("textbox", { name: "Meklēt projektu" });
    fireEvent.change(search, { target: { value: "myorg a" } });
    expect(screen.getAllByRole("menuitem")).toHaveLength(1);
    expect(screen.getByRole("menuitem", { name: "MyOrg A" })).toHaveAttribute("href", "/dashboard/sites/a/analytics");
  } finally {
    localStorage.removeItem("sb-stomme:sidebar-collapsed");
    window.history.replaceState(null, "", start);
  }
});
function projectDescriptor(siteId: string): WorkspaceDescriptor {
  return {
    siteId,
    userId: "manager",
    organizationId: "myorg",
    name: `MyOrg ${siteId.toUpperCase()}`,
    flowModuleKey: "sbstomme-construction",
    sbStommeRole: siteId === "read-only" ? undefined : siteId === "b" ? "foreman" : "project_manager",
  };
}
const steps = [
  { title: "Atvērt A", siteId: "a", tab: "dashboard" },
  { title: "Forma 2 A", siteId: "a", tab: "analytics" },
  { title: "Atpakaļ uz žurnālu A", siteId: "a", tab: "dashboard" },
  { title: "Atvērt SB Stomme skatu A", siteId: "a", tab: "siteDiary" },
  { title: "Atvērt B", siteId: "b", tab: "dashboard" },
  { title: "Forma 2 B", siteId: "b", tab: "analytics" },
] as const;

it("enables WhatsApp reviews without the team shortcut when opening the legacy diary link directly", async () => {
  render(await LegacyDiaryPage({ params: Promise.resolve({ siteId: "a" }) }));

  expect(
    screen.getByRole("heading", { name: "Standarta žurnāls a" }),
  ).toHaveAttribute("data-manager-role", "project_manager");
  expect(screen.getByText("WhatsApp apstiprinājumi")).toBeVisible();
  expect(screen.queryByRole("link", { name: "Komanda" })).not.toBeInTheDocument();
});

it("keeps the team link hidden for read-only access to the project diary", async () => {
  render(
    await LegacyDiaryPage({ params: Promise.resolve({ siteId: "read-only" }) }),
  );
  expect(
    screen.queryByRole("link", { name: "Komanda" }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Standarta žurnāls read-only" })).not.toHaveAttribute("data-manager-role");
});

it("opens the nonconformity filter in the retained diary from a legacy link", async () => {
  render(await ProjectDashboard({ params: Promise.resolve({ siteId: "a" }), searchParams: Promise.resolve({ neatbilstibas: "open" }) }));
  expect(screen.getByRole("heading", { name: "Standarta žurnāls a" })).toHaveAttribute("data-deviation-status", "open");
});

it("opens the acceptance status and week in the retained diary from a legacy link", async () => {
  render(await ProjectDashboard({
    params: Promise.resolve({ siteId: "a" }),
    searchParams: Promise.resolve({ pienemsanas: "pending", week: "2026-12-17" }),
  }));
  const diary = screen.getByRole("heading", { name: "Standarta žurnāls a" });
  expect(diary).toHaveAttribute("data-inspection-status", "pending");
  expect(diary).toHaveAttribute("data-inspection-week", "2026-12-14");
});

function Navigator({
  requests,
  dashboards,
}: {
  requests: string[];
  dashboards: Map<string, ReactNode>;
}) {
  const workspace = useWorkspaceNavigation();
  const [descriptor, setDescriptor] = useState<WorkspaceDescriptor>();

  return (
    <>
      <SbStommeProjectFrame
        options={frameOptions}
        defaultHeader={<DashboardProjectNavigation availableProjects={projects} organizationLanguage="lv" />}
        controls={null}
      >
      {steps.map(({ title, siteId, tab }) => (
        <button
          key={title}
          type="button"
          onClick={() => {
            const href = `/dashboard/sites/${siteId}/${tab}`;
            if (!workspace?.navigate(href)) {
              requests.push(`route ${href}`);
              window.history.pushState(null, "", href);
              setDescriptor(projectDescriptor(siteId));
            }
            window.dispatchEvent(new Event(routeEvent));
          }}
        >
          {title}
        </button>
      ))}
      <ProjectWorkspaceViewport>
        {descriptor && (
          <RegisterProjectWorkspace descriptor={descriptor}>
            {dashboards.get(descriptor.siteId)}
          </RegisterProjectWorkspace>
        )}
      </ProjectWorkspaceViewport>
      </SbStommeProjectFrame>
    </>
  );
}

it("opens and retains the standard diary as the main view and keeps the SB Stomme review accessible", async () => {
  const requests: string[] = [];
  const originalFetch = global.fetch;
  const diary = jest.mocked(getSbStommeDiary);
  const fetchData = jest.fn(async (url: string) => {
    requests.push(`GET ${url}`);
    return {
      ok: true,
      json: async () => ({ data: { document: null }, readOnly: false }),
    };
  });
  const snapshot = (siteId: string) => ({
    snapshot: { projectName: `Žurnāls ${siteId}`, entries: [], tasks: [] },
    canManageTeam: true,
  });
  diary.mockImplementation(async (siteId) => {
    requests.push(`diary ${siteId}`);
    return snapshot(siteId);
  });
  const dashboards = new Map<string, ReactNode>();
  for (const siteId of siteIds) {
    dashboards.set(
      siteId,
      await ProjectDashboard({ params: Promise.resolve({ siteId }) }),
    );
  }
  global.fetch = fetchData as unknown as typeof fetch;
  const initialPath = window.location.pathname;
  window.history.replaceState(null, "", "/dashboard");
  try {
    render(
      <ProjectProvider>
        <ProjectWorkspaceProvider
          userId="manager"
          organizationId="myorg"
          sbStommeProjectIds={siteIds}
        >
          <SbStommeProjectCacheProvider>
            <Navigator requests={requests} dashboards={dashboards} />
          </SbStommeProjectCacheProvider>
        </ProjectWorkspaceProvider>
      </ProjectProvider>,
    );
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Atvērt A" })),
    );
    expect(
      await screen.findByRole("heading", { name: "Standarta žurnāls a" }),
    ).toHaveAttribute("data-manager-role", "project_manager");
    expect(screen.getByText("Ieraksta numurs")).toBeVisible();
    expect(screen.getByText("WhatsApp apstiprinājumi")).toBeVisible();
    expect(screen.queryByRole("link", { name: "SB Stomme žurnāls" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Komanda" })).not.toBeInTheDocument();
    expect(diary).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Atlasīt ierakstus" }));

    fireEvent.click(screen.getByRole("button", { name: "Forma 2 A" }));
    expect(
      await screen.findByRole("heading", { name: "Forma 2 a" }),
    ).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: "Atpakaļ uz žurnālu A" }),
    );
    expect(
      screen.getByRole("heading", { name: "Standarta žurnāls a" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Atlasīt ierakstus" }),
    ).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(
      screen.getByRole("button", { name: "Atvērt SB Stomme skatu A" }),
    );
    expect(await screen.findByText("Žurnāls a")).toBeVisible();
    expect(screen.getByRole("button", { name: "Komanda" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Atvērt B" }));
    expect(
      await screen.findByRole("heading", { name: "Standarta žurnāls b" }),
    ).toHaveAttribute("data-manager-role", "foreman");
    fireEvent.click(screen.getByRole("button", { name: "Forma 2 B" }));
    expect(
      await screen.findByRole("heading", { name: "Forma 2 b" }),
    ).toBeVisible();

    expect(requests).toEqual([
      "route /dashboard/sites/a/dashboard",
      "GET /api/sites/a/sbstomme/forma2",
      "diary a",
      "route /dashboard/sites/b/dashboard",
      "GET /api/sites/b/sbstomme/forma2",
    ]);
    expect(getProjectNavigationRuntimeForSite).not.toHaveBeenCalled();
  } finally {
    global.fetch = originalFetch;
    window.history.replaceState(null, "", initialPath);
  }
});

it("switches to the report shell immediately and keeps acceptance checks in the main diary", async () => {
  const requests: string[] = [];
  const people = Promise.withResolvers<ReportPerson[]>();
  jest.mocked(readReportPeople).mockReturnValueOnce(people.promise);
  const dashboards = new Map<string, ReactNode>([
    ["a", await ProjectDashboard({ params: Promise.resolve({ siteId: "a" }) })],
  ]);
  const initialPath = window.location.pathname;
  const initialTitle = document.title;
  document.title = "WorksRecorded";
  window.history.replaceState(null, "", "/dashboard");
  try {
    render(
      <RouterContext.Provider value={mockRouter as unknown as NextRouter}>
        <ProjectProvider>
          <ProjectWorkspaceProvider
            userId="manager"
            organizationId="myorg"
            sbStommeProjectIds={siteIds}
          >
            <SbStommeProjectCacheProvider>
              <Navigator requests={requests} dashboards={dashboards} />
            </SbStommeProjectCacheProvider>
          </ProjectWorkspaceProvider>
        </ProjectProvider>
      </RouterContext.Provider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Atvērt A" }));
    await screen.findByRole("heading", { name: "Standarta žurnāls a" });
    expect(screen.queryByRole("link", { name: "Novirzes" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Neatbilstības" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Pieņemšanas kontrole" })).not.toBeInTheDocument();
    const clickLink = (name: string) => {
      act(() => {
        fireEvent.click(screen.getByRole("link", { name }));
        window.dispatchEvent(new Event(routeEvent));
      });
    };

    clickLink("Atskaites");
    expect(window.location.pathname).toBe("/dashboard/sites/a/reports");
    expect(screen.getByRole("heading", { name: "Atskaites" })).toBeVisible();
    expect(screen.getByRole("tab", { name: "Klienta PDF" })).toBeVisible();
    expect(screen.getByLabelText("Pārskata mēnesis")).toBeVisible();
    expect(
      screen.getByRole("status", { name: "Ielādē darbiniekus…" }),
    ).toBeVisible();
    expect(document.title).toBe("WorksRecorded");
    await act(async () =>
      people.resolve([{ key: "worker:a", name: "Anna Testa", kind: "worker" }]),
    );
    expect(
      await screen.findByRole("checkbox", { name: "Anna Testa" }),
    ).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Atvērt A" }));
    expect(await screen.findByRole("heading", { name: "Standarta žurnāls a" })).toBeVisible();
    clickLink("Atskaites");
    expect(screen.getByRole("checkbox", { name: "Anna Testa" })).toBeChecked();
    expect(readReportPeople).toHaveBeenCalledTimes(1);
    expect(getSbStommeInspectionPage).not.toHaveBeenCalled();
    expect(document.title).toBe("WorksRecorded");
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(requests).toEqual(["route /dashboard/sites/a/dashboard"]);
  } finally {
    document.title = initialTitle;
    window.history.replaceState(null, "", initialPath);
  }
});
