import { act, fireEvent, render, screen } from "@testing-library/react";
import { type ReactNode, useState, useSyncExternalStore } from "react";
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
import { getProjectNavigationRuntimeForSite } from "@/lib/production-flow/runtime-server";
import { getSbStommeDiary } from "@/server/actions/sbstomme-diary";
import { SbStommeProjectCacheProvider } from "./SbStommeProjectCache";

const mockRouter = {
  prefetch: jest.fn(),
  refresh: jest.fn(),
  replace: jest.fn(),
};
const mockSearchParams = new URLSearchParams();
const routeEvent = "test:sb-stomme-route";
const locationPath = () => window.location.pathname;
const subscribeToRoutes = (notify: () => void) => {
  window.addEventListener(routeEvent, notify);
  return () => window.removeEventListener(routeEvent, notify);
};

jest.mock("next/navigation", () => ({
  usePathname: () => useSyncExternalStore(subscribeToRoutes, locationPath),
  useSearchParams: () => mockSearchParams,
  useRouter: () => mockRouter,
}));
jest.mock("next/headers", () => ({ headers: jest.fn() }));
jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("@/components/ai/AiChatLazy", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/client-flows/ClientFlowDashboard", () => ({ ClientFlowDashboard: () => null }));
jest.mock("@/components/joyride/TourRunner", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/projects/workspace-access", () => ({
  getWorkspaceRouteContext: async (siteId: string) => ({
    descriptor: projectDescriptor(siteId),
    organizationLanguage: "lv",
  }),
}));
jest.mock("@/components/sitediary/SiteDiaryList", () => ({
  __esModule: true,
  default: function StandardDiary({ siteId, showRecordIds, sbStommeReview }: { siteId: string; showRecordIds: boolean; sbStommeReview?: boolean }) {
    const [filtered, setFiltered] = useState(false);
    return (
      <>
        <h1>Standarta žurnāls {siteId}</h1>
        <button type="button" aria-pressed={filtered} onClick={() => setFiltered(true)}>
          Atlasīt ierakstus
        </button>
        {showRecordIds && <span>Ieraksta numurs</span>}
        {sbStommeReview && <span>WhatsApp apstiprinājumi</span>}
      </>
    );
  },
}));
jest.mock("@/flows/default-construction/backend/construction-project-bootstrap", () => ({
  readAuthorizedConstructionBootstrap: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/local-preview", () => ({
  getLocalSbStommePreviewHost: jest.fn(),
}));
jest.mock("@/lib/bis/dashboard-status", () => ({ getDashboardBisStatus: jest.fn() }));
jest.mock("@/lib/flows/resolve-flow-module-server", () => ({ resolveFlowModuleKeyForRuntime: jest.fn() }));
jest.mock("@/lib/utils/db", () => ({ prisma: {} }));
jest.mock("@/lib/utils/requireUser", () => ({ requireUser: jest.fn() }));
jest.mock("@/server/actions/shared-actions", () => ({}));
jest.mock("@/server/onboarding/send-first-project-welcome-template", () => ({
  sendFirstProjectWelcomeTemplateForUserIfNeeded: jest.fn(),
}));
jest.mock("@/server/actions/sbstomme-diary", () => ({
  getSbStommeDiary: jest.fn(),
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
    sbStommeRole: siteId === "read-only" ? undefined : "project_manager",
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

  expect(screen.getByRole("heading", { name: "Standarta žurnāls a" })).toBeVisible();
  expect(screen.getByText("WhatsApp apstiprinājumi")).toBeVisible();
  expect(screen.getByRole("link", { name: "Komanda" })).toHaveAttribute(
    "href", "/dashboard/sites/a/settings?section=team",
  );
});

it("keeps the team link hidden for read-only access to the project diary", async () => {
  render(await LegacyDiaryPage({ params: Promise.resolve({ siteId: "read-only" }) }));
  expect(screen.queryByRole("link", { name: "Komanda" })).not.toBeInTheDocument();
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
    dashboards.set(siteId, await ProjectDashboard({ params: Promise.resolve({ siteId }) }));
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
    expect(await screen.findByRole("heading", { name: "Standarta žurnāls a" })).toBeVisible();
    expect(screen.getByText("Ieraksta numurs")).toBeVisible();
    expect(screen.getByText("WhatsApp apstiprinājumi")).toBeVisible();
    expect(screen.getByRole("link", { name: "SB Stomme žurnāls" })).toHaveAttribute(
      "href",
      "/dashboard/sites/a/siteDiary",
    );
    expect(screen.getByRole("link", { name: "Komanda" })).toHaveAttribute(
      "href", "/dashboard/sites/a/settings?section=team",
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
    expect(screen.getByRole("heading", { name: "Standarta žurnāls a" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Atlasīt ierakstus" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Atvērt SB Stomme skatu A" }));
    expect(await screen.findByText("Žurnāls a")).toBeVisible();
    expect(screen.getByRole("button", { name: "Komanda" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Atvērt B" }));
    expect(await screen.findByRole("heading", { name: "Standarta žurnāls b" })).toBeVisible();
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
