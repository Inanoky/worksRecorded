/** @jest-environment node */

import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { loadClientReportPhoto } from "@/flows/sbstomme-construction/client-report-media";
import { translateDeviationReportTexts } from "@/flows/sbstomme-construction/client-report-translation";
import { withDeviationExportAccess } from "@/flows/sbstomme-construction/client-weekly-access";
import { ClientWeeklyError } from "@/flows/sbstomme-construction/client-weekly-report";
import { POST } from "./route";

jest.mock("@/lib/utils/db", () => ({ prisma: {} }));
jest.mock("@/flows/sbstomme-construction/client-weekly-access", () => ({
	...jest.requireActual("@/flows/sbstomme-construction/client-weekly-access"),
	withDeviationExportAccess: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/client-report-media", () => ({
	...jest.requireActual("@/flows/sbstomme-construction/client-report-media"),
	loadClientReportPhoto: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/client-report-translation", () => ({
	translateDeviationReportTexts: jest.fn(),
}));

const reportId = "26f54134-bc07-4400-8d27-aa624d184d6f";
const site = { id: "pilot-site", organizationId: "sbstomme" };
const url = "https://files.ufs.sh/f/deviation-photo";
const record = {
	id: reportId,
	number: 7,
	projectName: "Pilot Project",
	projectAddress: "Döbelnsgatan 83, Stockholm",
	reportedBy: "Āris Testa",
	description: "Plaisa detaļā V6007",
	proposedFix: "Salabot malu, izmaksas 125 SEK",
	createdAt: new Date("2026-12-17T23:30:00Z"),
	resolvedAt: new Date("2026-12-18T12:00:00Z"),
	forma2NonconformityDescription: "Panel connection",
	estimatedCost: { toNumber: () => 125 },
	currency: "SEK",
	photos: [url, url],
};
const findFirst = jest.fn();
const context = { params: Promise.resolve({ siteId: site.id, reportId }) };
function send(overrides?: Record<string, string>) {
	return new Request("https://test.example/export", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			action: "download",
			language: "en",
			description: "Cracked panel",
			proposedFix: "Repair the edge",
			...overrides,
		}),
	});
}

beforeEach(() => {
	jest.resetAllMocks();
	findFirst.mockResolvedValue(record);
	jest
		.mocked(withDeviationExportAccess)
		.mockImplementation(async (_siteId, action) =>
			action({ sbStommeDeviation: { findFirst } } as never, {
				site: site as never,
				userId: "foreman",
				canManageTeam: true,
			}),
		);
});

it("downloads a scoped Swedish PDF with the selected report and one page per attached photo", async () => {
	const jpeg = await sharp({
		create: { width: 100, height: 50, channels: 3, background: "#cec7bb" },
	})
		.jpeg()
		.toBuffer();
	jest
		.mocked(loadClientReportPhoto)
		.mockResolvedValue({ jpeg, width: 100, height: 50, date: "" });
	const response = await POST(
		send({
			language: "sv",
			description: "Spricka i panelen",
			proposedFix: "Reparera kanten",
		}),
		context,
	);
	expect(response.status).toBe(200);
	expect(response.headers.get("content-type")).toBe("application/pdf");
	expect(response.headers.get("content-disposition")).toBe(
		'attachment; filename="avvikelserapport-N-0007.pdf"',
	);
	expect(response.headers.get("cache-control")).toBe("private, no-store");
	expect(findFirst).toHaveBeenCalledWith(
		expect.objectContaining({
			where: {
				id: reportId,
				siteId: site.id,
				organizationId: site.organizationId,
			},
		}),
	);
	expect(loadClientReportPhoto).toHaveBeenCalledTimes(1);
	expect(loadClientReportPhoto).toHaveBeenCalledWith(
		expect.objectContaining({ url }),
		320 * 1024,
	);
	const pdf = await PDFDocument.load(await response.arrayBuffer());
	expect(pdf.getTitle()).toBe("Avvikelserapport - N-0007");
	expect(pdf.getPageCount()).toBe(2);
});

it("translates the edited export draft separately without loading photos", async () => {
	jest.mocked(translateDeviationReportTexts).mockResolvedValue([
		{ key: "description", text: "Spricka i panelen" },
		{ key: "proposedFix", text: "Reparera kanten" },
	]);
	const response = await POST(
		send({ action: "translate", language: "sv" }),
		context,
	);
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({
		description: "Spricka i panelen",
		proposedFix: "Reparera kanten",
	});
	expect(translateDeviationReportTexts).toHaveBeenCalledWith("sv", [
		{ key: "description", text: "Cracked panel" },
		{ key: "proposedFix", text: "Repair the edge" },
	]);
	expect(loadClientReportPhoto).not.toHaveBeenCalled();
});

it("translates both original worker fields in one call from the authorized diary row", async () => {
	jest.mocked(translateDeviationReportTexts).mockResolvedValue([
		{ key: "description", text: "Crack in element V6007" },
		{ key: "proposedFix", text: "Repair the edge, 125 SEK" },
	]);
	const response = await POST(send({ action: "translate-original" }), context);
	expect(response.status).toBe(200);
	expect(response.headers.get("cache-control")).toBe("private, no-store");
	expect(await response.json()).toEqual({
		description: "Crack in element V6007",
		proposedFix: "Repair the edge, 125 SEK",
	});
	expect(translateDeviationReportTexts).toHaveBeenCalledTimes(1);
	expect(translateDeviationReportTexts).toHaveBeenCalledWith("en", [
		{ key: "description", text: record.description },
		{ key: "proposedFix", text: record.proposedFix },
	]);
	expect(loadClientReportPhoto).not.toHaveBeenCalled();
});

it("rejects unauthorized and out-of-project reports before translating or loading photos", async () => {
	jest
		.mocked(withDeviationExportAccess)
		.mockRejectedValueOnce(
			new ClientWeeklyError(403, "Nav piekļuves projektam."),
		);
	expect(
		(await POST(send({ action: "translate-original" }), context)).status,
	).toBe(403);
	expect(findFirst).not.toHaveBeenCalled();
	findFirst.mockResolvedValueOnce(null);
	expect((await POST(send({ action: "translate" }), context)).status).toBe(404);
	expect(translateDeviationReportTexts).not.toHaveBeenCalled();
	expect(loadClientReportPhoto).not.toHaveBeenCalled();
});
