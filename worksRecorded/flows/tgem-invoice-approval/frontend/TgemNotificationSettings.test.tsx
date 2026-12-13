import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
	DEFAULT_TGEM_NOTIFICATION_SETTINGS,
	type TgemNotificationSettingsData,
} from "@/lib/tgem-invoice-approval/notification-settings";

const mockSave = jest.fn();
const mockRetry = jest.fn();
const mockRefresh = jest.fn();
jest.mock("@/server/actions/tgem-notification-settings-actions", () => ({
	saveTgemNotificationSettings: (...args: unknown[]) => mockSave(...args),
	retryTgemApprovalNotifications: (...args: unknown[]) => mockRetry(...args),
}));
jest.mock("@/components/settings/SettingsRefreshContext", () => ({
	useRefreshSettings: () => mockRefresh,
}));
jest.mock("sonner", () => ({
	toast: { success: jest.fn(), error: jest.fn() },
}));

import { TgemNotificationSettings } from "./TgemNotificationSettings";

describe("TGEM notification organization settings form", () => {
	const data: TgemNotificationSettingsData = {
		organizationId: "org-1",
		settings: DEFAULT_TGEM_NOTIFICATION_SETTINGS,
		revision: 0,
		canManage: true,
		deliveryConfigured: true,
		recipients: [],
		availableRecipients: [],
	};
	beforeEach(() => {
		jest.resetAllMocks();
		mockSave.mockImplementation(async (input) => ({
			ok: true,
			settings: input.settings,
			revision: input.expectedRevision + 1,
		}));
	});
	it("saves the administrator's settings only after Save and keeps the returned revision", async () => {
		render(<TgemNotificationSettings initial={data} language="en" />);
		expect(
			screen.getByRole("button", { name: "Save notifications" }),
		).toBeDisabled();
		fireEvent.click(screen.getByLabelText("Send approval emails"));
		fireEvent.click(screen.getByLabelText("Saturday"));
		fireEvent.change(screen.getByLabelText("Send from"), {
			target: { value: "09:30" },
		});
		expect(mockSave).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Save notifications" }));
		expect(
			await screen.findByText("Notification settings saved."),
		).toBeInTheDocument();
		expect(mockSave).toHaveBeenCalledWith({
			expectedOrganizationId: "org-1",
			settings: {
				...DEFAULT_TGEM_NOTIFICATION_SETTINGS,
				enabled: true,
				weekdays: [1, 2, 3, 4, 5, 6],
				startTime: "09:30",
			},
			expectedRevision: 0,
			recipients: [],
		});
		expect(mockRefresh).toHaveBeenCalled();
		fireEvent.change(screen.getByLabelText("Send until"), {
			target: { value: "17:30" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Save notifications" }));
		await waitFor(() =>
			expect(mockSave).toHaveBeenLastCalledWith(
				expect.objectContaining({ expectedRevision: 1 }),
			),
		);
	});
	it("shows only explicitly added recipients and saves their chosen delivery addresses", async () => {
		render(
			<TgemNotificationSettings
				initial={{
					...data,
					availableRecipients: [
						{
							userId: "user-1",
							name: "Anna Ozola",
							accountEmail: "anna@example.com",
							email: "anna@example.com",
							enabled: false,
						},
					],
				}}
				language="en"
			/>,
		);
		expect(
			screen.queryByLabelText("Notification email: Anna Ozola"),
		).not.toBeInTheDocument();
		fireEvent.change(screen.getByLabelText("User to add"), {
			target: { value: "user-1" },
		});
		expect(
			screen.queryByLabelText("Notification email: Anna Ozola"),
		).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Add recipient" }));
		expect(screen.getByLabelText("Notification email: Anna Ozola")).toHaveValue(
			"anna@example.com",
		);
		expect(
			screen.queryByRole("option", { name: "Anna Ozola" }),
		).not.toBeInTheDocument();
		fireEvent.change(screen.getByLabelText("Notification email: Anna Ozola"), {
			target: { value: "approvals@example.com" },
		});
		expect(mockSave).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Save notifications" }));
		await waitFor(() =>
			expect(mockSave).toHaveBeenCalledWith(
				expect.objectContaining({
					recipients: [
						{ userId: "user-1", enabled: true, email: "approvals@example.com" },
					],
				}),
			),
		);
		expect(
			await screen.findByText("Notification settings saved."),
		).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Use account email" }));
		expect(screen.getByLabelText("Notification email: Anna Ozola")).toHaveValue(
			"anna@example.com",
		);
	});
	it("requires an email address when a recipient is added", () => {
		const { container } = render(
			<TgemNotificationSettings
				initial={{
					...data,
					availableRecipients: [
						{
							userId: "user-1",
							name: "Anna Ozola",
							accountEmail: "anna@example.com",
							email: "",
							enabled: false,
						},
					],
				}}
				language="en"
			/>,
		);
		fireEvent.change(screen.getByLabelText("User to add"), {
			target: { value: "user-1" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Add recipient" }));
		fireEvent.submit(container.querySelector("form") as HTMLFormElement);
		expect(screen.getByRole("alert")).toHaveTextContent(
			"Provide a valid email address",
		);
		expect(mockSave).not.toHaveBeenCalled();
	});
	it("removes a saved recipient only after Save and makes them available to add again", async () => {
		const anna = {
			userId: "user-1",
			name: "Anna Ozola",
			accountEmail: "anna@example.com",
			email: "anna@example.com",
			enabled: true,
		};
		render(
			<TgemNotificationSettings
				initial={{ ...data, recipients: [anna], availableRecipients: [anna] }}
				language="en"
			/>,
		);
		fireEvent.click(
			screen.getByRole("button", { name: "Remove recipient: Anna Ozola" }),
		);
		expect(
			screen.queryByLabelText("Notification email: Anna Ozola"),
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("option", { name: "Anna Ozola" }),
		).toBeInTheDocument();
		expect(mockSave).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Save notifications" }));
		await waitFor(() =>
			expect(mockSave).toHaveBeenCalledWith(
				expect.objectContaining({ recipients: [] }),
			),
		);
	});
	it("hides rate-limit options while retaining the stored sending safeguards", async () => {
		const settings = {
			...data.settings,
			recipientHourlyLimit: 5,
			recipientDailyLimit: 20,
			organizationDailyLimit: 120,
		};
		render(
			<TgemNotificationSettings
				initial={{ ...data, settings }}
				language="en"
			/>,
		);
		expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
		expect(
			screen.queryByText(/per user per|per organization per/i),
		).not.toBeInTheDocument();
		fireEvent.click(screen.getByLabelText("Send approval emails"));
		fireEvent.click(screen.getByRole("button", { name: "Save notifications" }));
		await waitFor(() =>
			expect(mockSave).toHaveBeenCalledWith(
				expect.objectContaining({ settings: { ...settings, enabled: true } }),
			),
		);
	});
	it("hides settings for non-admin members and when administrator permission is lost", () => {
		const { container, rerender } = render(
			<TgemNotificationSettings
				initial={{ ...data, canManage: false }}
				language="en"
			/>,
		);
		expect(container).toBeEmptyDOMElement();
		rerender(<TgemNotificationSettings initial={data} language="en" />);
		expect(screen.getByLabelText("Send approval emails")).toBeEnabled();
		rerender(
			<TgemNotificationSettings
				initial={{ ...data, canManage: false }}
				language="en"
			/>,
		);
		expect(container).toBeEmptyDOMElement();
		expect(
			screen.queryByRole("button", { name: "Save notifications" }),
		).not.toBeInTheDocument();
		expect(mockSave).not.toHaveBeenCalled();
		expect(mockRetry).not.toHaveBeenCalled();
	});
	it("retries queued notifications only from an administrator's saved settings", async () => {
		mockRetry.mockResolvedValue({ ok: true, started: 1, failed: 0 });
		render(
			<TgemNotificationSettings
				initial={{ ...data, settings: { ...data.settings, enabled: true } }}
				language="en"
			/>,
		);
		fireEvent.click(
			screen.getByRole("button", { name: "Retry queued notifications" }),
		);
		await waitFor(() => expect(mockRetry).toHaveBeenCalledWith("org-1"));
	});
	it("validates the time window before calling the server", () => {
		render(<TgemNotificationSettings initial={data} language="en" />);
		fireEvent.change(screen.getByLabelText("Send until"), {
			target: { value: "08:00" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Save notifications" }));
		expect(screen.getByRole("alert")).toHaveTextContent(
			"The end must follow the start",
		);
		expect(mockSave).not.toHaveBeenCalled();
	});
	it("refreshes conflicting settings instead of claiming they were saved", async () => {
		mockSave.mockResolvedValue({ ok: false, error: "conflict" });
		render(<TgemNotificationSettings initial={data} language="en" />);
		fireEvent.click(screen.getByLabelText("Send approval emails"));
		fireEvent.click(screen.getByRole("button", { name: "Save notifications" }));
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Another administrator changed",
		);
		expect(
			screen.queryByText("Notification settings saved."),
		).not.toBeInTheDocument();
		expect(mockRefresh).toHaveBeenCalled();
	});
	it("shows a useful service status without exposing infrastructure variables", () => {
		render(
			<TgemNotificationSettings
				initial={{ ...data, deliveryConfigured: false }}
				language="lv"
			/>,
		);
		expect(
			screen.getByText(/E-pasta sūtīšanas pakalpojums vēl nav sagatavots/),
		).toBeInTheDocument();
		expect(screen.queryByText(/RESEND|CRON_SECRET/)).not.toBeInTheDocument();
	});
});
