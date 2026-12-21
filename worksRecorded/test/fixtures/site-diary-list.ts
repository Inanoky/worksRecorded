import type { ReactNode } from "react";
import SiteDiaryList from "@/components/sitediary/SiteDiaryList";

export const mockGetConfig = jest.fn();
export const mockFilledDays = jest.fn();
export const mockPage = jest.fn();
export const mockMedia = jest.fn();
export const mockExcelRecords = jest.fn();
export const mockConstructionDiary = jest.fn();
export const mockConstructionFilterOptions = jest.fn().mockResolvedValue({ works: [], locations: [] });

jest.mock("@/server/actions/site-diary-actions", () => ({
  getFilledDays: (...args: unknown[]) => mockFilledDays(...args),
  getConfig: (...args: unknown[]) => mockGetConfig(...args),
  getSiteDiaryRecordsPage: (...args: unknown[]) => mockPage(...args),
  getSiteDiaryMediaOnlyDays: (...args: unknown[]) => mockMedia(...args),
  getSitediaryRecordsBySiteIdForExcel: (...args: unknown[]) => mockExcelRecords(...args),
  getConstructionDiarySnapshot: (...args: unknown[]) => mockConstructionDiary(...args),
  getConstructionDiaryFilterOptions: (...args: unknown[]) => mockConstructionFilterOptions(...args),
}));
jest.mock("@/server/actions/pdfBuilderForFrontend", () => ({}));
jest.mock("@/server/actions/fima-diary-collaboration", () => ({}));
jest.mock("@/server/actions/prodev-bis-review", () => ({}));
jest.mock("@/components/projects/WorkspaceActivity", () => ({
  useWorkspaceVisible: () => true,
  useWorkspaceManaged: () => false,
  useWorkspaceProtection: () => undefined,
  WorkspacePortalActivity: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@/components/providers/ProjectOpeningOverlay", () => ({
  ProjectOpeningOverlay: () => null,
}));
jest.mock("@/components/sitediary/useFimaDiaryFilterOptions", () => ({
  useFimaDiaryFilterOptions: () => null,
}));
jest.mock("@/components/sitediary/FimaRecordPanel", () => ({
  FimaRecordPanel: () => null,
}));
jest.mock("@/components/sitediary/FimaDiaryCell", () => ({
  FimaDiaryCell: () => null,
}));
jest.mock("@/components/sitediary/FimaActsRefreshButton", () => ({
  FimaActsRefreshButton: () => null,
}));
jest.mock("@/components/sitediary/FimaInlineCell", () => ({
  FimaInlineCell: () => null,
  isFimaInlineField: () => false,
}));
jest.mock("@/components/sitediary/BeginHours", () => ({
  useBeginHours: () => ({ enabled: false, days: [], diaryDates: [] }),
  BeginHoursCost: () => null,
  BeginHoursImport: () => null,
}));
jest.mock("@/components/sitediary/BeginRecordHours", () => ({
  BeginRecordHours: () => null,
}));
jest.mock("@/flows/default-construction/planner/ConstructionPlanner", () => ({
  useConstructionPlanner: () => ({
    diaryRows: [],
    show: false,
    showAny: false,
    showDay: () => false,
  }),
  PlannerControls: () => null,
}));
jest.mock(
  "@/flows/default-construction/frontend/useDefaultConstructionSiteDiarySummary",
  () => ({
    useDefaultConstructionSiteDiarySummary: () => ({
      panel: null,
      clearSummary: jest.fn(),
    }),
  }),
);
jest.mock("@/flows/default-construction/frontend/DiaryPhotoActions", () => ({
  DiaryPhotoUploadMenuItem: () => null,
  DiaryPhotoUploadProvider: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@/flows/default-construction/frontend/DiaryFeedbackBrain", () => ({
  DiaryFeedbackBrain: () => null,
}));
jest.mock("@/flows/default-construction/frontend/DiarySaveProvider", () => ({
  useDiarySaveQueue: () => ({
    queue: null,
    snapshot: { items: [], revision: 0 },
  }),
}));
jest.mock("@/components/sitediary/SiteDiaryOptionsManager", () => ({
  SiteDiaryOptionsManager: () => null,
}));
jest.mock("@/components/sitediary/OriginalSourceContent", () => ({
  OriginalSourceContent: () => null,
}));
jest.mock("@/components/sitediary/Use-media-querty", () => ({
  useMediaQuery: () => false,
}));
jest.mock("sonner", () => ({
  toast: { error: jest.fn(), success: jest.fn() },
}));

beforeAll(() => {
  Object.defineProperty(globalThis, "ResizeObserver", {
    configurable: true,
    value: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: () => undefined,
  });
});

export { SiteDiaryList };
