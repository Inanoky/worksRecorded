import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import * as XLSX from "xlsx";
import { getProjectNavLinks } from "@/components/dashboard/NavLinks";
import type { ImportTool, InventoryTool, ToolPerson } from "./model";
import { SbStommeToolInventory } from "./SbStommeToolInventory";

jest.mock("xlsx", () => ({
	...jest.requireActual("xlsx"),
	writeFile: jest.fn(),
}));

const originalFetch = global.fetch;
const mockFetch = jest.fn();
const endpoint = "/api/sites/project-a/sbstomme/tools";
const projects = [
	{ id: "project-a", name: "Objekts A" },
	{ id: "project-b", name: "Objekts B" },
];
const baseTool: InventoryTool = {
	id: "d7d2c026-15cc-46de-aebf-0d7b99bca56a",
	revision: 1,
	name: "Urbis",
	manufacturer: "Hilti",
	model: "TE-6",
	serialNumber: "00123",
	purchaseDate: "2026-12",
	warrantyUntil: null,
	owner: "Hilti Fleet",
	responsiblePerson: null,
	responsiblePersonKey: null,
	writtenOffAt: null,
	writtenOffByName: null,
	writeOffReason: null,
	canWriteOff: false,
	locationKind: "project",
	locationSiteId: "project-a",
	locationName: "Objekts A",
	sourceRow: 5,
	sourceSheet: "Instrumenti",
};
const otherTool: InventoryTool = {
	...baseTool,
	id: "cc58416e-668e-4a47-a69a-342fe8381657",
	name: "Lādētājs",
	serialNumber: null,
	owner: null,
	locationKind: "warehouse",
	locationSiteId: null,
	locationName: null,
};
function json(value: unknown) {
	return { ok: true, json: async () => value };
}

beforeEach(() => {
	mockFetch.mockReset();
	jest.mocked(XLSX.writeFile).mockClear();
	global.fetch = mockFetch;
});
afterEach(() => {
	global.fetch = originalFetch;
});

it("adds the tools view beside reports for the SB Stomme project navigation", () => {
	const nav = getProjectNavLinks("lv", { showSbStommeReports: true });
	const reports = nav.findIndex((link) => link.path === "reports");
	expect(nav[reports + 1]).toMatchObject({
		path: "tools",
		name: "Instrumenti",
		priority: "primary",
	});
	expect(getProjectNavLinks("lv").some((link) => link.path === "tools")).toBe(
		false,
	);
});

it("shows the organization list and filters by current project, owner and serial", async () => {
	mockFetch.mockResolvedValueOnce(
		json({ projects, tools: [baseTool, otherTool] }),
	);
	render(<SbStommeToolInventory siteId="project-a" projectName="Objekts A" />);
	expect(await screen.findByRole("button", { name: "Urbis" })).toBeVisible();
	expect(screen.getByRole("button", { name: "Lādētājs" })).toBeVisible();
	expect(
		screen.getByRole("checkbox", { name: "Jāpārbauda dati" }),
	).toBeVisible();
	expect(screen.getByText("Rāda 2 no 2 instrumentiem")).toBeVisible();
	fireEvent.click(screen.getByRole("button", { name: /Šajā objektā/ }));
	expect(screen.queryByRole("button", { name: "Lādētājs" })).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "Notīrīt filtrus" }));
	fireEvent.change(screen.getByLabelText("Īpašnieks"), {
		target: { value: "Hilti Fleet" },
	});
	expect(screen.queryByRole("button", { name: "Lādētājs" })).toBeNull();
	fireEvent.change(screen.getByLabelText("Meklēt instrumentu"), {
		target: { value: "00123" },
	});
	expect(screen.getByRole("button", { name: "Urbis" })).toBeVisible();
});

it("keeps in-field filters and places actions after history for active and written-off tools", async () => {
	const archived = {
		...baseTool,
		name: "Arhīvs",
		id: "archive",
		writtenOffAt: "2026-03-01T10:00:00Z",
	};
	mockFetch.mockResolvedValueOnce(
		json({
			directInventory: true,
			projects,
			tools: [baseTool, otherTool, archived],
		}),
	);
	render(<SbStommeToolInventory siteId="project-a" projectName="Objekts A" />);
	const table = await screen.findByRole("table");
	const scrollArea = screen.getByRole("region", {
		name: "Instrumentu tabulas horizontālā ritināšana",
	});
	expect(scrollArea).toContainElement(table);
	expect(scrollArea.nextElementSibling).toHaveClass("sticky", "bottom-0");
	expect(screen.getByRole("heading", { name: "Instrumenti" })).toBeVisible();
	expect(
		screen.queryByRole("checkbox", { name: "Jāpārbauda dati" }),
	).toBeNull();
	expect(screen.queryByText(/Rāda .* instrumentiem/)).toBeNull();
	expect(
		screen.queryByText(/Organizācijas uzskaite|Kopīgs instrumentu saraksts/),
	).toBeNull();
	for (const label of [
		"Aktīvi instrumenti",
		"Šajā objektā",
		"Noliktavā",
		"Remontā",
	]) {
		expect(screen.queryByText(label)).toBeNull();
	}
	const search = screen.getByRole("textbox", { name: "Meklēt instrumentu" });
	expect(search).toHaveAttribute("placeholder", "Meklēt instrumentu");
	expect(search).toHaveClass("placeholder:text-gray-400");
	for (const name of ["Atrašanās vieta", "Īpašnieks", "Atbildīgā persona"]) {
		const filter = screen.getByRole("combobox", { name });
		expect(filter).toHaveDisplayValue(name);
		expect(filter).toHaveClass("text-gray-400");
	}
	const location = screen.getByRole("combobox", { name: "Atrašanās vieta" });
	fireEvent.change(location, { target: { value: "warehouse" } });
	expect(location).toHaveDisplayValue("Noliktava");
	expect(screen.queryByText(/Rāda .* instrumentiem/)).toBeNull();
	expect(location).not.toHaveClass("text-gray-400");
	expect(within(table).queryByRole("button", { name: "Urbis" })).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "Notīrīt filtrus" }));
	expect(location).toHaveDisplayValue("Atrašanās vieta");
	function expectActionsLast() {
		const [head, ...rows] = within(table).getAllByRole("row");
		expect(head.lastElementChild).toHaveAccessibleName("Darbības");
		expect(head.lastElementChild?.previousElementSibling).toHaveAccessibleName(
			"Vēsture",
		);
		for (const row of rows) {
			expect(row.lastElementChild).toContainElement(
				within(row).getByRole("button", { name: /^Instrumenta darbības —/ }),
			);
			expect(row.lastElementChild?.previousElementSibling).toContainElement(
				within(row).getByRole("button", { name: /^Vēsture —/ }),
			);
			expect(row.children).toHaveLength(head.children.length);
		}
	}
	expectActionsLast();
	fireEvent.click(screen.getByRole("button", { name: "Norakstītie (1)" }));
	expect(within(table).getByText("Arhīvs")).toBeVisible();
	expect(screen.queryByText("Jāpārbauda dati")).toBeNull();
	expect(screen.queryByText(/Rāda .* instrumentiem/)).toBeNull();
	expectActionsLast();
});

it("opens the selected instrument from its row menu and restores focus on close", async () => {
	mockFetch
		.mockResolvedValueOnce(
			json({ directInventory: true, projects, tools: [baseTool, otherTool] }),
		)
		.mockResolvedValueOnce(json({ movements: [], assignments: [] }));
	render(<SbStommeToolInventory siteId="project-a" projectName="Objekts A" />);
	const trigger = await screen.findByRole("button", {
		name: "Instrumenta darbības — Lādētājs",
	});
	expect(screen.queryByRole("button", { name: "Atvērt" })).toBeNull();
	trigger.focus();
	fireEvent.keyDown(trigger, { key: "Enter" });
	fireEvent.click(screen.getByRole("menuitem", { name: "Atvērt" }));
	const dialog = await screen.findByRole("dialog", { name: "Lādētājs" });
	expect(within(dialog).getByLabelText("Instrumenta nosaukums")).toHaveValue(
		"Lādētājs",
	);
	await waitFor(() =>
		expect(mockFetch).toHaveBeenLastCalledWith(
			`${endpoint}?toolId=${otherTool.id}`,
			expect.anything(),
		),
	);
	fireEvent.keyDown(dialog, { key: "Escape" });
	await waitFor(() => expect(trigger).toHaveFocus());
});

it("identifies pending registrations in the manager queue", async () => {
	mockFetch.mockImplementation(async (url) =>
		url === endpoint + "?transferRequests=1"
			? json({
					requests: [
						{
							id: "c9ec7a5a-9ea1-4913-97ac-88c8d92c5ef3",
							status: "pending",
							workerName: "Testa Darbinieks",
							destinationName: "Remonts",
							items: [
								{
									...baseTool,
									fromLocation: "Jauns instruments",
									registration: { manufacturer: "Hilti", model: "TE-6" },
								},
							],
						},
					],
				})
			: json({
					projects,
					tools: [baseTool],
					transferRequestsEnabled: true,
					registrationRequestsEnabled: true,
				}),
	);
	render(<SbStommeToolInventory siteId="project-a" projectName="Objekts A" />);
	fireEvent.click(
		await screen.findByRole("button", { name: "Instrumentu pieprasījumi" }),
	);
	const dialog = within(await screen.findByRole("dialog"));
	expect(await dialog.findByText("Pievienot · Remonts")).toBeVisible();
	expect(dialog.getByText(/Hilti · TE-6 · 00123/)).toBeVisible();
	expect(
		dialog.getByRole("button", { name: "Apstiprināt pievienošanu" }),
	).toBeEnabled();
});

it("shows moved and written-off tools after approval and reloads the inventory", async () => {
	const request = {
		id: "c9ec7a5a-9ea1-4913-97ac-88c8d92c5ef3",
		status: "pending",
		workerName: "Testa Darbinieks",
		destinationName: "Noliktava",
		items: [
			{ ...baseTool, fromLocation: "Objekts A" },
			{ ...otherTool, fromLocation: "Noliktava" },
		],
		submittedAt: "2026-12-23T12:00:00Z",
	};
	const inventory = {
		projects,
		tools: [baseTool],
		transferRequestsEnabled: true,
		registrationRequestsEnabled: true,
	};
	mockFetch.mockImplementation(async (url, init) => {
		if (init?.method === "PATCH") return json({ status: "approved" });
		if (url === `${endpoint}?transferRequests=1`) {
			const approved = mockFetch.mock.calls.some(
				([, options]) => options?.method === "PATCH",
			);
			return json({
				requests: [
					approved
						? {
								...request,
								status: "approved",
								items: [
									{ ...request.items[0], outcome: "moved" },
									{ ...request.items[1], outcome: "written_off" },
								],
							}
						: request,
				],
			});
		}
		return json(inventory);
	});

	render(<SbStommeToolInventory siteId="project-a" projectName="Objekts A" />);
	fireEvent.click(
		await screen.findByRole("button", { name: "Instrumentu pieprasījumi" }),
	);
	const dialog = await screen.findByRole("dialog");
	expect(await within(dialog).findByText("Noliktava")).toBeVisible();
	expect(within(dialog).getByText(/Testa Darbinieks/)).toBeVisible();
	expect(within(dialog).getByText(/Urbis · 00123 · Objekts A/)).toBeVisible();
	fireEvent.click(
		within(dialog).getByRole("button", { name: "Apstiprināt pārvietošanu" }),
	);
	expect(await within(dialog).findByText("Apstiprināts")).toBeVisible();
	expect(
		within(dialog).getByText(
			"Pārvietoti instrumenti: 1 no 2. Norakstīti un izlaisti: 1.",
		),
	).toBeVisible();
	expect(
		within(dialog).getByText("Lādētājs · Noliktava · Izlaists (norakstīts)"),
	).toBeVisible();
	expect(mockFetch).toHaveBeenCalledWith(
		endpoint,
		expect.objectContaining({
			method: "PATCH",
			body: JSON.stringify({
				action: "decide-transfer",
				requestId: request.id,
				decision: "approved",
			}),
		}),
	);
	expect(
		mockFetch.mock.calls.filter(
			([url, init]) => url === endpoint && !init?.method,
		),
	).toHaveLength(2);
});

it("exports only the selected project's instruments and preserves serial numbers as text", async () => {
	mockFetch.mockResolvedValueOnce(
		json({ projects, tools: [baseTool, otherTool] }),
	);
	render(<SbStommeToolInventory siteId="project-a" projectName="Objekts A" />);
	await screen.findByRole("button", { name: "Urbis" });
	fireEvent.click(screen.getByRole("button", { name: /Šajā objektā/ }));
	fireEvent.click(screen.getByRole("button", { name: "Eksportēt Excel" }));
	await waitFor(() => expect(XLSX.writeFile).toHaveBeenCalledTimes(1));
	const workbook = jest.mocked(XLSX.writeFile).mock.calls[0][0];
	const sheet = workbook.Sheets.Instrumenti;
	expect(XLSX.utils.sheet_to_json(sheet)).toEqual([
		expect.objectContaining({
			"Instrumenta nosaukums": "Urbis",
			"Sērijas nr.": "00123",
			"Atrašanās vieta": "Objekts A",
		}),
	]);
});

it("sorts the full filtered inventory in both directions and keeps selection actions below the header", async () => {
	const tools = [
		{
			...baseTool,
			serialNumber: "10",
			name: "Urbis 10",
			historyCount: 1,
			photoUpdatedAt: "2026-01-01",
		},
		{ ...otherTool, serialNumber: "2", name: "Urbis 2", historyCount: 3 },
	];
	mockFetch.mockResolvedValueOnce(
		json({
			directInventory: true,
			transferRequestsEnabled: true,
			projects,
			tools,
		}),
	);
	render(<SbStommeToolInventory siteId="project-a" projectName="Objekts A" />);
	const table = await screen.findByRole("table");
	expect(screen.queryByRole("button", { name: /pieprasījumi/i })).toBeNull();
	const cells = within(table).getAllByRole("columnheader");
	const sortable = cells.filter((c) => c.hasAttribute("aria-sort"));
	expect(sortable).toHaveLength(11);
	for (const header of sortable) {
		const button = within(header).getByRole("button");
		fireEvent.click(button);
		expect(header).toHaveAttribute("aria-sort", "ascending");
		fireEvent.click(button);
		expect(header).toHaveAttribute("aria-sort", "descending");
	}
	const first = () => within(table).getAllByRole("row")[1];
	const serial = within(table).getByRole("button", { name: "Sērijas nr." });
	fireEvent.click(serial);
	expect(first()).toHaveTextContent("Urbis 2");
	fireEvent.click(within(first()).getByRole("checkbox"));
	fireEvent.click(serial);
	expect(first()).toHaveTextContent("Urbis 10");
	const actions = screen.getByRole("region", {
		name: "Atlasīto instrumentu darbības",
	});
	expect(actions).toHaveClass("sticky", "top-14", "lg:top-16");
	expect(within(actions).getByText("Atlasīts 1 instruments")).toBeVisible();
	expect(
		within(table).getByRole("checkbox", { name: "Atlasīt Urbis 2 (2)" }),
	).toBeChecked();
	fireEvent.click(within(table).getByRole("button", { name: "Vēsture" }));
	expect(first()).toHaveTextContent("Urbis 10");
	fireEvent.click(within(table).getByRole("button", { name: "Foto" }));
	expect(first()).toHaveTextContent("Urbis 2");
	fireEvent.click(
		within(actions).getByRole("button", { name: "Notīrīt atlasi" }),
	);
	expect(
		screen.queryByRole("region", { name: "Atlasīto instrumentu darbības" }),
	).toBeNull();
});

it("shows a private photo preview and the complete ordered tool history in separate dialogs", async () => {
	const tool = { ...baseTool, photoUpdatedAt: "2026-01-01", historyCount: 4 };
	mockFetch
		.mockResolvedValueOnce(
			json({ directInventory: true, projects, tools: [tool] }),
		)
		.mockResolvedValueOnce(
			json({
				movements: [
					{
						id: "1",
						actorName: "Jānis",
						createdAt: "2026-01-01T10:00:00Z",
						fromLocation: null,
						toLocation: "Noliktava",
					},
				],
				assignments: [
					{
						id: "2",
						actorName: "Jānis",
						createdAt: "2026-01-02T10:00:00Z",
						fromPersonName: null,
						toPersonName: "Anna",
					},
				],
				changes: [
					{
						id: "3",
						actorName: "Jānis",
						createdAt: "2026-01-03T10:00:00Z",
						field: "owner",
						fromValue: "A",
						toValue: "B",
					},
					{
						id: "4",
						actorName: "Jānis",
						createdAt: "2026-01-04T10:00:00Z",
						field: "photo",
						fromValue: null,
						toValue: "Foto",
					},
				],
			}),
		);
	render(<SbStommeToolInventory siteId="project-a" projectName="Objekts A" />);
	const thumb = await screen.findByRole("button", {
		name: /Apskatīt foto — Urbis/,
	});
	expect(thumb.querySelector("img")).toHaveClass("object-contain");
	expect(thumb.querySelector("img")).toHaveAttribute(
		"src",
		expect.stringContaining("?toolId=" + tool.id + "&photo=thumbnail"),
	);
	fireEvent.click(thumb);
	const preview = screen.getByRole("dialog");
	expect(within(preview).getByRole("img")).toHaveAttribute(
		"src",
		expect.stringContaining("&photo=preview"),
	);
	fireEvent.keyDown(preview, { key: "Escape" });
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	fireEvent.click(screen.getByRole("button", { name: /Vēsture — Urbis/ }));
	const history = screen.getByRole("dialog", { name: "Instrumenta vēsture" });
	const items = await within(history).findAllByRole("listitem");
	expect(items).toHaveLength(4);
	expect(items[0]).toHaveTextContent("Foto pievienots");
	expect(items[1]).toHaveTextContent("A → B");
	expect(items[2]).toHaveTextContent("Nav norādīta → Anna");
	expect(items[3]).toHaveTextContent("Noliktava");
	expect(items[3]).toHaveTextContent("Excel");
	expect(mockFetch).toHaveBeenLastCalledWith(
		endpoint + "?toolId=" + tool.id,
		expect.anything(),
	);
});

it("offers an upload on a missing photo and saves it together with the tool revision", async () => {
	const create = URL.createObjectURL,
		revoke = URL.revokeObjectURL;
	URL.createObjectURL = jest.fn().mockReturnValue("blob:test");
	URL.revokeObjectURL = jest.fn();
	try {
		const list = { directInventory: true, projects, tools: [baseTool] };
		mockFetch
			.mockResolvedValueOnce(json(list))
			.mockResolvedValueOnce(json({ movements: [], assignments: [] }))
			.mockResolvedValueOnce(json({ id: baseTool.id }))
			.mockResolvedValueOnce(json(list));
		render(
			<SbStommeToolInventory siteId="project-a" projectName="Objekts A" />,
		);
		fireEvent.click(
			await screen.findByRole("button", { name: /Pievienot foto — Urbis/ }),
		);
		const dialog = screen.getByRole("dialog");
		const field = within(dialog).getByLabelText("Pievienot foto");
		fireEvent.change(field, {
			target: {
				files: [new File(["x"], "bad.svg", { type: "image/svg+xml" })],
			},
		});
		expect(within(dialog).getByRole("alert")).toHaveTextContent("4 MB");
		const image = new File(["x"], "test.jpg", { type: "image/jpeg" });
		fireEvent.change(field, { target: { files: [image] } });
		expect(within(dialog).getByAltText("Instrumenta foto")).toHaveAttribute(
			"src",
			"blob:test",
		);
		fireEvent.click(within(dialog).getByRole("button", { name: "Saglabāt" }));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		const body = mockFetch.mock.calls.find(
			([, init]) => init?.method === "PATCH",
		)?.[1].body as FormData;
		expect(JSON.parse(String(body.get("edit")))).toMatchObject({
			id: baseTool.id,
			revision: 1,
		});
		expect(body.get("photo")).toBe(image);
		expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
	} finally {
		URL.createObjectURL = create;
		URL.revokeObjectURL = revoke;
	}
});

it("requires a preview and selection before importing the Excel file", async () => {
	const candidate: ImportTool = {
		...baseTool,
		sourceKey: "source-key",
		sourceRow: 5,
		sourceSheet: "Instrumenti",
		alreadyImported: false,
		warnings: [],
	};
	mockFetch.mockResolvedValueOnce(json({ projects, tools: [] }));
	render(<SbStommeToolInventory siteId="project-a" projectName="Objekts A" />);
	await screen.findByText("Instrumentu saraksts ir tukšs");
	fireEvent.click(
		screen.getByRole("button", { name: "Importēt Excel sarakstu" }),
	);
	fireEvent.change(screen.getByLabelText("Excel fails"), {
		target: { files: [new File(["sample"], "sample.xlsx")] },
	});
	mockFetch.mockResolvedValueOnce(json({ rows: [candidate] }));
	fireEvent.click(screen.getByRole("button", { name: "Priekšskatīt" }));
	const confirm = await screen.findByRole("button", { name: "Importēt (1)" });
	expect((mockFetch.mock.calls[1][1].body as FormData).get("mode")).toBe(
		"preview",
	);
	fireEvent.click(
		screen.getByRole("checkbox", { name: "Atlasīt visas jaunās rindas" }),
	);
	expect(screen.getByRole("button", { name: "Importēt (0)" })).toBeDisabled();
	fireEvent.click(
		screen.getByRole("checkbox", { name: "Atlasīt visas jaunās rindas" }),
	);
	mockFetch
		.mockResolvedValueOnce(json({ imported: 1 }))
		.mockResolvedValueOnce(json({ projects, tools: [baseTool] }));
	fireEvent.click(confirm);
	await screen.findByText("Importēti instrumenti: 1.");
	expect((mockFetch.mock.calls[2][1].body as FormData).get("selection")).toBe(
		'["source-key"]',
	);
	expect(await screen.findByRole("button", { name: "Urbis" })).toBeVisible();
});

it("allows updating a tool location after displaying its movement history", async () => {
	mockFetch.mockResolvedValueOnce(json({ projects, tools: [baseTool] }));
	mockFetch.mockResolvedValueOnce(
		json({
			movements: [
				{
					id: "movement",
					actorName: "Jānis",
					fromLocation: null,
					toLocation: "Objekts A",
					createdAt: "2026-12-23T09:00:00Z",
				},
			],
		}),
	);
	render(<SbStommeToolInventory siteId="project-a" projectName="Objekts A" />);
	fireEvent.click(await screen.findByRole("button", { name: "Urbis" }));
	const dialog = screen.getByRole("dialog");
	expect(
		await within(dialog).findByText("Sākotnējā vieta: Objekts A"),
	).toBeVisible();
	fireEvent.change(within(dialog).getByLabelText("Atrašanās vieta"), {
		target: { value: "project:project-b" },
	});
	mockFetch
		.mockResolvedValueOnce(json({ id: baseTool.id }))
		.mockResolvedValueOnce(
			json({
				projects,
				tools: [
					{
						...baseTool,
						locationSiteId: "project-b",
						locationName: "Objekts B",
						revision: 2,
					},
				],
			}),
		);
	fireEvent.click(within(dialog).getByRole("button", { name: "Saglabāt" }));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(mockFetch).toHaveBeenCalledWith(
		endpoint,
		expect.objectContaining({
			method: "PATCH",
			body: expect.stringContaining('"locationSiteId":"project-b"'),
		}),
	);
});

it("selects all tools in the current project and moves them as a single confirmed request", async () => {
	const secondOnProject = {
		...otherTool,
		locationKind: "project" as const,
		locationSiteId: "project-a",
		locationName: "Objekts A",
	};
	const outsideProject = {
		...otherTool,
		id: "3fc17599-178b-4655-9799-fb6bee362bac",
		name: "Putekļusūcējs",
	};
	mockFetch.mockResolvedValueOnce(
		json({ projects, tools: [baseTool, secondOnProject, outsideProject] }),
	);
	render(<SbStommeToolInventory siteId="project-a" projectName="Objekts A" />);
	await screen.findByRole("button", { name: "Urbis" });
	fireEvent.click(screen.getByRole("button", { name: /Šajā objektā/ }));
	fireEvent.click(
		screen.getByRole("checkbox", { name: "Atlasīt Urbis (00123)" }),
	);
	expect(
		screen.getByRole("checkbox", {
			name: "Atlasīt visus redzamos instrumentus",
		}),
	).toHaveAttribute("aria-checked", "mixed");
	fireEvent.click(
		screen.getByRole("checkbox", {
			name: "Atlasīt visus redzamos instrumentus",
		}),
	);
	expect(screen.getByText("Atlasīti 2 instrumenti")).toBeVisible();
	fireEvent.click(screen.getByRole("button", { name: "Pārvietot" }));
	const dialog = screen.getByRole("dialog");
	expect(
		within(dialog).getByRole("button", { name: "Pārvietot (2)" }),
	).toBeDisabled();
	fireEvent.change(within(dialog).getByLabelText("Galamērķis"), {
		target: { value: "project:project-b" },
	});
	mockFetch
		.mockResolvedValueOnce(json({ updated: 2, moved: 2 }))
		.mockResolvedValueOnce(
			json({
				projects,
				tools: [baseTool, secondOnProject]
					.map<InventoryTool>((tool) => ({
						...tool,
						locationSiteId: "project-b",
						locationName: "Objekts B",
						revision: 2,
					}))
					.concat(outsideProject),
			}),
		);
	fireEvent.click(
		within(dialog).getByRole("button", { name: "Pārvietot (2)" }),
	);
	expect(await screen.findByText("Pārvietoti instrumenti: 2.")).toBeVisible();
	const request = JSON.parse(mockFetch.mock.calls[1][1].body);
	expect(request).toEqual({
		action: "bulk",
		tools: [baseTool, secondOnProject].map(({ id, revision }) => ({
			id,
			revision,
		})),
		changes: {
			location: {
				locationKind: "project",
				locationSiteId: "project-b",
				locationName: null,
			},
		},
	});
	expect(screen.queryByText("Atlasīti 2 instrumenti")).toBeNull();
});

it("renders a native acquisition date picker for an imported month and accepts an exact date", async () => {
	mockFetch
		.mockResolvedValueOnce(json({ projects, tools: [baseTool] }))
		.mockResolvedValueOnce(json({ movements: [] }));
	render(<SbStommeToolInventory siteId="project-a" projectName="Objekts A" />);
	fireEvent.click(await screen.findByRole("button", { name: "Urbis" }));
	const dialog = screen.getByRole("dialog");
	const date = within(dialog).getByLabelText("Iegādes datums");
	expect(date).toHaveAttribute("type", "date");
	expect(date).toHaveValue("2026-12-01");
	expect(within(dialog).getByText(/Importēts mēnesis 2026-12/)).toBeVisible();
	fireEvent.change(date, { target: { value: "2026-12-16" } });
	mockFetch
		.mockResolvedValueOnce(json({ id: baseTool.id }))
		.mockResolvedValueOnce(
			json({ projects, tools: [{ ...baseTool, purchaseDate: "2026-12-16" }] }),
		);
	fireEvent.click(within(dialog).getByRole("button", { name: "Saglabāt" }));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(mockFetch).toHaveBeenCalledWith(
		endpoint,
		expect.objectContaining({
			method: "PATCH",
			body: expect.stringContaining('"purchaseDate":"2026-12-16"'),
		}),
	);
});

const people: ToolPerson[] = [
	{
		key: "worker:employee-a",
		name: "Jānis Bērziņš",
		kind: "worker",
		siteIds: ["project-a"],
	},
	{
		key: "user:manager-b",
		name: "Marta Liepa",
		kind: "manager",
		siteIds: ["project-b"],
	},
];

it("lists organization people, prioritizes the current project, and records an explicit responsible person selection", async () => {
	const legacy = { ...baseTool, responsiblePerson: "Parauga atbildīgais" };
	mockFetch
		.mockResolvedValueOnce(
			json({ projects, people, tools: [legacy, otherTool] }),
		)
		.mockResolvedValueOnce(json({ movements: [], assignments: [] }));
	render(<SbStommeToolInventory siteId="project-a" projectName="Objekts A" />);
	expect(await screen.findByText("Parauga atbildīgais")).toBeVisible();
	expect(
		screen.getByText("Jāpiesaista persona", { selector: "p" }),
	).toBeVisible();
	fireEvent.change(screen.getByLabelText("Atbildīgā persona"), {
		target: { value: "unlinked" },
	});
	expect(screen.queryByRole("button", { name: "Lādētājs" })).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "Urbis" }));
	const dialog = screen.getByRole("dialog");
	const select = within(dialog).getByLabelText("Atbildīgā persona");
	expect(
		within(select).getByRole("group", {
			name: "Šī objekta darbinieki un vadītāji",
		}),
	).toHaveTextContent("Jānis Bērziņš");
	expect(
		within(select).getByRole("group", {
			name: "Pārējie organizācijas darbinieki un vadītāji",
		}),
	).toHaveTextContent("Marta Liepa");
	fireEvent.change(within(dialog).getByLabelText("Meklēt atbildīgo personu"), {
		target: { value: "Marta" },
	});
	expect(
		within(select).queryByRole("option", { name: /Jānis Bērziņš/ }),
	).toBeNull();
	fireEvent.change(select, { target: { value: "user:manager-b" } });
	mockFetch
		.mockResolvedValueOnce(json({ id: baseTool.id }))
		.mockResolvedValueOnce(
			json({
				projects,
				people,
				tools: [
					{
						...legacy,
						responsiblePersonKey: "user:manager-b",
						responsiblePerson: "Marta Liepa",
						revision: 2,
					},
					otherTool,
				],
			}),
		);
	fireEvent.click(within(dialog).getByRole("button", { name: "Saglabāt" }));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(mockFetch).toHaveBeenCalledWith(
		endpoint,
		expect.objectContaining({
			method: "PATCH",
			body: expect.stringContaining('"responsiblePersonKey":"user:manager-b"'),
		}),
	);
	fireEvent.change(screen.getByLabelText("Atbildīgā persona"), {
		target: { value: "user:manager-b" },
	});
	expect(
		await screen.findByText("Marta Liepa", { selector: "td" }),
	).toBeVisible();
});

it("makes an explicit handover in the same batch transfer, using the destination project's people first", async () => {
	mockFetch.mockResolvedValueOnce(
		json({ projects, people, tools: [baseTool, otherTool] }),
	);
	render(<SbStommeToolInventory siteId="project-a" projectName="Objekts A" />);
	await screen.findByRole("button", { name: "Urbis" });
	fireEvent.click(
		screen.getByRole("checkbox", {
			name: "Atlasīt visus redzamos instrumentus",
		}),
	);
	fireEvent.click(screen.getByRole("button", { name: "Pārvietot" }));
	const dialog = screen.getByRole("dialog");
	const select = within(dialog).getByLabelText("Atbildīgā persona");
	expect(select).toHaveValue("__keep__");
	fireEvent.change(within(dialog).getByLabelText("Galamērķis"), {
		target: { value: "project:project-b" },
	});
	expect(
		within(select).getByRole("group", {
			name: "Šī objekta darbinieki un vadītāji",
		}),
	).toHaveTextContent("Marta Liepa");
	fireEvent.change(select, { target: { value: "user:manager-b" } });
	mockFetch
		.mockResolvedValueOnce(json({ updated: 2, moved: 2 }))
		.mockResolvedValueOnce(
			json({
				projects,
				people,
				tools: [baseTool, otherTool].map((tool) => ({
					...tool,
					locationKind: "project",
					locationSiteId: "project-b",
					locationName: "Objekts B",
					responsiblePersonKey: "user:manager-b",
					responsiblePerson: "Marta Liepa",
				})),
			}),
		);
	fireEvent.click(
		within(dialog).getByRole("button", { name: "Pārvietot (2)" }),
	);
	expect(await screen.findByText("Pārvietoti instrumenti: 2.")).toBeVisible();
	const request = JSON.parse(mockFetch.mock.calls[1][1].body);
	expect(request.changes).toEqual({
		location: {
			locationKind: "project",
			locationSiteId: "project-b",
			locationName: null,
		},
		responsiblePersonKey: "user:manager-b",
	});
});

it("requires a write-off reason, moves the tool to the archive and displays historical custody in read-only details", async () => {
	const active = {
		...baseTool,
		canWriteOff: true,
		responsiblePerson: "Jānis Bērziņš",
		responsiblePersonKey: "worker:employee-a",
	};
	const archived = {
		...active,
		canWriteOff: false,
		writtenOffAt: "2026-12-23T12:00:00Z",
		writtenOffByName: "Vadītājs",
		writeOffReason: "Bojāts",
	};
	const history = {
		movements: [],
		assignments: [
			{
				id: "history-1",
				actorName: "Vadītājs",
				fromPersonKey: null,
				fromPersonName: null,
				toPersonKey: "worker:employee-a",
				toPersonName: "Jānis Bērziņš",
				createdAt: "2026-12-22T09:00:00Z",
			},
		],
	};
	mockFetch
		.mockResolvedValueOnce(
			json({ projects, people, tools: [active, otherTool] }),
		)
		.mockResolvedValueOnce(json(history));
	render(<SbStommeToolInventory siteId="project-a" projectName="Objekts A" />);
	fireEvent.click(await screen.findByRole("button", { name: "Urbis" }));
	let dialog = screen.getByRole("dialog");
	expect(
		await within(dialog).findByText("Nav norādīta → Jānis Bērziņš"),
	).toBeVisible();
	fireEvent.click(within(dialog).getByRole("button", { name: "Norakstīt" }));
	dialog = screen.getByRole("dialog");
	const confirm = within(dialog).getByRole("button", { name: "Norakstīt (1)" });
	expect(confirm).toBeDisabled();
	fireEvent.change(within(dialog).getByLabelText(/Norakstīšanas iemesls/), {
		target: { value: "Bojāts" },
	});
	mockFetch
		.mockResolvedValueOnce(json({ updated: 1, moved: 0 }))
		.mockResolvedValueOnce(
			json({ projects, people, tools: [archived, otherTool] }),
		);
	fireEvent.click(confirm);
	expect(await screen.findByText("Norakstīti instrumenti: 1.")).toBeVisible();
	await waitFor(() =>
		expect(screen.queryByRole("button", { name: "Urbis" })).toBeNull(),
	);
	expect(JSON.parse(mockFetch.mock.calls[2][1].body)).toEqual({
		action: "writeoff",
		tools: [{ id: baseTool.id, revision: 1 }],
		reason: "Bojāts",
	});
	fireEvent.click(screen.getByRole("button", { name: "Norakstītie (1)" }));
	expect(screen.getByRole("button", { name: "Urbis" })).toBeVisible();
	expect(
		screen.queryByRole("checkbox", {
			name: "Atlasīt visus redzamos instrumentus",
		}),
	).toBeNull();
	mockFetch.mockResolvedValueOnce(json(history));
	fireEvent.keyDown(
		screen.getByRole("button", {
			name: "Instrumenta darbības — Urbis — 00123",
		}),
		{ key: "Enter" },
	);
	fireEvent.click(screen.getByRole("menuitem", { name: "Apskatīt" }));
	dialog = await screen.findByRole("dialog", { name: "Urbis" });
	expect(within(dialog).getByText("Norakstīts instruments")).toBeVisible();
	expect(within(dialog).getByText("Bojāts")).toBeVisible();
	expect(within(dialog).queryByRole("button", { name: "Saglabāt" })).toBeNull();
	expect(
		within(dialog).queryByRole("button", { name: "Norakstīt" }),
	).toBeNull();
	expect(
		await within(dialog).findByText("Nav norādīta → Jānis Bērziņš"),
	).toBeVisible();
});

it("exports the assigned person's current name and archived write-off metadata in their respective views", async () => {
	const active = {
		...baseTool,
		responsiblePersonKey: "worker:employee-a",
		responsiblePerson: "Old name",
	};
	const retired = {
		...otherTool,
		writtenOffAt: "2026-12-23T12:00:00Z",
		writtenOffByName: "Vadītājs",
		writeOffReason: "Bojāts",
	};
	mockFetch.mockResolvedValueOnce(
		json({ projects, people, tools: [active, retired] }),
	);
	render(<SbStommeToolInventory siteId="project-a" projectName="Objekts A" />);
	expect(
		await screen.findByText("Jānis Bērziņš", { selector: "td" }),
	).toBeVisible();
	fireEvent.click(screen.getByRole("button", { name: "Eksportēt Excel" }));
	await waitFor(() => expect(XLSX.writeFile).toHaveBeenCalledTimes(1));
	const activeWorkbook = jest.mocked(XLSX.writeFile).mock.calls[0][0];
	expect(XLSX.utils.sheet_to_json(activeWorkbook.Sheets.Instrumenti)).toEqual([
		expect.objectContaining({
			"Instrumenta nosaukums": "Urbis",
			"Atbildīgā persona": "Jānis Bērziņš",
		}),
	]);
	fireEvent.click(screen.getByRole("button", { name: "Norakstītie (1)" }));
	fireEvent.click(screen.getByRole("button", { name: "Eksportēt Excel" }));
	await waitFor(() => expect(XLSX.writeFile).toHaveBeenCalledTimes(2));
	const archiveWorkbook = jest.mocked(XLSX.writeFile).mock.calls[1][0];
	expect(XLSX.utils.sheet_to_json(archiveWorkbook.Sheets.Instrumenti)).toEqual([
		expect.objectContaining({
			"Instrumenta nosaukums": "Lādētājs",
			"Norakstīšanas datums": "2026-12-23",
			Norakstīja: "Vadītājs",
			"Norakstīšanas iemesls": "Bojāts",
		}),
	]);
});
