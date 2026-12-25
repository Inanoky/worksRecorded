import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { WorkspaceView } from "@/components/projects/WorkspaceActivity";
import {
  getSbStommeTeam,
  setSbStommeMember,
} from "@/server/actions/sbstomme-access";
import { setSbStommeInspectionWorkers } from "@/server/actions/sbstomme-inspections";
import { projectPermissions } from "./permissions";
import { SbStommeAccess } from "./SbStommeAccess";

jest.mock("@/server/actions/sbstomme-access", () => ({
  getSbStommeTeam: jest.fn(),
  setSbStommeMember: jest.fn(),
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
  const worker = team.workers[0];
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
  expect(await screen.findByText("Jānis", { selector: "div" })).toBeVisible();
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
      "Organizācijā vēl nav darbinieku.",
    ),
  ).toBeVisible();
  expect(screen.queryByText("Jānis")).not.toBeInTheDocument();
  expect(getSbStommeTeam).toHaveBeenCalledTimes(2);
});

it("shows the worker's organization-wide access without ordinary project approvals", async () => {
  render(<SbStommeAccess siteId="pilot" />);
  expect(await screen.findByText(/visos organizācijas projektos/i)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Apstiprināt" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Atsaukt piekļuvi" })).not.toBeInTheDocument();
  expect(setSbStommeMember).not.toHaveBeenCalled();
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

it("shows the organization-wide WhatsApp language without a project language editor", async () => {
  jest.mocked(getSbStommeTeam).mockResolvedValueOnce({
    ...team,
    workers: [{ ...team.workers[0], whatsappLanguage: "ru" }],
  });
  render(<SbStommeAccess siteId="pilot" />);
  expect(await screen.findByText(/Русский/)).toBeVisible();
  expect(screen.queryByRole("combobox", { name: /WhatsApp valoda/ })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "organizācijas iestatījumos" })).toHaveAttribute("href", "/dashboard/settings");
  expect(setSbStommeMember).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Apstiprināt" })).not.toBeInTheDocument();
});
