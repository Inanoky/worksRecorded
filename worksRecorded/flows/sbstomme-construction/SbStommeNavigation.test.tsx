import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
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
import {
  getSbStommeDeviationPage,
  getSbStommeDeviationRevision,
} from "@/server/actions/sbstomme-deviations";
import { getSbStommeDiary } from "@/server/actions/sbstomme-diary";
import { getSbStommeInspectionPage } from "@/server/actions/sbstomme-inspections";
import { SbStommeProjectCacheProvider } from "./SbStommeProjectCache";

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
  }: {
    siteId: string;
    showRecordIds: boolean;
    sbStommeReview?: boolean;
    sbStommeRole?: WorkspaceDescriptor["sbStommeRole"];
  }) {
    const [filtered, setFiltered] = useState(false);
    return (
      <>
        <h1 data-manager-role={sbStommeRole}>Standarta žurnāls {siteId}</h1>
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
jest.mock("@/server/actions/sbstomme-deviations", () => ({
  getSbStommeDeviationPage: jest.fn(),
  getSbStommeDeviationRevision: jest.fn(),
  resolveSbStommeDeviation: jest.fn(),
  updateSbStommeDeviationSettings: jest.fn(),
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

it("enables WhatsApp reviews when opening the legacy diary link directly", async () => {
  render(await LegacyDiaryPage({ params: Promise.resolve({ siteId: "a" }) }));

  expect(
    screen.getByRole("heading", { name: "Standarta žurnāls a" }),
  ).toHaveAttribute("data-manager-role", "project_manager");
  expect(screen.getByText("WhatsApp apstiprinājumi")).toBeVisible();
  expect(screen.getByRole("link", { name: "Komanda" })).toHaveAttribute(
    "href",
    "/dashboard/sites/a/settings?section=team",
  );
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
      <DashboardProjectNavigation
        availableProjects={projects}
        organizationLanguage="lv"
      />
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
    expect(
      screen.getByRole("link", { name: "SB Stomme žurnāls" }),
    ).toHaveAttribute("href", "/dashboard/sites/a/siteDiary");
    expect(screen.getByRole("link", { name: "Komanda" })).toHaveAttribute(
      "href",
      "/dashboard/sites/a/settings?section=team",
    );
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

it("switches to the report and register shells immediately and restores loaded data without another route request", async () => {
  const requests: string[] = [];
  const people = Promise.withResolvers<ReportPerson[]>();
  jest.mocked(readReportPeople).mockReturnValueOnce(people.promise);
  const deviations =
    Promise.withResolvers<
      Awaited<ReturnType<typeof getSbStommeDeviationPage>>
    >();
  const inspections =
    Promise.withResolvers<
      Awaited<ReturnType<typeof getSbStommeInspectionPage>>
    >();
  jest.mocked(getSbStommeDeviationPage).mockReturnValueOnce(deviations.promise);
  jest.mocked(getSbStommeInspectionPage).mockReturnValue(inspections.promise);
  jest.mocked(getSbStommeDeviationRevision).mockResolvedValue("1:0:1");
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

    clickLink("Novirzes");
    expect(screen.getByRole("heading", { name: "Novirzes" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Atvērtas" })).toBeVisible();
    expect(
      screen.getByRole("status", { name: "Ielādē novirzes…" }),
    ).toBeVisible();
    await act(async () =>
      deviations.resolve({
        projectName: "MyOrg A",
        role: "project_manager",
        count: 1,
        page: 1,
        lastPage: 1,
        revision: "1:0:1",
        site: null,
        reports: [
          {
            id: "dev",
            number: 1,
            createdAt: new Date(),
            description: "Bojāts panelis",
            reportedBy: "Jānis",
            proposedFix: "Labot",
            projectAddress: null,
            estimatedCost: null,
            currency: "SEK",
            resolvedAt: null,
            photos: [],
          },
        ],
      }),
    );
    expect(await screen.findAllByText("Bojāts panelis")).not.toHaveLength(0);

    clickLink("Pieņemšanas kontrole");
    expect(
      screen.getByRole("heading", { name: "Pieņemšanas kontrole" }),
    ).toBeVisible();
    expect(screen.getByLabelText("Pārskata nedēļa")).toBeVisible();
    expect(
      screen.getByRole("status", { name: "Ielādē pieņemšanas kontroli…" }),
    ).toBeVisible();
    await act(async () =>
      inspections.resolve({
        projectName: "MyOrg A",
        role: "project_manager",
        count: 0,
        page: 1,
        lastPage: 1,
        workers: [],
        reports: [],
      }),
    );
    expect(
      await screen.findByText("Šajā nedēļā nav atbilstošu pārbaužu."),
    ).toBeVisible();

    clickLink("Novirzes");
    expect(screen.getByText("Kopā 1")).toBeVisible();
    expect(
      screen.queryByRole("status", { name: "Ielādē novirzes…" }),
    ).not.toBeInTheDocument();
    await waitFor(() =>
      expect(getSbStommeDeviationRevision).toHaveBeenCalledWith("a"),
    );
    expect(getSbStommeDeviationPage).toHaveBeenCalledTimes(1);
    clickLink("Pieņemšanas kontrole");
    expect(
      screen.getByText("Šajā nedēļā nav atbilstošu pārbaužu."),
    ).toBeVisible();
    expect(getSbStommeInspectionPage).toHaveBeenCalledTimes(1);

    jest.mocked(getSbStommeInspectionPage).mockResolvedValueOnce({
      projectName: "MyOrg A",
      role: "project_manager",
      count: 0,
      page: 1,
      lastPage: 1,
      workers: [],
      reports: [],
    });
    clickLink("Apstiprinātas");
    expect(screen.getByRole("link", { name: "Apstiprinātas" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      screen.getByRole("status", { name: "Ielādē pieņemšanas kontroli…" }),
    ).toBeVisible();
    await screen.findByText("Šajā nedēļā nav atbilstošu pārbaužu.");
    expect(getSbStommeInspectionPage).toHaveBeenLastCalledWith(
      "a",
      expect.objectContaining({ status: "approved", page: 1 }),
    );
    clickLink("Atskaites");
    expect(screen.getByRole("checkbox", { name: "Anna Testa" })).toBeChecked();
    expect(readReportPeople).toHaveBeenCalledTimes(1);
    expect(document.title).toBe("WorksRecorded");
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(requests).toEqual(["route /dashboard/sites/a/dashboard"]);
  } finally {
    document.title = initialTitle;
    window.history.replaceState(null, "", initialPath);
  }
});
