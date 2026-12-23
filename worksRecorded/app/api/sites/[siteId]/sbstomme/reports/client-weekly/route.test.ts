/** @jest-environment node */

import { translateClientWeeklyContent } from "@/flows/sbstomme-construction/client-report-translation";
import { withClientWeeklyAccess } from "@/flows/sbstomme-construction/client-weekly-access";
import { readClientWeeklySource } from "@/flows/sbstomme-construction/client-weekly-data";
import {
	buildClientWeeklyPdf,
	loadClientPdfPhotos,
} from "@/flows/sbstomme-construction/client-weekly-pdf";
import {
	ClientWeeklyError,
	clientWeek,
	emptyClientWeeklyContent,
} from "@/flows/sbstomme-construction/client-weekly-report";
import {
	readClientWeeklyEditor,
	saveClientWeeklyDraft,
} from "@/flows/sbstomme-construction/client-weekly-store";
import { POST as pdf } from "./pdf/route";
import { GET, PUT } from "./route";
import { POST as translate } from "./translate/route";

jest.mock("@/lib/utils/db", () => ({ prisma: {} }));
jest.mock("@/flows/sbstomme-construction/client-weekly-access", () => ({
	...jest.requireActual("@/flows/sbstomme-construction/client-weekly-access"),
	withClientWeeklyAccess: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/client-weekly-store", () => ({
	...jest.requireActual("@/flows/sbstomme-construction/client-weekly-store"),
	readClientWeeklyEditor: jest.fn(),
	saveClientWeeklyDraft: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/client-weekly-data", () => ({
	readClientWeeklySource: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/client-report-translation", () => ({
	translateClientWeeklyContent: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/client-weekly-pdf", () => ({
	buildClientWeeklyPdf: jest.fn(),
	loadClientPdfPhotos: jest.fn(),
}));

const site = {
	id: "site",
	organizationId: "org",
	name: "Project",
	siteDiaryRecordsMap: {},
};
const week = clientWeek("2026-12-14");
const content = emptyClientWeeklyContent();
const context = { params: Promise.resolve({ siteId: "site" }) };
const tx = {};
function send(method: string, body?: unknown) {
	return new Request(`https://test.example/reports?week=${week.start}`, {
		method,
		...(body
			? {
					body: JSON.stringify(body),
					headers: { "content-type": "application/json" },
				}
			: {}),
	});
}

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(withClientWeeklyAccess).mockImplementation(async (_id, task) =>
		task(tx as never, {
			site: site as never,
			userId: "foreman",
			canManageTeam: true,
		}),
	);
	jest.mocked(readClientWeeklyEditor).mockResolvedValue({
		projectName: site.name,
		week,
		draft: { revision: 0, english: content, swedish: null, photoKeys: [] },
		generated: content,
		photos: [],
		canSave: true,
	});
	jest.mocked(saveClientWeeklyDraft).mockResolvedValue({ revision: 1 });
	jest
		.mocked(translateClientWeeklyContent)
		.mockResolvedValue({ content, sourceFingerprint: "a".repeat(64) });
	jest
		.mocked(buildClientWeeklyPdf)
		.mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
	jest.mocked(loadClientPdfPhotos).mockResolvedValue([]);
});

it("loads the scoped week and saves the separate editable report with project management permissions", async () => {
	const response = await GET(send("GET"), context);
	expect(response.status).toBe(200);
	expect(response.headers.get("cache-control")).toBe("private, no-store");
	expect(readClientWeeklyEditor).toHaveBeenCalledWith(tx, site, week, true);
	expect(
		(
			await PUT(
				send("PUT", {
					week: week.start,
					revision: 0,
					english: content,
					swedish: null,
					photoKeys: [],
				}),
				context,
			)
		).status,
	).toBe(200);
	expect(withClientWeeklyAccess).toHaveBeenLastCalledWith(
		"site",
		expect.any(Function),
		true,
	);
	expect(saveClientWeeklyDraft).toHaveBeenCalledWith(
		tx,
		site,
		week,
		"foreman",
		expect.objectContaining({ english: content }),
	);
});

it("translates approved client text and renders a PDF only with selected project photo keys", async () => {
	expect(
		(
			await translate(
				send("POST", { week: week.start, language: "sv", content }),
				context,
			)
		).status,
	).toBe(200);
	expect(translateClientWeeklyContent).toHaveBeenCalledWith(content, "sv");
	jest.mocked(readClientWeeklySource).mockResolvedValue({
		content,
		photos: [
			{
				key: "photo",
				url: "https://files.ufs.sh/f/photo",
				date: week.start,
				label: "Site",
				sources: [
					{
						kind: "inspection",
						reference: "PK-0007",
						date: week.start,
						label: "Checked delivery",
					},
				],
			},
		],
	});
	jest.mocked(loadClientPdfPhotos).mockResolvedValue([
		{
			date: week.start,
			jpeg: new Uint8Array([1, 2]),
			sources: [
				{
					kind: "inspection",
					reference: "PK-0007",
					date: week.start,
					label: "Checked delivery",
				},
			],
		},
	]);
	const response = await pdf(
		send("POST", {
			week: week.start,
			language: "sv",
			content,
			photoKeys: ["photo"],
		}),
		context,
	);
	expect(response.headers.get("content-type")).toBe("application/pdf");
	expect(response.headers.get("content-disposition")).toBe(
		'inline; filename="project-veckorapport-2026-W51-2026-12-14_2026-12-20-sv.pdf"',
	);
	expect(response.status).toBe(200);
	expect(loadClientPdfPhotos).toHaveBeenCalledWith([
		expect.objectContaining({
			key: "photo",
			sources: [
				expect.objectContaining({ kind: "inspection", reference: "PK-0007" }),
			],
		}),
	]);
	expect(buildClientWeeklyPdf).toHaveBeenCalledWith(
		expect.objectContaining({
			projectName: site.name,
			language: "sv",
			content,
			photos: [
				expect.objectContaining({
					sources: [expect.objectContaining({ reference: "PK-0007" })],
				}),
			],
		}),
	);
	expect(
		(
			await pdf(
				send("POST", {
					week: week.start,
					language: "sv",
					content,
					photoKeys: ["foreign"],
				}),
				context,
			)
		).status,
	).toBe(400);
});

it("blocks inaccessible projects and private client-export text before AI calls or PDF generation", async () => {
	jest
		.mocked(withClientWeeklyAccess)
		.mockRejectedValue(new ClientWeeklyError(403, "Nav piekļuves projektam."));
	expect((await GET(send("GET"), context)).status).toBe(403);
	expect(
		(
			await translate(
				send("POST", { week: week.start, language: "sv", content }),
				context,
			)
		).status,
	).toBe(403);
	expect(
		(
			await pdf(
				send("POST", {
					week: week.start,
					language: "en",
					content,
					photoKeys: [],
				}),
				context,
			)
		).status,
	).toBe(403);
	const confidential = { ...content, deviations: "Cost 1000 SEK" };
	expect(
		(
			await translate(
				send("POST", {
					week: week.start,
					language: "sv",
					content: confidential,
				}),
				context,
			)
		).status,
	).toBe(400);
	expect(
		(
			await pdf(
				send("POST", {
					week: week.start,
					language: "en",
					content: confidential,
					photoKeys: [],
				}),
				context,
			)
		).status,
	).toBe(400);
	expect(translateClientWeeklyContent).not.toHaveBeenCalled();
	expect(buildClientWeeklyPdf).not.toHaveBeenCalled();
});
