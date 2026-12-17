import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState, useSyncExternalStore } from "react";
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
const steps = [
  { title: "Atvērt A", siteId: "a", tab: "dashboard" },
  { title: "Forma 2 A", siteId: "a", tab: "analytics" },
  { title: "Atpakaļ uz žurnālu A", siteId: "a", tab: "dashboard" },
  { title: "Atvērt B", siteId: "b", tab: "dashboard" },
  { title: "Forma 2 B", siteId: "b", tab: "analytics" },
] as const;

function Navigator({ requests }: { requests: string[] }) {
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
              setDescriptor({
                siteId,
                userId: "manager",
                organizationId: "myorg",
                name: `MyOrg ${siteId.toUpperCase()}`,
                flowModuleKey: "sbstomme-construction",
                sbStommeRole: "project_manager",
              });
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
            {null}
          </RegisterProjectWorkspace>
        )}
      </ProjectWorkspaceViewport>
    </>
  );
}

it("keeps navigation local after project access and loads each requested dataset once", async () => {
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
  let releaseDiary = (_value: ReturnType<typeof snapshot>) => {};
  diary.mockImplementation(async (siteId) => {
    requests.push(`diary ${siteId}`);
    return siteId === "a"
      ? new Promise((resolve) => {
          releaseDiary = resolve;
        })
      : snapshot(siteId);
  });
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
            <Navigator requests={requests} />
          </SbStommeProjectCacheProvider>
        </ProjectWorkspaceProvider>
      </ProjectProvider>,
    );
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Atvērt A" })),
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Ielādē darbu žurnālu",
    );
    expect(screen.getByRole("button", { name: "Komanda" })).toBeVisible();
    await act(async () => releaseDiary(snapshot("a")));
    expect(await screen.findByText("Žurnāls a")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Forma 2 A" }));
    expect(
      await screen.findByRole("heading", { name: "Forma 2 a" }),
    ).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: "Atpakaļ uz žurnālu A" }),
    );
    expect(screen.getByText("Žurnāls a")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Atvērt B" }));
    expect(await screen.findByText("Žurnāls b")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Forma 2 B" }));
    expect(
      await screen.findByRole("heading", { name: "Forma 2 b" }),
    ).toBeVisible();

    expect(requests).toEqual([
      "route /dashboard/sites/a/dashboard",
      "diary a",
      "GET /api/sites/a/sbstomme/forma2",
      "route /dashboard/sites/b/dashboard",
      "diary b",
      "GET /api/sites/b/sbstomme/forma2",
    ]);
    expect(getProjectNavigationRuntimeForSite).not.toHaveBeenCalled();
  } finally {
    global.fetch = originalFetch;
    window.history.replaceState(null, "", initialPath);
  }
});
