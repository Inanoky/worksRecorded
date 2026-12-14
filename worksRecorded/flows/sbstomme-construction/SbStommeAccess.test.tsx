import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  getSbStommeTeam,
  setSbStommeMember,
} from "@/server/actions/sbstomme-access";
import { projectPermissions } from "./permissions";
import { SbStommeAccess } from "./SbStommeAccess";

jest.mock("@/server/actions/sbstomme-access", () => ({
  getSbStommeTeam: jest.fn(),
  setSbStommeMember: jest.fn(),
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
    { id: "worker", name: "Jānis", phone: "+37120000001", approvedAt: null },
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

it("approves a worker, reloads the roster and allows revocation", async () => {
  render(<SbStommeAccess siteId="pilot" />);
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
});

it("protects the current manager and clears the roster on loss of access", async () => {
  render(<SbStommeAccess siteId="pilot" />);
  expect(await screen.findAllByRole("combobox")).toHaveLength(1);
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
