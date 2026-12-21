import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { WorkspaceView } from "@/components/projects/WorkspaceActivity";
import {
  getSbStommeTeam,
  setSbStommeMember,
  setSbStommeWorkerLanguage,
} from "@/server/actions/sbstomme-access";
import { setSbStommeInspectionWorkers } from "@/server/actions/sbstomme-inspections";
import { projectPermissions } from "./permissions";
import { SbStommeAccess } from "./SbStommeAccess";
import {
  SbStommeProjectCacheProvider,
  useSbStommeProjectCache,
} from "./SbStommeProjectCache";

jest.mock("@/server/actions/sbstomme-access", () => ({
  getSbStommeTeam: jest.fn(),
  setSbStommeMember: jest.fn(),
  setSbStommeWorkerLanguage: jest.fn(),
}));
jest.mock("@/server/actions/sbstomme-inspections", () => ({
  setSbStommeInspectionWorkers: jest.fn(),
}));

const actor = {
  role: "project_manager",
  userId: "self",
  siteId: "pilot",
} as const;
const team = {
  actor,
  permissions: projectPermissions(actor),
  workers: [
    {
      id: "worker",
      name: "Jānis",
      phone: "+37120000001",
      approvedAt: null,
      whatsappLanguage: "lv" as const,
      canSubmitInspection: false,
    },
  ],
  users: [
    {
      id: "self",
      name: "Anna",
      email: "anna@example.com",
      role: "project_manager" as const,
    },
    { id: "other", name: "Ieva", email: "ieva@example.com", role: null },
  ],
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(getSbStommeTeam).mockResolvedValue(team);
});

it("assigns acceptance inspection workers in the project's team settings", async () => {
  const worker = { ...team.workers[0], approvedAt: new Date() };
  jest.mocked(getSbStommeTeam).mockResolvedValue({ ...team, workers: [worker] });
  jest.mocked(setSbStommeInspectionWorkers).mockImplementationOnce(async () => {
    jest.mocked(getSbStommeTeam).mockResolvedValue({ ...team, workers: [{ ...worker, canSubmitInspection: true }] });
  });
  render(<SbStommeAccess siteId="pilot" inSettings />);
  fireEvent.click(await screen.findByText("Pieņemšanas kontrole (0/2)"));
  fireEvent.change(screen.getByLabelText("1. darbinieks"), { target: { value: worker.id } });
  fireEvent.click(screen.getByRole("button", { name: "Saglabāt norīkojumu" }));
  await waitFor(() => expect(setSbStommeInspectionWorkers).toHaveBeenCalledTimes(1));
  const [siteId, input] = jest.mocked(setSbStommeInspectionWorkers).mock.calls[0];
  expect(siteId).toBe("pilot");
  expect(input.getAll("inspector")).toEqual([worker.id, ""]);
  expect(await screen.findByText("Pieņemšanas kontrole (1/2)")).toBeVisible();
});

it("loads the roster when the retained settings view is opened and refreshes it when revisited", async () => {
  const view = render(
    <WorkspaceView active={false}>
      <SbStommeAccess siteId="pilot" inSettings />
    </WorkspaceView>,
  );
  expect(getSbStommeTeam).not.toHaveBeenCalled();
  view.rerender(
    <WorkspaceView active>
      <SbStommeAccess siteId="pilot" inSettings />
    </WorkspaceView>,
  );
  expect(await screen.findByText("Jānis")).toBeVisible();
  expect(getSbStommeTeam).toHaveBeenCalledTimes(1);
  view.rerender(
    <WorkspaceView active={false}>
      <SbStommeAccess siteId="pilot" inSettings />
    </WorkspaceView>,
  );
  jest.mocked(getSbStommeTeam).mockResolvedValueOnce({ ...team, workers: [] });
  view.rerender(
    <WorkspaceView active>
      <SbStommeAccess siteId="pilot" inSettings />
    </WorkspaceView>,
  );
  expect(
    await screen.findByText(
      "Projektam vēl nav piesaistīts neviens darbinieks.",
    ),
  ).toBeVisible();
  expect(screen.queryByText("Jānis")).not.toBeInTheDocument();
  expect(getSbStommeTeam).toHaveBeenCalledTimes(2);
});

it("approves a worker, reloads the roster and allows revocation", async () => {
  const invalidated = jest.fn();
  const reportPeopleInvalidated = jest.fn();
  function ObserveProjectCaches() {
    const { inspections, reportPeople } = useSbStommeProjectCache();
    useEffect(() => inspections.subscribe(invalidated), [inspections]);
    useEffect(
      () => reportPeople.subscribe(reportPeopleInvalidated),
      [reportPeople],
    );
    return null;
  }
  render(
    <SbStommeProjectCacheProvider>
      <ObserveProjectCaches />
      <SbStommeAccess siteId="pilot" />
    </SbStommeProjectCacheProvider>,
  );
  const button = await screen.findByRole("button", { name: "Apstiprināt" });
  jest.mocked(getSbStommeTeam).mockResolvedValueOnce({
    ...team,
    workers: [{ ...team.workers[0], approvedAt: new Date() }],
  });
  fireEvent.click(button);
  expect(setSbStommeMember).toHaveBeenCalledWith("pilot", {
    kind: "worker",
    id: "worker",
    role: "worker",
  });
  fireEvent.click(
    await screen.findByRole("button", { name: "Atsaukt piekļuvi" }),
  );
  expect(setSbStommeMember).toHaveBeenLastCalledWith("pilot", {
    kind: "worker",
    id: "worker",
    role: null,
  });
  await screen.findByRole("button", { name: "Apstiprināt" });
  expect(invalidated.mock.calls).toEqual([["pilot"], ["pilot"]]);
  expect(reportPeopleInvalidated.mock.calls).toEqual([["pilot"], ["pilot"]]);
});

it("protects the current manager and clears the roster on loss of access", async () => {
  render(<SbStommeAccess siteId="pilot" />);
  expect(
    await screen.findAllByRole("combobox", { name: /Loma projektā/ }),
  ).toHaveLength(1);
  jest.mocked(getSbStommeTeam).mockRejectedValueOnce(new Error("denied"));
  fireEvent.change(screen.getByLabelText("Loma projektā · Ieva"), {
    target: { value: "foreman" },
  });
  expect(setSbStommeMember).toHaveBeenCalledWith("pilot", {
    kind: "user",
    id: "other",
    role: "foreman",
  });
  await screen.findByRole("alert");
  await waitFor(() =>
    expect(screen.queryByText("Jānis")).not.toBeInTheDocument(),
  );
});

it("sets the worker's WhatsApp language separately from approval", async () => {
  render(<SbStommeAccess siteId="pilot" />);
  const language = await screen.findByLabelText("WhatsApp valoda · Jānis");
  jest.mocked(getSbStommeTeam).mockResolvedValueOnce({
    ...team,
    workers: [{ ...team.workers[0], whatsappLanguage: "ru" }],
  });
  fireEvent.change(language, { target: { value: "ru" } });
  expect(setSbStommeWorkerLanguage).toHaveBeenCalledWith(
    "pilot",
    "worker",
    "ru",
  );
  expect(setSbStommeMember).not.toHaveBeenCalled();
  await waitFor(() => expect(language).toHaveValue("ru"));
  expect(
    await screen.findByRole("button", { name: "Apstiprināt" }),
  ).toBeEnabled();
});
