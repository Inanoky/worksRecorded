import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import * as XLSX from "xlsx";
import { getProjectNavLinks } from "@/components/dashboard/NavLinks";
import type { ImportTool, InventoryTool } from "./model";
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
