import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import {
	createOrganizationWorker,
	updateWorkerOrganizationSettings,
} from "@/server/actions/settings-actions";
import { WorkersSettingsTable } from "./WorkersSettingsTable";

jest.mock("@/components/settings/SettingsRefreshContext", () => ({
	useRefreshSettings: () => jest.fn(),
}));
jest.mock("@/server/actions/settings-actions", () => ({
	createOrganizationWorker: jest.fn(),
	updateWorkerOrganizationSettings: jest.fn(),
	deleteOrganizationWorker: jest.fn(),
	sendManualReminder: jest.fn(),
}));
jest.mock("sonner", () => ({
	toast: { success: jest.fn(), error: jest.fn() },
}));

const worker = {
	id: "worker-1",
	name: "Jānis",
	surname: "Bērziņš",
	role: null,
	phone: "37120000001",
	siteId: null,
	reminderTime: null,
	remindersEnabled: false,
	reminderText: null,
	whatsappLanguage: "ru",
};

beforeEach(() => {
	jest.clearAllMocks();
	jest
		.mocked(createOrganizationWorker)
		.mockResolvedValue({ ok: true, id: "new-worker" });
	jest.mocked(updateWorkerOrganizationSettings).mockResolvedValue({ ok: true });
});

it("chooses a worker's WhatsApp language when creating them in organization settings", async () => {
	render(
		<WorkersSettingsTable
			orgId="myorg"
			workers={[]}
			projects={[]}
			organizationLanguage="lv"
			showWhatsappLanguage
		/>,
	);
	fireEvent.click(screen.getByRole("button", { name: "Pievienot darbinieku" }));
	const dialog = within(screen.getByRole("dialog"));
	fireEvent.change(dialog.getAllByRole("textbox")[0], {
		target: { value: "Anna" },
	});
	fireEvent.change(dialog.getAllByRole("textbox")[1], {
		target: { value: "Testa" },
	});
	const language = dialog.getByLabelText("WhatsApp saziņas valoda");
	expect(language).toHaveValue("lv");
	fireEvent.change(language, { target: { value: "en" } });
	fireEvent.click(dialog.getByRole("button", { name: "Pievienot darbinieku" }));
	await waitFor(() =>
		expect(createOrganizationWorker).toHaveBeenCalledWith(
			expect.objectContaining({
				organizationId: "myorg",
				name: "Anna",
				surname: "Testa",
				whatsappLanguage: "en",
			}),
		),
	);
});

it("displays and edits the existing worker language in organization settings", async () => {
	render(
		<WorkersSettingsTable
			orgId="myorg"
			workers={[worker]}
			projects={[]}
			organizationLanguage="lv"
			showWhatsappLanguage
		/>,
	);
	const row = within(screen.getByRole("row", { name: /Jānis Bērziņš/ }));
	expect(row.getByText("Русский")).toBeVisible();
	fireEvent.keyDown(row.getByRole("button"), { key: "Enter" });
	fireEvent.click(await screen.findByRole("menuitem", { name: "Rediģēt" }));
	const dialog = within(await screen.findByRole("dialog"));
	const language = dialog.getByLabelText("WhatsApp saziņas valoda");
	expect(language).toHaveValue("ru");
	fireEvent.change(language, { target: { value: "lv" } });
	fireEvent.click(dialog.getByRole("button", { name: "Saglabāt izmaiņas" }));
	await waitFor(() =>
		expect(updateWorkerOrganizationSettings).toHaveBeenCalledWith(
			worker.id,
			expect.objectContaining({ whatsappLanguage: "lv" }),
		),
	);
});

it("keeps the language selector scoped to flows using it", () => {
	render(
		<WorkersSettingsTable
			orgId="ordinary"
			workers={[worker]}
			projects={[]}
			organizationLanguage="lv"
		/>,
	);
	expect(screen.queryByText("Русский")).not.toBeInTheDocument();
	fireEvent.click(screen.getByRole("button", { name: "Pievienot darbinieku" }));
	expect(
		screen.queryByLabelText("WhatsApp saziņas valoda"),
	).not.toBeInTheDocument();
});
