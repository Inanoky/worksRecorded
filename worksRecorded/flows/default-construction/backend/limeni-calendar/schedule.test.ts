import { LIMENI_ORGANIZATION_ID as organizationId } from "../../lib/diary-photos";
import { readCalendarSchedule } from "../limeni-gantt-data";
import { scheduleCalendarRefresh } from "./schedule";

const mockSite = jest.fn(),
	mockPlans = jest.fn(),
	mockCompany = jest.fn(),
	mockSync = jest.fn(),
	mockAfter = jest.fn();
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		site: {
			findMany: () => mockSite(),
			findFirst: (args: unknown) => mockCompany(args),
		},
		constructionPlan: { findMany: (args: unknown) => mockPlans(args) },
	},
}));
jest.mock("../../visual/organization-contacts", () => ({
	organizationPlanningContacts: async () => [{ id: "member:a", name: "Anna" }],
}));
jest.mock("next/server", () => ({
	after: (fn: () => Promise<void>) => mockAfter(fn),
}));
jest.mock("./sync", () => ({ syncCalendars: (id?: string) => mockSync(id) }));
const env = process.env;
afterEach(() => {
	process.env = env;
	jest.clearAllMocks();
});

test("uses every dated, unarchived Līmeni plan across projects without chart filters or extra diary reads", async () => {
	const sample = {
		siteId: "alpha",
		startDate: new Date("2026-03-29"),
		date: new Date("2026-03-30"),
		work: "Estrich",
		visualAreas: { organizationContact: "member:a" },
		whatsAppTaskSends: [],
	};
	mockSite.mockResolvedValue([
		{ id: "alpha", name: "One" },
		{ id: "beta", name: "Two" },
	]);
	mockPlans.mockResolvedValue([
		{ ...sample, id: "1", progressUpdates: [{ percent: 100 }] },
		{
			...sample,
			id: "2",
			siteId: "beta",
			whatsAppTaskSends: [{ recipientLabel: "Group", provider: "wasender" }],
		},
	]);
	const plans = await readCalendarSchedule();
	expect(mockPlans.mock.calls[0][0].where).toEqual({
		site: { organizationId },
		planType: "visual_milestone",
		archivedAt: null,
		startDate: { not: null },
	});
	expect(plans).toHaveLength(2);
	expect(plans[0]).toMatchObject({
		project: "One",
		work: "Estrich",
		contact: "Anna",
		startDate: "2026-03-29",
		endDate: "2026-03-30",
	});
	expect(plans[1]).toMatchObject({ project: "Two", crew: "Group" });
	expect(mockSite).toHaveBeenCalledTimes(1);
});

test("refreshes all connections only for a Līmeni project edit and only the linking user after OAuth", async () => {
	process.env = { ...env, LIMENI_GOOGLE_CLIENT_ID: "test" };
	mockCompany
		.mockResolvedValueOnce(null)
		.mockResolvedValueOnce({ id: "alpha" });
	await scheduleCalendarRefresh({ siteId: "elsewhere" });
	await scheduleCalendarRefresh({ siteId: "alpha" });
	await scheduleCalendarRefresh({ userId: "one" });
	expect(mockSync).not.toHaveBeenCalled();
	for (const [fn] of mockAfter.mock.calls) await fn();
	expect(mockCompany).toHaveBeenCalledWith({
		where: { id: "alpha", organizationId },
		select: { id: true },
	});
	expect(mockSync.mock.calls).toEqual([[undefined], ["one"]]);
});
