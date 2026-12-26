import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getWhatsappReminderLogs } from "@/server/actions/settings-actions";
import { WhatsappReminderLogsTable } from "./WhatsappReminderLogsTable";

jest.mock("@/server/actions/settings-actions", () => ({
  getWhatsappReminderLogs: jest.fn(),
}));

const getLogs = jest.mocked(getWhatsappReminderLogs);
const createdAt = "2026-12-24T09:00:00.000Z";
function reminders(from: number, count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `log-${from + index}`,
    targetType: "worker",
    targetName: `Darbinieks ${from + index}`,
    targetId: "worker",
    siteName: null,
    localDate: null,
    timezone: null,
    scheduledHHmm: null,
    source: "scheduled",
    status: "sent",
    reason: null,
    recipientPhoneMasked: null,
    metaMessageId: null,
    metaStatus: null,
    errorMessage: null,
    sentAt: null,
    createdAt,
  }));
}

const initialPage = {
  logs: reminders(1, 20),
  nextCursor: { id: "log-20", createdAt },
};

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: jest.fn(),
  });
});

beforeEach(() => {
  getLogs.mockReset();
});

it("appends older rows and hides Load more on the final page", async () => {
  const user = userEvent.setup();
  getLogs.mockResolvedValueOnce({ logs: reminders(21, 3), nextCursor: null });
  render(
    <WhatsappReminderLogsTable
      orgId="myorg"
      initialPage={initialPage}
      organizationLanguage="lv"
    />,
  );

  expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(
    21,
  );
  expect(getLogs).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Ielādēt vēl" }));

  expect(getLogs).toHaveBeenCalledWith("myorg", {
    cursor: initialPage.nextCursor,
  });
  await screen.findByText("Darbinieks 23");
  expect(screen.getByText("Darbinieks 1")).toBeInTheDocument();
  expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(
    24,
  );
  expect(
    screen.queryByRole("button", { name: "Ielādēt vēl" }),
  ).not.toBeInTheDocument();
});

it("searches the full history with the selected filters and starts on its first page", async () => {
  const user = userEvent.setup();
  getLogs.mockResolvedValueOnce({
    logs: reminders(32, 1).map((log) => ({ ...log, status: "failed" })),
    nextCursor: null,
  });
  render(
    <WhatsappReminderLogsTable
      orgId="myorg"
      initialPage={initialPage}
      organizationLanguage="lv"
    />,
  );

  screen.getByRole("combobox", { name: "Statuss" }).focus();
  await user.keyboard("{Enter}");
  await user.click(screen.getByRole("option", { name: "Neizdevās" }));

  expect(getLogs).toHaveBeenCalledWith("myorg", {
    status: "failed",
    cursor: null,
  });
  await screen.findByText("Darbinieks 32");
  expect(screen.queryByText("Darbinieks 1")).not.toBeInTheDocument();
});

it("keeps the existing rows and lets the user retry a failed page", async () => {
  const user = userEvent.setup();
  getLogs
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ logs: reminders(21, 1), nextCursor: null });
  render(
    <WhatsappReminderLogsTable
      orgId="myorg"
      initialPage={initialPage}
      organizationLanguage="lv"
    />,
  );

  await user.click(screen.getByRole("button", { name: "Ielādēt vēl" }));
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(screen.getByText("Darbinieks 20")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Ielādēt vēl" }));
  await screen.findByText("Darbinieks 21");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(getLogs).toHaveBeenNthCalledWith(2, "myorg", {
    cursor: initialPage.nextCursor,
  });
});
