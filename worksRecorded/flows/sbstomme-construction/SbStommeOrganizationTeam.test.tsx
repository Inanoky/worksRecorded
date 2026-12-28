import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import {
	getSbTeamProjects,
	runSbTeamAction,
	saveSbTeamContact,
	saveSbTeamReminder,
} from "@/server/actions/settings-actions";
import { SbStommeOrganizationTeam } from "./SbStommeOrganizationTeam";

const mockRefresh = jest.fn();
jest.mock("@/components/settings/SettingsRefreshContext", () => ({
	useRefreshSettings: () => mockRefresh,
}));
jest.mock("@/server/actions/settings-actions", () => ({
	saveSbTeamContact: jest.fn(),
	saveSbTeamReminder: jest.fn(),
	getSbTeamProjects: jest.fn(),
	runSbTeamAction: jest.fn(),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn() } }));
const defaults = {
	remindersEnabled: false,
	reminderTime: null,
	reminderText: null,
};
const manager = {
	...defaults,
	id: "1",
	role: "site manager",
	firstName: "Anna",
	lastName: "Liepa",
	phone: "+371 2000 0001",
	status: "active",
	email: "anna@example.com",
};
const worker = {
	...defaults,
	id: "1",
	name: "Jānis",
	surname: "Ozols",
	phone: "37120000002",
	role: null,
	whatsappLanguage: "ru",
};
const renderTeam = () =>
	render(
		<SbStommeOrganizationTeam
			users={[
				manager,
				{
					...manager,
					id: "2",
					role: "project manager",
					firstName: "Zane",
					lastName: "Kalna",
					email: "test@example.com",
					status: "pending",
					phone: null,
				},
			]}
			workers={[
				worker,
				{ ...worker, id: "2", name: "Marta", phone: "00 371 2000-0002" },
				{ ...worker, id: "3", name: "Ieva", phone: null },
			]}
			userId={manager.id}
			language="lv"
		/>,
	);
const click = (name: string) =>
	fireEvent.click(screen.getByRole("button", { name }));
function enter(label: string, value: string) {
	fireEvent.change(within(screen.getByRole("dialog")).getByLabelText(label), {
		target: { value },
	});
}
async function actions(person: string) {
	fireEvent.keyDown(
		screen.getByRole("button", { name: `Darbības · ${person}` }),
		{ key: "Enter" },
	);
	return within(await screen.findByRole("menu"));
}
beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(saveSbTeamContact).mockResolvedValue({ ok: true, id: "saved" });
	jest.mocked(saveSbTeamReminder).mockResolvedValue({ ok: true });
});

it("shows one sortable team, finds names, phones and emails and flags both sides of old conflicts", () => {
	renderTeam();
	expect(screen.getAllByRole("table")).toHaveLength(1);
	expect(screen.getAllByRole("row")).toHaveLength(6);
	expect(screen.getAllByText("Dublēts numurs")).toHaveLength(2);
	expect(screen.getAllByText("Nav numura")).toHaveLength(2);
	expect(screen.getByText("Uzaicināts")).toBeVisible();
	click("Vārds, uzvārds");
	expect(screen.getAllByRole("row")[1]).toHaveTextContent("Zane Kalna");
	click("Vārds, uzvārds");
	expect(screen.getAllByRole("row")[1]).toHaveTextContent("Anna Liepa");
	click("Darbinieki (3)");
	expect(screen.getAllByRole("row")).toHaveLength(4);
	expect(screen.queryByText("Anna Liepa")).toBeNull();
	click("Vadītāji (2)");
	fireEvent.change(screen.getByLabelText("Filtrēt pēc lomas"), {
		target: { value: "project manager" },
	});
	expect(screen.getAllByRole("row")).toHaveLength(2);
	click("Visi (5)");
	const search = screen.getByRole("searchbox");
	for (const [q, found] of [
		["janis", "Jānis Ozols"],
		["anna@", "Anna Liepa"],
		["20000001", "Anna Liepa"],
		["+371 2000 0001", "Anna Liepa"],
	]) {
		fireEvent.change(search, { target: { value: q } });
		expect(screen.getAllByRole("row")).toHaveLength(2);
		expect(screen.getByText(found)).toBeVisible();
	}
	fireEvent.change(search, { target: { value: "37120000" } });
	expect(screen.getAllByRole("row")).toHaveLength(4);
	click("Notīrīt filtrus");
	expect(screen.getAllByRole("row")).toHaveLength(6);
});

it("blocks a manager number on a worker and switches the form to invitations without changing any project", async () => {
	renderTeam();
	click("Pievienot");
	const form = within(screen.getByRole("dialog"));
	enter("Vārds", "Maija");
	enter("Uzvārds", "Kaija");
	enter("Tālrunis", "20000001");
	expect(form.getByRole("alert")).toHaveTextContent("Anna Liepa");
	expect(form.getByRole("button", { name: "Pievienot" })).toBeDisabled();
	enter("Loma", "project manager");
	expect(form.queryByLabelText("WhatsApp valoda")).toBeNull();
	enter("E-pasts", "maija@example.com");
	enter("Tālrunis", "0037120000002");
	expect(
		form.getByRole("button", { name: "Nosūtīt uzaicinājumu" }),
	).toBeDisabled();
	enter("Tālrunis", "+371 2000 0004");
	click("Nosūtīt uzaicinājumu");
	await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
	expect(saveSbTeamContact).toHaveBeenCalledWith(
		expect.objectContaining({
			role: "project manager",
			firstName: "Maija",
			phone: "+371 2000 0004",
		}),
		undefined,
		"maija@example.com",
	);
});

it("creates a worker with WhatsApp language, and handles a duplicate discovered by the server", async () => {
	renderTeam();
	jest
		.mocked(saveSbTeamContact)
		.mockResolvedValueOnce({ ok: false, error: "duplicate" });
	click("Pievienot");
	enter("Vārds", "Aija");
	enter("Uzvārds", "Krūmiņa");
	enter("Tālrunis", "+371 2000 0008");
	enter("WhatsApp valoda", "en");
	const form = within(screen.getByRole("dialog"));
	fireEvent.click(form.getByRole("button", { name: "Pievienot" }));
	expect(await form.findByRole("alert")).toHaveTextContent(
		"jau tiek izmantots",
	);
	expect(mockRefresh).not.toHaveBeenCalled();
	expect(saveSbTeamContact).toHaveBeenCalledWith(
		expect.objectContaining({ role: "worker", whatsappLanguage: "en" }),
		undefined,
		undefined,
	);
});

it("keeps an existing duplicate editable without permitting a different conflict", async () => {
	renderTeam();
	click("Jānis Ozols");
	enter("Tālrunis", "37120000001");
	expect(screen.getByRole("button", { name: "Saglabāt" })).toBeDisabled();
	enter("Tālrunis", "+37120000002");
	enter("WhatsApp valoda", "lv");
	click("Saglabāt");
	await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
	expect(saveSbTeamContact).toHaveBeenCalledWith(
		expect.objectContaining({ whatsappLanguage: "lv" }),
		{ kind: "worker", id: "1" },
		undefined,
	);
});

it("links to existing project permissions and keeps manager and worker actions distinct", async () => {
	renderTeam();
	jest
		.mocked(getSbTeamProjects)
		.mockResolvedValue([{ id: "a", name: "Projekts A", assigned: true }]);
	const menu = await actions("Anna Liepa");
	expect(menu.queryByText("Dzēst")).toBeNull();
	fireEvent.click(menu.getByText("Projektu piekļuve"));
	expect(
		await screen.findByRole("link", { name: /Projekts A/ }),
	).toHaveAttribute("href", "/dashboard/sites/a/settings?section=team");
	expect(runSbTeamAction).not.toHaveBeenCalled();
	click("Aizvērt");
	const other = await actions("Marta Ozols");
	expect(other.queryByText("Projektu piekļuve")).toBeNull();
	expect(other.getByText("Nosūtīt atgādinājumu")).toHaveAttribute(
		"aria-disabled",
		"true",
	);
	fireEvent.click(other.getByText("Dzēst"));
	click("Atcelt");
	expect(runSbTeamAction).not.toHaveBeenCalled();
});

it("keeps reminder settings separate from contact edits", async () => {
	renderTeam();
	fireEvent.click(
		(await actions("Anna Liepa")).getByText("Atgādinājumu iestatījumi"),
	);
	fireEvent.click(screen.getByLabelText("Ieslēgt atgādinājumus"));
	enter("Atgādinājuma laiks", "16:45");
	enter("Atgādinājuma teksts", "Pārbaudīt ierakstus");
	click("Saglabāt");
	await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
	expect(saveSbTeamReminder).toHaveBeenCalledWith(
		{ kind: "user", id: "1" },
		{
			remindersEnabled: true,
			reminderTime: "16:45",
			reminderText: "Pārbaudīt ierakstus",
		},
	);
	expect(saveSbTeamContact).not.toHaveBeenCalled();
});

it("does not give a manager a role by default during a phone edit", async () => {
	render(
		<SbStommeOrganizationTeam
			users={[{ ...manager, role: null }]}
			workers={[]}
			userId={manager.id}
			language="lv"
		/>,
	);
	expect(screen.getByRole("cell", { name: "Loma nav norādīta" })).toBeVisible();
	click("Anna Liepa");
	enter("Tālrunis", "+37120000007");
	click("Saglabāt");
	await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
	expect(saveSbTeamContact).toHaveBeenCalledWith(
		expect.objectContaining({ role: "unassigned", phone: "+37120000007" }),
		{ kind: "user", id: manager.id },
		undefined,
	);
});
