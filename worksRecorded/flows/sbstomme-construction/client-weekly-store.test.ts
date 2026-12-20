/** @jest-environment node */

import type { Prisma } from "@prisma/client";
import { contentFingerprint } from "./client-report-translation";
import { readClientWeeklySource } from "./client-weekly-data";
import { clientWeek, emptyClientWeeklyContent } from "./client-weekly-report";
import {
	readClientWeeklyEditor,
	saveClientWeeklyDraft,
	selectedClientPhotos,
} from "./client-weekly-store";

jest.mock("./client-weekly-data", () => ({
	readClientWeeklySource: jest.fn(),
}));

const week = clientWeek("2026-12-17");
const site = {
	id: "site",
	organizationId: "org",
	name: "Project",
	siteDiaryRecordsMap: {},
};
const english = { ...emptyClientWeeklyContent(), deviations: "Cracked panel" };
const swedish = {
	content: { ...emptyClientWeeklyContent(), deviations: "Sprucken panel" },
	sourceFingerprint: contentFingerprint(english),
};
const tx = {
	sbStommeWeeklyClientReport: {
		findFirst: jest.fn(),
		create: jest.fn(),
		updateMany: jest.fn(),
	},
};
const database = tx as unknown as Prisma.TransactionClient;

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(readClientWeeklySource).mockResolvedValue({
		content: {
			...emptyClientWeeklyContent(),
			deviations: "Fresh project entry",
		},
		photos: [],
	});
});

it("keeps saved English and Swedish edits separate from fresh diary data", async () => {
	tx.sbStommeWeeklyClientReport.findFirst.mockResolvedValue({
		revision: 3,
		english,
		swedish,
		photoKeys: [],
	});
	const result = await readClientWeeklyEditor(database, site, week, true);
	expect(result.draft).toEqual({
		revision: 3,
		english,
		swedish,
		photoKeys: [],
	});
	expect(result.generated.deviations).toBe("Fresh project entry");
	expect(tx.sbStommeWeeklyClientReport.findFirst).toHaveBeenCalledWith(
		expect.objectContaining({
			where: {
				siteId: "site",
				organizationId: "org",
				weekStart: new Date("2026-12-14T00:00:00Z"),
			},
		}),
	);
});

it("saves both languages in the weekly report table and refuses to overwrite a newer draft", async () => {
	await expect(
		saveClientWeeklyDraft(database, site, week, "foreman", {
			week: week.start,
			revision: 0,
			english,
			swedish,
			photoKeys: [],
		}),
	).resolves.toEqual({ revision: 1 });
	expect(tx.sbStommeWeeklyClientReport.create).toHaveBeenCalledWith({
		data: expect.objectContaining({
			siteId: "site",
			organizationId: "org",
			english,
			swedish,
			updatedByUserId: "foreman",
		}),
	});
	tx.sbStommeWeeklyClientReport.updateMany.mockResolvedValue({ count: 0 });
	await expect(
		saveClientWeeklyDraft(database, site, week, "foreman", {
			week: week.start,
			revision: 1,
			english,
			swedish,
			photoKeys: [],
		}),
	).rejects.toMatchObject({ status: 409 });
	expect(tx.sbStommeWeeklyClientReport.updateMany).toHaveBeenCalledWith(
		expect.objectContaining({
			where: expect.objectContaining({
				siteId: "site",
				organizationId: "org",
				revision: 1,
			}),
		}),
	);
});

it("rejects a stale translation and photos from outside the current authorized week", async () => {
	await expect(
		saveClientWeeklyDraft(database, site, week, "foreman", {
			week: week.start,
			revision: 0,
			english: { ...english, deviations: "Updated source" },
			swedish,
			photoKeys: [],
		}),
	).rejects.toMatchObject({ status: 409 });
	expect(() => selectedClientPhotos(["unrelated-key"], [])).toThrow();
	expect(tx.sbStommeWeeklyClientReport.create).not.toHaveBeenCalled();
});
