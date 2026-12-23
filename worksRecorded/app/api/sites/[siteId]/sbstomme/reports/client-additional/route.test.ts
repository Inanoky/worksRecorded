/** @jest-environment node */

import { readClientAdditionalSource } from "@/flows/sbstomme-construction/client-additional-data";
import { buildClientAdditionalPdf } from "@/flows/sbstomme-construction/client-additional-pdf";
import { translateClientAdditionalWorks } from "@/flows/sbstomme-construction/client-additional-translation";
import { buildClientAdditionalWorkbook } from "@/flows/sbstomme-construction/client-additional-workbook";
import { loadClientReportPhoto } from "@/flows/sbstomme-construction/client-report-media";
import { withClientAdditionalAccess } from "@/flows/sbstomme-construction/client-weekly-access";
import { ClientWeeklyError } from "@/flows/sbstomme-construction/client-weekly-report";
import { POST as exportReport } from "./export/route";
import { GET } from "./route";
import { POST as translate } from "./translate/route";

jest.mock("@/lib/utils/db", () => ({ prisma: {} }));
jest.mock("@/flows/sbstomme-construction/client-weekly-access", () => ({
	...jest.requireActual("@/flows/sbstomme-construction/client-weekly-access"),
	withClientAdditionalAccess: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/client-additional-data", () => ({
	...jest.requireActual("@/flows/sbstomme-construction/client-additional-data"),
	readClientAdditionalSource: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/client-additional-pdf", () => ({
	buildClientAdditionalPdf: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/client-additional-workbook", () => ({
	buildClientAdditionalWorkbook: jest.fn(),
}));
jest.mock(
	"@/flows/sbstomme-construction/client-additional-translation",
	() => ({ translateClientAdditionalWorks: jest.fn() }),
);
jest.mock("@/flows/sbstomme-construction/client-report-media", () => ({
	...jest.requireActual("@/flows/sbstomme-construction/client-report-media"),
	loadClientReportPhoto: jest.fn(),
}));

const period = { from: "2026-12-01", through: "2026-12-31" };
const site = {
	id: "site",
	organizationId: "org",
	name: "Barkaby",
	siteDiaryRecordsMap: {},
};
const context = { params: Promise.resolve({ siteId: "site" }) };
const tx = {};
const works = [
	{
		id: "extra",
		code: "PD-1",
		name: "Repair",
		unit: "m",
		entries: [
			{
				id: "row",
				date: "2026-12-16",
				location: "A1",
				quantity: 3,
				description: "Damaged railing",
			},
		],
	},
];
const data = {
	projectName: site.name,
	period,
	works,
	pendingCount: 0,
	photos: [
		{
			key: "photo",
			date: "2026-12-16",
			label: "PD-1",
			url: "https://files.ufs.sh/f/photo",
			entryIds: ["row"],
		},
	],
};
const jpg = Buffer.from([1, 2]);
function request(body?: unknown) {
	return new Request(
		`https://test.example/reports?from=${period.from}&through=${period.through}`,
		body
			? {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify(body),
				}
			: {},
	);
}

beforeEach(() => {
	jest.resetAllMocks();
	jest
		.mocked(withClientAdditionalAccess)
		.mockImplementation(async (_id, task) =>
			task(tx as never, {
				site: site as never,
				userId: "manager",
				canManageTeam: true,
			}),
		);
	jest.mocked(readClientAdditionalSource).mockResolvedValue(data);
	jest.mocked(translateClientAdditionalWorks).mockResolvedValue(works);
	jest.mocked(loadClientReportPhoto).mockResolvedValue({
		date: "2026-12-16",
		jpeg: jpg,
		width: 10,
		height: 10,
	});
	jest
		.mocked(buildClientAdditionalPdf)
		.mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
	jest
		.mocked(buildClientAdditionalWorkbook)
		.mockResolvedValue(new Uint8Array([80, 75]));
});

it("loads an authorized project report and exports edited client content with selected photos in either file format", async () => {
	const imported = await GET(request(), context);
	expect(imported.status).toBe(200);
	expect(imported.headers.get("cache-control")).toBe("private, no-store");
	expect(readClientAdditionalSource).toHaveBeenCalledWith(tx, site, period);
	const edited = [
		{
			...works[0],
			name: "Reparera räcke",
			entries: [{ ...works[0].entries[0], quantity: 4.5 }],
		},
	];
	const translated = await translate(
		request({ period, language: "sv", works: edited }),
		context,
	);
	expect(translated.status).toBe(200);
	expect(translateClientAdditionalWorks).toHaveBeenCalledWith(edited, "sv");
	for (const format of ["pdf", "xlsx"]) {
		const result = await exportReport(
			request({
				period,
				language: "sv",
				works: edited,
				photoKeys: ["photo"],
				format,
			}),
			context,
		);
		expect(result.status).toBe(200);
		expect(result.headers.get("content-disposition")).toContain(`.${format}`);
		expect(result.headers.get("content-type")).toContain(
			format === "pdf" ? "application/pdf" : "spreadsheetml",
		);
	}
	expect(loadClientReportPhoto).toHaveBeenCalledWith(
		data.photos[0],
		320 * 1024,
	);
	for (const render of [
		buildClientAdditionalPdf,
		buildClientAdditionalWorkbook,
	])
		expect(render).toHaveBeenCalledWith(
			expect.objectContaining({
				projectName: site.name,
				works: edited,
				period,
				language: "sv",
				photos: [
					expect.objectContaining({
						jpeg: jpg,
						reference: expect.stringContaining("PD-1"),
					}),
				],
			}),
		);
});

it("rejects foreign record IDs, foreign photos, internal report text and missing permissions before export", async () => {
	const input = { period, language: "en", works, photoKeys: [], format: "pdf" };
	for (const invalid of [
		{ ...input, works: [{ ...works[0], unit: "h" }] },
		{ ...input, works: [{ ...works[0], id: "contract" }] },
		{
			...input,
			works: [
				{ ...works[0], entries: [{ ...works[0].entries[0], id: "outside" }] },
			],
		},
		{ ...input, photoKeys: ["other-site"] },
		{ ...input, works: [{ ...works[0], name: "Cost 1000 SEK" }] },
	])
		expect((await exportReport(request(invalid), context)).status).toBe(400);
	expect(loadClientReportPhoto).not.toHaveBeenCalled();
	expect(buildClientAdditionalPdf).not.toHaveBeenCalled();
	jest
		.mocked(withClientAdditionalAccess)
		.mockRejectedValue(new ClientWeeklyError(403, "Nav piekļuves projektam."));
	expect((await GET(request(), context)).status).toBe(403);
	expect(
		(await translate(request({ period, language: "sv", works }), context))
			.status,
	).toBe(403);
	expect((await exportReport(request(input), context)).status).toBe(403);
	expect(translateClientAdditionalWorks).not.toHaveBeenCalled();
	expect(buildClientAdditionalPdf).not.toHaveBeenCalled();
});
