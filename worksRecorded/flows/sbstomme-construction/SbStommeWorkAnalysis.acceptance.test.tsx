import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import constructionConfig from "@/components/sitediary/configs/defaultConfig.json";
import { FORMA2_CHANGED } from "@/flows/default-construction/frontend/forma2-client-refresh";
import {
	approveSbStommeDiaryEntry,
	getSbStommeDiaryEditor,
	saveSbStommeDiaryEntry,
} from "@/server/actions/sbstomme-diary";
import {
	mockConstructionFilterOptions,
	mockGetConfig,
	mockMedia,
	mockPage,
	SiteDiaryList,
} from "@/test/fixtures/site-diary-list";
import { SbStommeProjectCacheProvider } from "./SbStommeProjectCache";

const mockReadAnalysis = jest.fn();
jest.mock("@/server/actions/sbstomme-diary-analysis", () => ({
	getSbStommeDiaryAnalysis: (...args: unknown[]) => mockReadAnalysis(...args),
}));
jest.mock("@/server/actions/sbstomme-diary", () => ({
	approveSbStommeDiaryEntry: jest.fn(),
	getSbStommeDiaryEditor: jest.fn(),
	getSbStommeDiaryHistory: jest.fn(),
	saveSbStommeDiaryEntry: jest.fn(),
}));
jest.mock(
	"@/flows/default-construction/backend/forma2-analytics-actions",
	() => ({}),
);
jest.mock("@/flows/ztc-production/backend/actions", () => ({}));
jest.mock("next/navigation", () => ({
	...jest.requireActual("next/navigation"),
	useRouter: () => ({ refresh: jest.fn() }),
}));

const floors = [
	{ key: "location:1. stāvs", label: "1. stāvs" },
	{ key: "location:2. stāvs", label: "2. stāvs" },
];
const walls = { key: "position:wall-a", label: "1.1 · Paneļu montāža" };
const fix = { key: "position:fix", label: "2.2 · Stiprinājumi" };
const anna = { key: "worker:anna", label: "Anna Testa" };
const janis = { key: "worker:janis", label: "Jānis Testa" };
function record(
	id: string,
	number: number,
	patch: Record<string, unknown> = {},
) {
	return {
		id,
		number,
		date: "2026-12-10",
		floor: floors[0],
		work: walls,
		worker: anna,
		recordedWork: "Paneļu montāža",
		status: "pending",
		revision: `revision-${id}`,
		hours: 1,
		quantity: 1,
		unit: "m2",
		forma2Quantity: 1,
		forma2PositionId: "wall-a",
		costPositionId: "wall-a",
		costOrder: [0, -1],
		actualCost: 25,
		...patch,
	};
}
const all = [
	record("anna", 101, {
		floor: floors[1],
		hours: 4,
		quantity: 8,
		sharedReportedQuantity: 12,
		forma2Quantity: 8,
		actualCost: 100,
	}),
	record("janis", 102, {
		floor: floors[1],
		worker: janis,
		hours: 2,
		quantity: 4,
		sharedReportedQuantity: 12,
		forma2Quantity: 4,
		actualCost: 50,
	}),
	record("fix", 103, {
		floor: floors[1],
		work: fix,
		unit: "gab",
		quantity: 3,
		forma2Quantity: 3,
		forma2PositionId: "fix",
		costPositionId: "fix",
		costOrder: [1, -1],
		hours: 3,
		actualCost: 75,
	}),
	...Array.from({ length: 60 }, (_, i) =>
		record(`first-${i}`, 200 + i, { date: "2026-12-09" }),
	),
];
const snapshot = { records: all, hasForma2: true, canManageTeam: true };

beforeEach(() => {
	jest.clearAllMocks();
	mockGetConfig.mockResolvedValue({
		...constructionConfig,
		Location: {
			...constructionConfig.Location,
			DropDownOptions: { first: "1. stāvs", second: "2. stāvs", wing: "Pagraba zona" },
		},
	});
	mockMedia.mockResolvedValue([]);
	mockConstructionFilterOptions.mockResolvedValue({ works: [], locations: [] });
	mockPage.mockResolvedValue({
		rows: [
			{
				id: "existing",
				Date: "2026-12-10T00:00:00Z",
				Works: "Esošais dienu žurnāls",
			},
		],
		totalCount: 1,
		totalPages: 1,
		page: 1,
	});
	mockReadAnalysis.mockResolvedValue(snapshot);
});

it("searches all project works and locations in Dienas, including older work outside the current page", async () => {
	const user = userEvent.setup();
	const olderWork = "2.15 · Dzelzsbetona paneļu montāža";
	mockConstructionFilterOptions.mockResolvedValue({
		works: ["Betonēšana", olderWork, "Cits darbs"],
		locations: ["1. stāvs", "Pagraba zona"],
	});
	mockPage.mockImplementation(async (_siteId, options) => ({
		rows:
			options.workFilters?.includes(olderWork)
				? [
						{
							id: "older",
							Date: "2026-11-01T00:00:00Z",
							Works: olderWork,
							Location: "First floor",
						},
					]
				: [
						{
							id: "recent",
							Date: "2026-12-10T00:00:00Z",
							Works: "Betonēšana",
							Location: "1. stāvs",
						},
					],
		totalCount: 1,
		totalPages: 1,
		page: 1,
	}));
	render(
		<SiteDiaryList
			siteId="myorg-project"
			sbStommeReview
			sbStommeRole="foreman"
			bisEnabled={false}
			organizationLanguage="lv"
		/>,
	);
	await screen.findByRole("table");
	await waitFor(() =>
		expect(mockConstructionFilterOptions).toHaveBeenCalledWith(
			"myorg-project",
			{ sbStommeReview: true },
		),
	);
	const filters = within(
		screen.getByRole("region", { name: "Žurnāla filtri" }),
	);
	await user.click(
		filters.getByRole("combobox", { name: "Filtrēt pēc darbiem" }),
	);
	const requests = mockPage.mock.calls.length;
	await user.type(
		screen.getByPlaceholderText("Meklēt darbu…"),
		"2.15 panelu montaza",
	);
	const choices = within(screen.getByRole("dialog"));
	const older = await choices.findByRole("button", { name: olderWork });
	expect(
		choices.queryByRole("button", { name: "Betonēšana" }),
	).not.toBeInTheDocument();
	expect(mockPage).toHaveBeenCalledTimes(requests);
	await user.click(older);
	await user.keyboard("{Escape}");
	await waitFor(() =>
		expect(mockPage).toHaveBeenLastCalledWith(
			"myorg-project",
			expect.objectContaining({ workFilters: [olderWork] }),
		),
	);
	await waitFor(() =>
		expect(
			within(screen.getByRole("table")).getByText(olderWork),
		).toBeVisible(),
	);
	await user.click(
		filters.getByRole("combobox", { name: "Filtrēt pēc stāva/lokācijas" }),
	);
	expect(within(screen.getByRole("dialog")).queryByRole("button", { name: "First floor" })).not.toBeInTheDocument();
	await user.type(screen.getByPlaceholderText("Meklēt lokāciju…"), "pagraba");
	await user.click(
		await within(screen.getByRole("dialog")).findByRole("button", {
			name: "Pagraba zona",
		}),
	);
	await user.keyboard("{Escape}");
	await waitFor(() =>
		expect(mockPage).toHaveBeenLastCalledWith(
			"myorg-project",
			expect.objectContaining({
				workFilters: [olderWork],
				floorFilters: ["Pagraba zona"],
			}),
		),
	);
	await user.click(
		filters.getByRole("button", { name: "Noņemt filtru Darbs" }),
	);
	await waitFor(() =>
		expect(mockPage).toHaveBeenLastCalledWith(
			"myorg-project",
			expect.objectContaining({
				workFilters: [],
				floorFilters: ["Pagraba zona"],
			}),
		),
	);
	expect(
		filters.getByRole("button", { name: "Noņemt filtru Stāvs / lokācija" }),
	).toBeVisible();
	await user.click(
		filters.getByRole("button", { name: "Noņemt filtru Stāvs / lokācija" }),
	);
	await user.click(
		filters.getByRole("combobox", { name: "Filtrēt pēc darbiem" }),
	);
	await user.type(
		screen.getByPlaceholderText("Meklēt darbu…"),
		"neatbilstibas",
	);
	await user.click(
		within(screen.getByRole("dialog")).getByRole("button", {
			name: "Neatbilstības",
		}),
	);
	await user.keyboard("{Escape}");
	expect(
		filters.getByRole("combobox", { name: "Neatbilstību statuss" }),
	).toBeVisible();
	await user.click(
		filters.getByRole("button", { name: "Noņemt filtru Darbs" }),
	);
	expect(
		filters.queryByRole("combobox", { name: "Neatbilstību statuss" }),
	).not.toBeInTheDocument();
	expect(mockConstructionFilterOptions).toHaveBeenCalledTimes(1);
});

it("combines multiple works, locations and people in Dienas while keeping identical names distinct", async () => {
	const user = userEvent.setup();
	const current = { key: "worker:00000001", label: "Jānis Bērziņš" };
	const older = { key: "worker:00000002", label: "Jānis Bērziņš" };
	const manager = { key: "user:manager", label: "Anna Testa" };
	mockConstructionFilterOptions.mockResolvedValue({
		works: ["Montāža", "Betonēšana"],
		locations: ["1. stāvs", "2. stāvs"],
		workers: [current, older, manager],
	});
	mockPage.mockImplementation(async (_siteId, options) => {
		const selected = options.sbStommeWorkerFilters?.includes(older.key);
		return {
			rows: selected ? [{
				id: "historical-work",
				Date: "2026-11-01T00:00:00Z",
				Works: "Montāža",
				Location: "2. stāvs",
				createdBy: older.label,
				sbStommePerson: older,
			}] : [{
				id: "current-work",
				Date: "2026-12-10T00:00:00Z",
				Works: "Betonēšana",
				Location: "1. stāvs",
				createdBy: current.label,
				sbStommePerson: current,
			}],
			page: options.page,
			totalCount: selected ? 1 : 60,
			totalPages: selected ? 1 : 2,
		};
	});
	render(<SiteDiaryList siteId="myorg-project" sbStommeReview sbStommeRole="foreman" bisEnabled={false} organizationLanguage="lv" />);
	await screen.findByRole("table");
	await user.click(screen.getAllByRole("link", { name: "2" })[0]);
	await waitFor(() => expect(mockPage).toHaveBeenLastCalledWith("myorg-project", expect.objectContaining({ page: 2 })));
	const filters = within(screen.getByRole("region", { name: "Žurnāla filtri" }));
	await user.click(filters.getByRole("combobox", { name: "Darbinieks" }));
	const peopleSearch = screen.getByPlaceholderText("Meklēt darbinieku…");
	await user.type(peopleSearch, "janis berzins");
	const choices = within(screen.getByRole("dialog"));
	expect(choices.getByRole("button", { name: "Jānis Bērziņš · 00000001" })).toBeVisible();
	expect(choices.queryByRole("button", { name: manager.label })).not.toBeInTheDocument();
	const historicalPerson = choices.getByRole("button", { name: "Jānis Bērziņš · 00000002" });
	await user.click(historicalPerson);
	expect(historicalPerson).toHaveAttribute("aria-pressed", "true");
	expect(choices.getByRole("button", { name: "Jānis Bērziņš · 00000001" })).toHaveAttribute("aria-pressed", "false");
	await user.clear(peopleSearch);
	await user.click(choices.getByRole("button", { name: manager.label }));
	await user.keyboard("{Escape}");
	await waitFor(() => expect(mockPage).toHaveBeenLastCalledWith("myorg-project", expect.objectContaining({ sbStommeWorkerFilters: [older.key, manager.key], page: 1 })));
	await waitFor(() => expect(within(screen.getByRole("table")).getByText("Montāža")).toBeVisible());
	expect(within(screen.getByRole("table")).queryByText("Betonēšana")).not.toBeInTheDocument();
	expect(filters.getByRole("button", { name: "Noņemt filtru Darbinieks" })).toBeVisible();
	await user.click(filters.getByRole("combobox", { name: "Filtrēt pēc stāva/lokācijas" }));
	const locations = within(screen.getByRole("dialog"));
	await user.click(locations.getByRole("button", { name: "2. stāvs" }));
	await user.click(locations.getByRole("button", { name: "1. stāvs" }));
	expect(locations.getByRole("button", { name: "2. stāvs" })).toHaveAttribute("aria-pressed", "true");
	await user.keyboard("{Escape}");
	await user.click(filters.getByRole("combobox", { name: "Filtrēt pēc darbiem" }));
	const works = within(screen.getByRole("dialog"));
	await user.click(works.getByRole("button", { name: "Montāža" }));
	await user.click(works.getByRole("button", { name: "Betonēšana" }));
	expect(works.getByRole("button", { name: "Montāža" })).toHaveAttribute("aria-pressed", "true");
	await user.keyboard("{Escape}");
	await waitFor(() => expect(mockPage).toHaveBeenLastCalledWith("myorg-project", expect.objectContaining({
		sbStommeWorkerFilters: [older.key, manager.key],
		floorFilters: ["2. stāvs", "1. stāvs"],
		workFilters: ["Montāža", "Betonēšana"],
	})));
	await user.click(filters.getByRole("button", { name: "Noņemt filtru Darbinieks" }));
	await waitFor(() => expect(mockPage.mock.lastCall?.[1]).toMatchObject({ floorFilters: ["2. stāvs", "1. stāvs"], sbStommeWorkerFilters: [], page: 1 }));
	expect(filters.getByRole("combobox", { name: "Darbinieks" })).toHaveTextContent("Visi darbinieki");
	await user.click(filters.getByRole("combobox", { name: "Darbinieks" }));
	await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: manager.label }));
	await user.keyboard("{Escape}");
	await waitFor(() => expect(mockPage).toHaveBeenLastCalledWith("myorg-project", expect.objectContaining({ sbStommeWorkerFilters: [manager.key] })));
	await user.click(filters.getByRole("button", { name: "Notīrīt filtrus" }));
	await waitFor(() => expect(mockPage.mock.lastCall?.[1]).toMatchObject({ workFilters: [], floorFilters: [], sbStommeWorkerFilters: [], page: 1 }));
	mockConstructionFilterOptions.mockResolvedValue({
		works: ["Montāža", "Betonēšana"],
		locations: ["1. stāvs", "2. stāvs"],
		workers: [current, older, manager, { key: "worker:new", label: "Jaunais darbinieks" }],
	});
	await user.click(screen.getByRole("button", { name: "Atjaunot ierakstus" }));
	await waitFor(() => expect(mockConstructionFilterOptions).toHaveBeenCalledTimes(2));
	await user.click(filters.getByRole("combobox", { name: "Darbinieks" }));
	expect(await within(screen.getByRole("dialog")).findByRole("button", { name: "Jaunais darbinieks" })).toBeVisible();
});

it("shows contextual work choices and counts, supports accent-free search, and keeps removable filters between the analysis views", async () => {
	const user = userEvent.setup();
	render(
		<SiteDiaryList
			siteId="myorg-project"
			sbStommeReview
			sbStommeRole="foreman"
			bisEnabled={false}
			organizationLanguage="lv"
		/>,
	);
	await screen.findByRole("table");
	await user.click(screen.getByRole("tab", { name: "Ieraksti" }));
	await screen.findByRole("table", { name: "Darbu ieraksti" });
	await user.click(screen.getByRole("combobox", { name: "Stāvs / lokācija" }));
	expect(screen.getByRole("button", { name: "Pagraba zona" })).toBeVisible();
	await user.click(await screen.findByRole("button", { name: "1. stāvs" }));
	await user.keyboard("{Escape}");
	await user.click(screen.getByRole("combobox", { name: "Darbs" }));
	const matching = await screen.findByRole("button", { name: walls.label });
	expect(within(matching).getByText("60")).toBeVisible();
	expect(
		screen.queryByRole("button", { name: fix.label }),
	).not.toBeInTheDocument();
	await user.click(
		screen.getByRole("button", {
			name: /Rādīt arī bez atbilstošiem ierakstiem/,
		}),
	);
	expect(
		within(screen.getByRole("button", { name: fix.label })).getByText("0"),
	).toBeVisible();
	await user.click(screen.getByRole("button", { name: fix.label }));
	await user.keyboard("{Escape}");
	await user.click(screen.getByRole("combobox", { name: "Darbs" }));
	const selectedWithoutMatches = screen.getByRole("button", {
		name: fix.label,
	});
	expect(selectedWithoutMatches).toHaveAttribute("aria-pressed", "true");
	expect(within(selectedWithoutMatches).getByText("0")).toBeVisible();
	await user.click(selectedWithoutMatches);
	await user.type(
		screen.getByPlaceholderText("Meklēt darbu vai Forma 2 pozīciju…"),
		"1.1 panelu montaza",
	);
	expect(screen.getByRole("button", { name: walls.label })).toBeVisible();
	expect(
		screen.queryByRole("button", { name: fix.label }),
	).not.toBeInTheDocument();
	await user.click(screen.getByRole("button", { name: walls.label }));
	await user.keyboard("{Escape}");
	await user.click(screen.getByRole("tab", { name: "Analīze" }));
	const active = within(screen.getByRole("group", { name: "Aktīvie filtri" }));
	expect(
		active.getByRole("button", { name: "Noņemt filtru Darbs" }),
	).toBeVisible();
	await user.click(
		active.getByRole("button", { name: "Noņemt filtru Stāvs / lokācija" }),
	);
	const totals = within(
		screen.getByRole("region", { name: "Atlasīto ierakstu kopsavilkums" }),
	);
	expect(totals.getByText("62")).toBeVisible();
	expect(totals.getByText(/1\s?650,00/)).toBeVisible();
	expect(mockReadAnalysis).toHaveBeenCalledTimes(1);
});

it("keeps the complete description of a long work selection available in both views", async () => {
	const user = userEvent.setup();
	const longWork = {
		key: "position:long",
		label: `3.14 · Dzelzsbetona konstrukciju montāža ${"ar stiprinājumu un mezglu papildu apstrādi ".repeat(5)}ABC123456789012345678901234567890`,
	};
	mockReadAnalysis.mockResolvedValue({
		...snapshot,
		records: [
			record("long", 999, { work: longWork, recordedWork: longWork.label }),
		],
	});
	render(
		<SiteDiaryList
			siteId="myorg-project"
			sbStommeReview
			sbStommeRole="foreman"
			bisEnabled={false}
			organizationLanguage="lv"
		/>,
	);
	await screen.findByRole("table");
	await user.click(screen.getByRole("tab", { name: "Ieraksti" }));
	await screen.findByRole("table", { name: "Darbu ieraksti" });
	await user.click(screen.getByRole("combobox", { name: "Darbs" }));
	await user.click(await screen.findByRole("button", { name: longWork.label }));
	await user.keyboard("{Escape}");
	for (const tab of ["Ieraksti", "Analīze"]) {
		await user.click(screen.getByRole("tab", { name: tab }));
		const work = screen.getByRole("combobox", { name: "Darbs" });
		expect(within(work).getByTitle(longWork.label)).toHaveTextContent(
			longWork.label,
		);
		expect(
			screen.getByRole("button", { name: "Noņemt filtru Darbs" }),
		).toHaveAttribute("title", longWork.label);
		expect(
			within(
				screen.getByRole("region", { name: "Atlasīto ierakstu kopsavilkums" }),
			).getByText(/25,00/),
		).toBeVisible();
	}
});

it("offers both SB Stomme views from the actual diary, retains all-record totals through sorting and pagination, and shares filters", async () => {
	const user = userEvent.setup();
	render(
		<SiteDiaryList
			siteId="myorg-project"
			sbStommeReview
			sbStommeRole="foreman"
			bisEnabled={false}
			organizationLanguage="lv"
		/>,
	);
	expect(await screen.findByRole("table")).toBeVisible();
	expect(mockReadAnalysis).not.toHaveBeenCalled();
	await user.click(screen.getByRole("tab", { name: "Ieraksti" }));
	const table = await screen.findByRole("table", { name: "Darbu ieraksti" });
	const totals = () =>
		within(
			screen.getByRole("region", { name: "Atlasīto ierakstu kopsavilkums" }),
		);
	expect(totals().getByText("63")).toBeVisible();
	expect(totals().getByText(/1\s?725,00/)).toBeVisible();
	expect(within(table).getAllByRole("row")).toHaveLength(51);
	await user.click(screen.getByRole("button", { name: "Nākamā lapa" }));
	expect(within(table).getAllByRole("row")).toHaveLength(14);
	expect(totals().getByText(/1\s?725,00/)).toBeVisible();
	await user.click(within(table).getByRole("button", { name: "Stundas" }));
	expect(within(table).getAllByRole("row")[1]).toHaveTextContent("WR-000101");

	async function select(name: string, options: string[]) {
		await user.click(screen.getByRole("combobox", { name }));
		for (const option of options)
			await user.click(await screen.findByRole("button", { name: option }));
		await user.keyboard("{Escape}");
	}
	await select("Stāvs / lokācija", ["2. stāvs"]);
	await select("Darbs", ["1.1 · Paneļu montāža"]);
	await select("Darbinieks", ["Anna Testa", "Jānis Testa"]);
	expect(totals().getByText("2")).toBeVisible();
	expect(totals().getByText(/150,00/)).toBeVisible();
	expect(totals().getByText("12 m²")).toBeVisible();
	expect(within(table).getAllByRole("row")).toHaveLength(3);
	expect(within(table).getAllByText("Kopīgais apjoms 12 m²")).toHaveLength(2);

	await user.click(screen.getByRole("tab", { name: "Analīze" }));
	const analysis = await screen.findByRole("table", { name: "Darbu analīze" });
	expect(totals().getByText(/150,00/)).toBeVisible();
	const floor = within(analysis).getByRole("row", { name: /2\. stāvs/ });
	await user.click(within(floor).getByRole("button", { name: /2\. stāvs/ }));
	const work = within(analysis).getByRole("row", {
		name: /1\.1 · Paneļu montāža/,
	});
	await user.click(
		within(work).getByRole("button", { name: /1\.1 · Paneļu montāža/ }),
	);
	const worker = within(analysis).getByRole("row", { name: /Jānis Testa/ });
	expect(worker).toHaveTextContent("4 m²");
	expect(worker).toHaveTextContent(/50,00/);
	await user.click(
		within(worker).getByRole("button", { name: "Skatīt ierakstus" }),
	);
	const drilled = await screen.findByRole("table", { name: "Darbu ieraksti" });
	expect(within(drilled).getAllByRole("row")).toHaveLength(2);
	expect(within(drilled).getAllByRole("row")[1]).toHaveTextContent("WR-000102");
	expect(totals().getByText(/50,00/)).toBeVisible();
	expect(mockReadAnalysis).toHaveBeenCalledTimes(1);
});

it("lets managers reorder the grouping dimensions and approve the underlying record from Ieraksti", async () => {
	const user = userEvent.setup();
	render(
		<SiteDiaryList
			siteId="myorg-project"
			sbStommeReview
			sbStommeRole="foreman"
			bisEnabled={false}
			organizationLanguage="lv"
		/>,
	);
	await screen.findByRole("table");
	await user.click(screen.getByRole("tab", { name: "Analīze" }));
	const analysis = await screen.findByRole("table", { name: "Darbu analīze" });
	await user.selectOptions(
		screen.getByRole("combobox", { name: "1. grupēšanas līmenis" }),
		"worker",
	);
	expect(
		within(analysis).getByRole("row", { name: /Anna Testa/ }),
	).toBeVisible();
	expect(
		within(analysis).getByRole("row", { name: /Jānis Testa/ }),
	).toBeVisible();
	await user.click(screen.getByRole("tab", { name: "Ieraksti" }));
	const table = await screen.findByRole("table", { name: "Darbu ieraksti" });
	const row = within(table).getByRole("row", { name: /WR-000102/ });
	jest
		.mocked(approveSbStommeDiaryEntry)
		.mockResolvedValue({ ok: true, revision: "approved-revision" });
	mockReadAnalysis.mockResolvedValue({
		...snapshot,
		records: all.map((item) =>
			item.id === "janis"
				? { ...item, status: "approved", revision: "approved-revision" }
				: item,
		),
	});
	fireEvent.keyDown(
		within(row).getByRole("button", { name: "Ieraksta darbības" }),
		{ key: "Enter" },
	);
	fireEvent.click(await screen.findByRole("menuitem", { name: "Apstiprināt" }));
	await waitFor(() =>
		expect(approveSbStommeDiaryEntry).toHaveBeenCalledWith(
			"myorg-project",
			"janis",
			"revision-janis",
		),
	);
	await waitFor(() =>
		expect(within(row).getByText("Apstiprināts")).toBeVisible(),
	);
});

it("creates a manager's entry from the records table and updates both diary views", async () => {
	const user = userEvent.setup();
	const requestId = "02f00dad-bdb1-44d1-b281-86e4c381553c";
	mockReadAnalysis.mockResolvedValue({
		records: [],
		hasForma2: true,
		canManageTeam: true,
	});
	jest.mocked(getSbStommeDiaryEditor).mockResolvedValueOnce({
		works: [
			{
				id: "forma2:wall-a",
				name: "Paneļu montāža",
				label: walls.label,
				unit: "m2",
				kind: "forma2",
				cap: 30,
				position: { documentId: "doc", positionId: "wall-a" },
			},
		],
		locations: [floors[0].label],
		today: "2026-12-10",
		requestId,
		hasWeatherLocation: false,
		entry: null,
	});
	jest.mocked(saveSbStommeDiaryEntry).mockImplementationOnce(async (_siteId, input) => {
		const savedId = input.requestId ?? requestId;
		mockReadAnalysis.mockResolvedValue({
			records: [
				record(savedId, 104, {
					worker: { key: "user:manager", label: "Jānis Vadītājs" },
				}),
			],
			hasForma2: true,
			canManageTeam: true,
		});
		mockPage.mockResolvedValue({
			rows: [
				{
					id: savedId,
					Date: "2026-12-10T00:00:00Z",
					Works: "Paneļu montāža",
					Comments: "Jauns vadītāja darbs",
					sbStommeReview: { status: "pending", revision: "created" },
				},
			],
			totalCount: 1,
			totalPages: 1,
			page: 1,
		});
		return { ok: true, id: savedId };
	});
	render(
		<SbStommeProjectCacheProvider>
			<SiteDiaryList
				siteId="myorg-project"
				sbStommeReview
				sbStommeRole="foreman"
				bisEnabled={false}
				organizationLanguage="lv"
			/>
		</SbStommeProjectCacheProvider>,
	);
	await screen.findByRole("table");
	await user.click(screen.getByRole("tab", { name: "Ieraksti" }));
	const table = within(
		await screen.findByRole("table", { name: "Darbu ieraksti" }),
	);
	expect(getSbStommeDiaryEditor).not.toHaveBeenCalled();
	const filters = screen.getByRole("region", { name: "Žurnāla filtri" });
	const actions = screen.getByRole("group", { name: "Žurnāla darbības" });
	const refresh = within(actions).getByRole("button", {
		name: "Atjaunot ierakstus",
	});
	const create = within(actions).getByRole("button", {
		name: "Jauns ieraksts",
	});
	expect(create.parentElement).toBe(refresh.parentElement);
	expect(actions.nextElementSibling).toBe(filters);
	expect(filters).not.toContainElement(refresh);
	expect(filters).not.toContainElement(create);
	expect(
		screen.getAllByRole("button", { name: "Atjaunot ierakstus" }),
	).toHaveLength(1);
	expect(
		screen.queryByRole("button", { name: "Pievienot papildu darbu" }),
	).not.toBeInTheDocument();
	fireEvent.click(create);
	const editor = within(
		await screen.findByRole("dialog", { name: "Jauns darba ieraksts" }),
	);
	await user.click(await editor.findByRole("combobox", { name: "Darbs" }));
	await user.click(await screen.findByRole("button", { name: walls.label, exact: true }));
	fireEvent.change(editor.getByLabelText("Stundas"), {
		target: { value: "1" },
	});
	fireEvent.change(editor.getByLabelText("Komentāri"), {
		target: { value: "Jauns vadītāja darbs" },
	});
	fireEvent.click(editor.getByRole("button", { name: "Saglabāt" }));
	expect(await table.findByText("Jānis Vadītājs")).toBeVisible();
	expect(table.getByText("Gaida apstiprinājumu")).toBeVisible();
	expect(saveSbStommeDiaryEntry).toHaveBeenCalledWith(
		"myorg-project",
		expect.objectContaining({
			entryId: undefined,
			requestId: expect.any(String),
			workId: "forma2:wall-a",
			minutes: 60,
		}),
	);
	expect(mockReadAnalysis).toHaveBeenCalledTimes(2);
	await user.click(screen.getByRole("tab", { name: "Dienas" }));
	const dailyTable = within(await screen.findByRole("table"));
	expect(await dailyTable.findByText("Jauns vadītāja darbs")).toBeVisible();
});

it("reconciles an edited record without losing the active filter or changing its number", async () => {
	const user = userEvent.setup();
	mockReadAnalysis.mockResolvedValue({
		...snapshot,
		records: all.map((item) =>
			item.id === "fix" ? { ...item, status: "approved" } : item,
		),
	});
	jest.mocked(getSbStommeDiaryEditor).mockResolvedValue({
		works: [],
		locations: [],
		today: "2026-12-10",
		requestId: "02f00dad-bdb1-44d1-b281-86e4c381553c",
		hasWeatherLocation: false,
		entry: {
			date: "2026-12-10",
			workId: "current",
			currentWork: "Stiprinājumi",
			location: "2. stāvs",
			minutes: 180,
			amount: "3",
			unit: "gab",
			comments: "",
			weather: "",
			photoUrls: [],
			revision: "revision-fix",
		},
	});
	jest
		.mocked(saveSbStommeDiaryEntry)
		.mockResolvedValue({ ok: true, id: "fix" });
	render(
		<SiteDiaryList
			siteId="myorg-project"
			sbStommeReview
			sbStommeRole="foreman"
			bisEnabled={false}
			organizationLanguage="lv"
		/>,
	);
	await screen.findByRole("table");
	await user.click(screen.getByRole("tab", { name: "Ieraksti" }));
	const table = await screen.findByRole("table", { name: "Darbu ieraksti" });
	fireEvent.change(screen.getByRole("textbox", { name: "Meklēt ierakstu" }), {
		target: { value: "WR-000103" },
	});
	const row = within(table).getByRole("row", { name: /WR-000103/ });
	expect(within(row).getByText("Apstiprināts")).toBeVisible();
	fireEvent.keyDown(
		within(row).getByRole("button", { name: "Ieraksta darbības" }),
		{ key: "Enter" },
	);
	fireEvent.click(await screen.findByRole("menuitem", { name: "Labot" }));
	const editor = within(
		await screen.findByRole("dialog", { name: "Labot darba ierakstu" }),
	);
	fireEvent.change(await editor.findByLabelText("Apjoms"), {
		target: { value: "2" },
	});
	mockReadAnalysis.mockResolvedValue({
		...snapshot,
		records: all.map((item) =>
			item.id === "fix"
				? {
						...item,
						quantity: 2,
						forma2Quantity: 2,
						actualCost: 50,
						status: "pending",
					}
				: item,
		),
	});
	fireEvent.click(editor.getByRole("button", { name: "Saglabāt" }));
	await waitFor(() =>
		expect(saveSbStommeDiaryEntry).toHaveBeenCalledWith(
			"myorg-project",
			expect.objectContaining({
				entryId: "fix",
				amount: "2",
				revision: "revision-fix",
			}),
		),
	);
	await waitFor(() => expect(within(row).getByText("2 gab")).toBeVisible());
	expect(within(row).getByText("Gaida apstiprinājumu")).toBeVisible();
	expect(within(table).getAllByRole("row")).toHaveLength(2);
	expect(
		within(
			screen.getByRole("region", { name: "Atlasīto ierakstu kopsavilkums" }),
		).getByText(/50,00/),
	).toBeVisible();
});

it("shows costs to a read-only company manager without enabling record editing or approval", async () => {
	const user = userEvent.setup();
	mockReadAnalysis.mockResolvedValue({
		...snapshot,
		canManageTeam: false,
		records: all.map((item) => ({ ...item, revision: null })),
	});
	render(
		<SiteDiaryList
			siteId="myorg-project"
			sbStommeReview
			bisEnabled={false}
			organizationLanguage="lv"
		/>,
	);
	await screen.findByRole("table");
	await user.click(screen.getByRole("tab", { name: "Ieraksti" }));
	const table = await screen.findByRole("table", { name: "Darbu ieraksti" });
	const row = within(table).getByRole("row", { name: /WR-000102/ });
	expect(within(row).getByText(/50,00/)).toBeVisible();
	expect(
		screen.queryByRole("button", { name: "Jauns ieraksts" }),
	).not.toBeInTheDocument();
	fireEvent.keyDown(
		within(row).getByRole("button", { name: "Ieraksta darbības" }),
		{ key: "Enter" },
	);
	const menu = within(await screen.findByRole("menu"));
	expect(
		menu.getByRole("menuitem", { name: "Labojumu vēsture" }),
	).toBeVisible();
	expect(
		menu.queryByRole("menuitem", { name: "Labot" }),
	).not.toBeInTheDocument();
	expect(
		menu.queryByRole("menuitem", { name: "Apstiprināt" }),
	).not.toBeInTheDocument();
});

it("refreshes the selected subset after a Forma 2 change and keeps filters when returning from the daily view", async () => {
	const user = userEvent.setup();
	render(
		<SbStommeProjectCacheProvider>
			<SiteDiaryList
				siteId="myorg-project"
				sbStommeReview
				sbStommeRole="foreman"
				bisEnabled={false}
				organizationLanguage="lv"
			/>
		</SbStommeProjectCacheProvider>,
	);
	await screen.findByRole("table");
	await user.click(screen.getByRole("tab", { name: "Ieraksti" }));
	await screen.findByRole("table", { name: "Darbu ieraksti" });
	fireEvent.change(screen.getByRole("textbox", { name: "Meklēt ierakstu" }), {
		target: { value: "WR-000101" },
	});
	const totals = () =>
		within(
			screen.getByRole("region", { name: "Atlasīto ierakstu kopsavilkums" }),
		);
	expect(totals().getByText(/100,00/)).toBeVisible();
	mockReadAnalysis.mockResolvedValue({
		...snapshot,
		records: all.map((item) =>
			item.id === "anna" ? { ...item, actualCost: 120 } : item,
		),
	});
	await act(async () =>
		window.dispatchEvent(
			new CustomEvent(FORMA2_CHANGED, { detail: { siteId: "myorg-project" } }),
		),
	);
	await waitFor(() => expect(totals().getByText(/120,00/)).toBeVisible());
	await user.click(screen.getByRole("tab", { name: "Dienas" }));
	expect(
		within(await screen.findByRole("table")).getByText("Esošais dienu žurnāls"),
	).toBeVisible();
	await user.click(screen.getByRole("tab", { name: "Analīze" }));
	await screen.findByRole("table", { name: "Darbu analīze" });
	expect(screen.getByRole("textbox", { name: "Meklēt ierakstu" })).toHaveValue(
		"WR-000101",
	);
	expect(totals().getByText(/120,00/)).toBeVisible();
});

it("keeps the normal construction journal without SB Stomme analysis tabs", async () => {
	render(
		<SiteDiaryList
			siteId="ordinary-project"
			bisEnabled={false}
			organizationLanguage="lv"
		/>,
	);
	expect(await screen.findByRole("table")).toBeVisible();
	expect(
		screen.queryByRole("tab", { name: "Ieraksti" }),
	).not.toBeInTheDocument();
	expect(
		screen.queryByRole("tab", { name: "Analīze" }),
	).not.toBeInTheDocument();
	expect(mockReadAnalysis).not.toHaveBeenCalled();
});
