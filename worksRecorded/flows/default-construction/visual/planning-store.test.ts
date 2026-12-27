import { getDefaultConstructionQuantityComparison } from "@/flows/default-construction/lib/quantity-plan-actual";
import { prisma } from "@/lib/utils/db";
import { organizationPlanningContacts } from "./organization-contacts";
import { copyVisualPlanGeometry } from "./planning-copy";
import { persistPlanProgress } from "./planning-progress-store";
import {
	archiveVisualPlan,
	listVisualPlans,
	loadVisualPlanningProjectData,
	persistVisualPlan,
	restoreVisualPlan,
	VisualPlanConflictError,
	visualPlansForLocation,
} from "./planning-store";
import { loadVisualDrawing, requireVisualAccess } from "./store";

jest.mock("./store", () => ({
	loadVisualDrawing: jest.fn(),
	requireVisualAccess: jest.fn(),
}));
jest.mock("./organization-contacts", () => ({
	organizationPlanningContacts: jest.fn(),
}));
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		$transaction: jest.fn(),
		$executeRaw: jest.fn(),
		site: { findFirst: jest.fn() },
		constructionPlan: {
			findMany: jest.fn(),
			findFirst: jest.fn(),
			create: jest.fn(),
			update: jest.fn(),
			updateMany: jest.fn(),
			findUniqueOrThrow: jest.fn(),
		},
		constructionPlanRevision: { create: jest.fn() },
		constructionPlanProgress: { findMany: jest.fn(), create: jest.fn() },
		visualPlanningContact: {
			findMany: jest.fn(),
			findFirst: jest.fn(),
		},
		whatsAppTaskSend: { findMany: jest.fn() },
		sitediaryrecords: { findMany: jest.fn() },
	},
}));

const siteId = "33333333-3333-4333-8333-333333333333";
const drawingId = "22222222-2222-4222-8222-222222222222";
const planId = "11111111-1111-4111-8111-111111111111";
const organizationId = "58467603-196e-4661-83ff-fe26e4b0ff0b";
const geometry = {
	version: 1 as const,
	areas: [
		{
			id: "area-1",
			page: 1,
			polygon: [
				{ x: 0.1, y: 0.1 },
				{ x: 0.5, y: 0.1 },
				{ x: 0.5, y: 0.5 },
			],
		},
	],
};
const input = {
	siteId,
	drawingId,
	work: "XPS",
	location: "1. stāvs",
	unit: "m²",
	quantity: 100,
	startDate: "2026-10-12",
	endDate: "2026-10-18",
	geometry,
};
const linkedId = "55555555-5555-4555-8555-555555555555";
const linkedMutationId = "77777777-7777-4777-8777-777777777777";
const sharedGeometry = {
	...geometry,
	quantitySource: "area" as const,
	sharedZoneId: planId,
};
const linkedInput = {
	...input,
	clientId: planId,
	mutationId: linkedMutationId,
	geometry: sharedGeometry,
	additionalWorks: [{ clientId: linkedId, work: "Smilts", unit: "m²" }],
};

it("creates independent task copies atomically and retries without duplicating them", async () => {
	const independent = {
		...linkedInput,
		geometryMode: "independent" as const,
		geometry: { ...geometry, quantitySource: "area" as const },
	};
	jest
		.mocked(prisma.constructionPlan.create)
		.mockImplementation((async ({ data }: { data: Record<string, unknown> }) =>
			stored(data as Record<string, unknown>)) as never);
	const result = await persistVisualPlan("user", independent);
	expect(result.plan.geometry.sharedZoneId).toBeUndefined();
	const copied = result.linkedPlans[0];
	expect(copied.quantity).toBe(100);
	expect(copied.geometry.sharedZoneId).toBeUndefined();
	expect(copied.geometry.areas[0].polygon).toEqual(
		result.plan.geometry.areas[0].polygon,
	);
	expect(copied.geometry.areas[0].id).not.toBe(
		result.plan.geometry.areas[0].id,
	);
	expect(copied.geometry.copiedFrom).toEqual({
		planId,
		version: 1,
		areaIds: ["area-1"],
	});
	const writes = jest.mocked(prisma.constructionPlan.create).mock.calls;
	jest
		.mocked(prisma.constructionPlan.findFirst)
		.mockResolvedValue(
			stored(writes[0][0].data as Record<string, unknown>) as never,
		);
	jest
		.mocked(prisma.constructionPlan.findMany)
		.mockResolvedValueOnce([
			stored(writes[1][0].data as Record<string, unknown>),
		] as never);
	expect(await persistVisualPlan("user", independent)).toEqual(result);
	expect(prisma.constructionPlan.create).toHaveBeenCalledTimes(2);
});

it("validates copy provenance in the same project and drawing", async () => {
	const copied = copyVisualPlanGeometry({ id: planId, version: 1, geometry });
	const copyInput = {
		...input,
		clientId: linkedId,
		mutationId: linkedMutationId,
		geometry: copied,
	};
	await expect(persistVisualPlan("user", copyInput)).rejects.toThrow(
		/Kopēšanas avots/,
	);
	expect(prisma.constructionPlan.create).not.toHaveBeenCalled();
	jest
		.mocked(prisma.constructionPlan.findFirst)
		.mockResolvedValueOnce(null)
		.mockResolvedValueOnce(stored() as never);
	await persistVisualPlan("user", copyInput);
	expect(prisma.constructionPlan.findFirst).toHaveBeenLastCalledWith({
		where: expect.objectContaining({
			id: planId,
			siteId,
			visualDrawingId: drawingId,
		}),
	});
	expect(prisma.constructionPlan.create).toHaveBeenCalledTimes(1);
});

it("updates only the independent copy and keeps its source reference", async () => {
	const copied = copyVisualPlanGeometry({ id: planId, version: 1, geometry });
	jest
		.mocked(prisma.constructionPlan.findFirst)
		.mockResolvedValue(stored({ id: linkedId, visualAreas: copied }) as never);
	jest.mocked(prisma.constructionPlan.findUniqueOrThrow).mockResolvedValue(
		stored({
			id: linkedId,
			quantity: 125,
			version: 2,
			visualAreas: copied,
		}) as never,
	);
	await persistVisualPlan("user", {
		...input,
		id: linkedId,
		version: 1,
		quantity: 125,
		geometry: copied,
	});
	expect(prisma.constructionPlan.updateMany).toHaveBeenCalledTimes(1);
	expect(prisma.constructionPlan.updateMany).toHaveBeenCalledWith({
		where: expect.objectContaining({ id: linkedId }),
		data: expect.objectContaining({
			quantity: 125,
			visualAreas: expect.objectContaining({ copiedFrom: copied.copiedFrom }),
		}),
	});
	await expect(
		persistVisualPlan("user", {
			...input,
			id: linkedId,
			version: 1,
			geometry: { ...copied, copiedFrom: undefined },
		}),
	).rejects.toThrow(/avotu nevar mainīt/);
});

it("creates every work with one measured area and returns the same tasks on retry", async () => {
	const visualAreas = { ...sharedGeometry, mutationId: linkedMutationId };
	const primary = stored({ visualAreas });
	const linked = stored({ id: linkedId, work: "Smilts", visualAreas });
	jest
		.mocked(prisma.constructionPlan.create)
		.mockResolvedValueOnce(primary as never)
		.mockResolvedValueOnce(linked as never);
	const result = await persistVisualPlan("user", linkedInput);
	expect(result.plan).toMatchObject({
		id: planId,
		quantity: 100,
		geometry: visualAreas,
	});
	expect(result.linkedPlans).toMatchObject([
		{ id: linkedId, work: "Smilts", quantity: 100, geometry: visualAreas },
	]);
	expect(prisma.constructionPlan.create).toHaveBeenNthCalledWith(2, {
		data: expect.objectContaining({
			id: linkedId,
			work: "Smilts",
			quantity: 100,
			visualAreas,
		}),
	});
	expect(prisma.$transaction).toHaveBeenCalledTimes(1);
	expect(prisma.constructionPlanRevision.create).toHaveBeenCalledTimes(2);

	jest
		.mocked(prisma.constructionPlan.findFirst)
		.mockResolvedValue(primary as never);
	jest
		.mocked(prisma.constructionPlan.findMany)
		.mockResolvedValueOnce([linked] as never);
	expect(await persistVisualPlan("user", linkedInput)).toEqual(result);
	expect(prisma.constructionPlan.create).toHaveBeenCalledTimes(2);
});

it("checks every selected work before writing and rejects manual shared quantities", async () => {
	await expect(
		persistVisualPlan("user", {
			...linkedInput,
			geometry: { ...sharedGeometry, quantitySource: "manual" },
		}),
	).rejects.toThrow(/laukuma/);
	const existingId = "99999999-9999-4999-8999-999999999999";
	jest
		.mocked(prisma.constructionPlan.findMany)
		.mockResolvedValueOnce([
			stored({ id: existingId, work: "Smilts" }),
		] as never);
	await expect(persistVisualPlan("user", linkedInput)).rejects.toMatchObject({
		conflict: { id: existingId, work: "Smilts" },
	});
	expect(prisma.constructionPlan.create).not.toHaveBeenCalled();
});

it("updates linked geometry and quantity without replacing another work's details", async () => {
	const updatedGeometry = {
		...sharedGeometry,
		areas: [{ ...geometry.areas[0], id: "edited" }],
	};
	const linkedGeometry = {
		...sharedGeometry,
		notes: "Norādījumi otrajam darbam.",
	};
	const linked = stored({
		id: linkedId,
		work: "Smilts",
		version: 3,
		visualAreas: linkedGeometry,
		archivedAt: new Date("2026-10-15"),
		startDate: new Date("2026-10-16"),
	});
	jest
		.mocked(prisma.constructionPlan.findFirst)
		.mockResolvedValue(stored({ visualAreas: sharedGeometry }) as never);
	jest
		.mocked(prisma.constructionPlan.findMany)
		.mockResolvedValueOnce([linked] as never);
	jest
		.mocked(prisma.constructionPlan.findUniqueOrThrow)
		.mockResolvedValueOnce(
			stored({
				version: 2,
				quantity: 150,
				visualAreas: updatedGeometry,
			}) as never,
		)
		.mockResolvedValueOnce({
			...linked,
			version: 4,
			quantity: 150,
			visualAreas: { ...linkedGeometry, areas: updatedGeometry.areas },
		} as never);
	const result = await persistVisualPlan("user", {
		...input,
		id: planId,
		version: 1,
		quantity: 150,
		geometry: updatedGeometry,
	});
	expect(result.linkedPlans).toMatchObject([
		{
			id: linkedId,
			work: "Smilts",
			startDate: "2026-10-16",
			quantity: 150,
			geometry: { areas: updatedGeometry.areas, notes: linkedGeometry.notes },
		},
	]);
	expect(prisma.constructionPlan.updateMany).toHaveBeenNthCalledWith(2, {
		where: expect.objectContaining({ id: linkedId, version: 3 }),
		data: {
			quantity: 150,
			visualAreas: { ...linkedGeometry, areas: updatedGeometry.areas },
			geometryReviewRequired: false,
			updatedBy: "user",
			version: { increment: 1 },
		},
	});
});

it("uses the client plan ID and returns a confirmed retry without creating another plan or revision", async () => {
	const mutationId = "77777777-7777-4777-8777-777777777777";
	const request = { ...input, clientId: planId, mutationId };
	const row = stored({ visualAreas: { ...geometry, mutationId } });
	jest.mocked(prisma.constructionPlan.create).mockResolvedValue(row as never);
	const { plan: first } = await persistVisualPlan("user", request);
	expect(first).toMatchObject({
		id: planId,
		version: 1,
		progress: { actualQuantity: 0 },
	});
	expect(prisma.constructionPlan.create).toHaveBeenCalledWith({
		data: expect.objectContaining({
			id: planId,
			visualAreas: { ...geometry, mutationId },
		}),
	});
	jest
		.mocked(prisma.constructionPlan.findFirst)
		.mockResolvedValue(row as never);
	expect((await persistVisualPlan("user", request)).plan).toEqual(first);
	expect(prisma.constructionPlan.create).toHaveBeenCalledTimes(1);
	expect(prisma.constructionPlanRevision.create).toHaveBeenCalledTimes(1);
	expect(prisma.constructionPlan.updateMany).not.toHaveBeenCalled();
});

it("recognizes an update whose acknowledgement was lost without incrementing the version again", async () => {
	const mutationId = "77777777-7777-4777-8777-777777777777";
	const row = stored({ version: 2, visualAreas: { ...geometry, mutationId } });
	jest
		.mocked(prisma.constructionPlan.findFirst)
		.mockResolvedValue(row as never);
	const { plan: result } = await persistVisualPlan("user", {
		...input,
		id: planId,
		version: 1,
		mutationId,
	});
	expect(result.version).toBe(2);
	expect(prisma.constructionPlan.updateMany).not.toHaveBeenCalled();
	expect(prisma.constructionPlanRevision.create).not.toHaveBeenCalled();
	expect(loadVisualDrawing).toHaveBeenCalledWith("user", siteId, drawingId);
});

it("rejects a reused client ID with a different payload and still enforces stale update versions", async () => {
	const mutationId = "77777777-7777-4777-8777-777777777777";
	jest
		.mocked(prisma.constructionPlan.findFirst)
		.mockResolvedValue(
			stored({ visualAreas: { ...geometry, mutationId } }) as never,
		);
	await expect(
		persistVisualPlan("user", {
			...input,
			clientId: planId,
			mutationId,
			quantity: 200,
		}),
	).rejects.toThrow(/identifikatoru/);
	jest
		.mocked(prisma.constructionPlan.updateMany)
		.mockResolvedValue({ count: 0 });
	await expect(
		persistVisualPlan("user", {
			...input,
			id: planId,
			version: 1,
			mutationId: "88888888-8888-4888-8888-888888888888",
		}),
	).rejects.toThrow(/jau ir mainīts/);
});

function stored(overrides: Record<string, unknown> = {}) {
	return {
		id: planId,
		siteId,
		planType: "visual_milestone",
		version: 1,
		visualDrawingId: drawingId,
		work: "XPS",
		location: "1. stāvs",
		unit: "m²",
		quantity: 100,
		startDate: new Date("2026-10-12"),
		date: new Date("2026-10-18"),
		visualPlanningContactId: null,
		matchKey: '["xps","1. stāvs","m2"]',
		visualAreas: geometry,
		geometryReviewRequired: false,
		archivedAt: null,
		archivedBy: null,
		createdBy: "user",
		updatedBy: "user",
		createdAt: new Date("2026-10-11"),
		updatedAt: new Date("2026-10-11"),
		...overrides,
	};
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(prisma.constructionPlan.findFirst).mockResolvedValue(null);
	jest.mocked(organizationPlanningContacts).mockResolvedValue([]);
	jest.useFakeTimers().setSystemTime(new Date("2026-10-15T10:00:00Z"));
	jest.mocked(loadVisualDrawing).mockResolvedValue({
		row: { organizationId },
		drawing: { state: { location: "1. stāvs" } },
	} as never);
	jest.mocked(requireVisualAccess).mockResolvedValue({
		userId: "user",
		siteId,
		organizationId,
	});
	jest.mocked(prisma.site.findFirst).mockResolvedValue({
		siteDiaryRecordsMap: {
			Works: { DropDownOptions: { XPS: "XPS", Smilts: "Smilts" } },
			Units: { DropDownOptions: { m2: "m²", m3: "m³" } },
			otherSettings: {
				defaultConstructionProductivity: {
					version: 4,
					works: [{ work: "XPS", unit: "m²", laborNormHoursPerUnit: null }],
				},
			},
		},
	} as never);
	jest
		.mocked(prisma.$transaction)
		.mockImplementation((async (callback: (tx: typeof prisma) => unknown) =>
			callback(prisma)) as never);
	jest.mocked(prisma.constructionPlan.findMany).mockResolvedValue([]);
	jest
		.mocked(prisma.constructionPlan.create)
		.mockResolvedValue(stored() as never);
	jest
		.mocked(prisma.constructionPlan.updateMany)
		.mockResolvedValue({ count: 1 });
	jest
		.mocked(prisma.constructionPlan.findUniqueOrThrow)
		.mockResolvedValue(stored() as never);
	jest
		.mocked(prisma.constructionPlanRevision.create)
		.mockResolvedValue({} as never);
	jest.mocked(prisma.sitediaryrecords.findMany).mockResolvedValue([]);
	jest.mocked(prisma.visualPlanningContact.findMany).mockResolvedValue([]);
	jest.mocked(prisma.visualPlanningContact.findFirst).mockResolvedValue(null);
	jest.mocked(prisma.whatsAppTaskSend.findMany).mockResolvedValue([]);
});

afterEach(() => jest.useRealTimers());

it("stores organization contact references without creating duplicate project contacts", async () => {
	jest.mocked(organizationPlanningContacts).mockResolvedValue([
		{
			id: "member:user-1",
			name: "Anna Bērziņa",
			phone: "37120000000",
			archivedAt: null,
		},
	]);
	jest
		.mocked(prisma.constructionPlan.create)
		.mockImplementation((async (args: { data: Record<string, unknown> }) =>
			stored(args.data)) as never);
	const { plan: result } = await persistVisualPlan("user", {
		...input,
		contactId: "member:user-1",
	});
	expect(result.contactId).toBe("member:user-1");
	expect(prisma.constructionPlan.create).toHaveBeenCalledWith(
		expect.objectContaining({
			data: expect.objectContaining({
				visualPlanningContactId: null,
				visualAreas: expect.objectContaining({
					organizationContact: "member:user-1",
				}),
			}),
		}),
	);
	expect(organizationPlanningContacts).toHaveBeenCalledWith(organizationId);
});

it("rejects contacts not returned by the authorized organization's settings and clears obsolete JSON references", async () => {
	await expect(
		persistVisualPlan("user", { ...input, contactId: "member:foreign" }),
	).rejects.toThrow("organizācijas kontakts");
	expect(prisma.$transaction).not.toHaveBeenCalled();
	await persistVisualPlan("user", {
		...input,
		contactId: null,
		geometry: { ...geometry, organizationContact: "member:old" },
	});
	const create = jest.mocked(prisma.constructionPlan.create).mock.calls[0][0];
	expect(create.data.visualAreas).not.toHaveProperty("organizationContact");
});

it("preserves project section assignments in stored geometry and audit revisions", async () => {
	const site = await prisma.site.findFirst({ where: { id: siteId } });
	const config = site?.siteDiaryRecordsMap as Record<string, unknown>;
	jest.mocked(prisma.site.findFirst).mockResolvedValue({
		siteDiaryRecordsMap: {
			...config,
			otherSettings: {
				...(config.otherSettings as object),
				limeniVisualSections: ["A"],
			},
		},
	} as never);
	const selected = { ...geometry, section: "A" };
	jest
		.mocked(prisma.constructionPlan.create)
		.mockResolvedValue(stored({ visualAreas: selected }) as never);
	expect(
		(await persistVisualPlan("user", { ...input, geometry: selected })).plan,
	).toMatchObject({ geometry: selected });
	expect(prisma.constructionPlan.create).toHaveBeenCalledWith({
		data: expect.objectContaining({ visualAreas: selected }),
	});
	expect(prisma.constructionPlanRevision.create).toHaveBeenCalledWith(
		expect.objectContaining({
			data: expect.objectContaining({
				snapshot: expect.objectContaining({ geometry: selected }),
			}),
		}),
	);
});

it("rejects sections that do not belong to the project before any plan write", async () => {
	await expect(
		persistVisualPlan("user", {
			...input,
			geometry: { ...geometry, section: "Unknown" },
		}),
	).rejects.toThrow("sekciju");
	expect(prisma.constructionPlan.create).not.toHaveBeenCalled();
});

it("creates a visual milestone and its audit snapshot in one transaction", async () => {
	const { plan: result } = await persistVisualPlan("user", input);
	expect(result).toMatchObject({ id: planId, work: "XPS", quantity: 100 });
	expect(prisma.constructionPlan.create).toHaveBeenCalledWith({
		data: expect.objectContaining({
			siteId,
			planType: "visual_milestone",
			startDate: new Date("2026-10-12"),
			date: new Date("2026-10-18"),
			visualDrawingId: drawingId,
			visualAreas: geometry,
		}),
	});
	expect(prisma.constructionPlanRevision.create).toHaveBeenCalledWith({
		data: expect.objectContaining({
			planId,
			version: 1,
			action: "create",
			actorId: "user",
		}),
	});
});

it("assigns only a contact that belongs to the same project", async () => {
	const contactId = "55555555-5555-4555-8555-555555555555";
	jest.mocked(prisma.visualPlanningContact.findFirst).mockResolvedValue({
		archivedAt: null,
	} as never);
	jest
		.mocked(prisma.constructionPlan.create)
		.mockResolvedValue(stored({ visualPlanningContactId: contactId }) as never);

	const { plan: result } = await persistVisualPlan("user", {
		...input,
		contactId,
	});

	expect(prisma.visualPlanningContact.findFirst).toHaveBeenCalledWith({
		where: { id: contactId, siteId },
		select: { archivedAt: true },
	});
	expect(prisma.constructionPlan.create).toHaveBeenCalledWith({
		data: expect.objectContaining({ visualPlanningContactId: contactId }),
	});
	expect(result.contactId).toBe(contactId);
});

it("rejects an overlapping active item and returns the conflicting plan", async () => {
	jest.mocked(prisma.constructionPlan.findMany).mockResolvedValue([
		stored({
			id: "44444444-4444-4444-8444-444444444444",
			startDate: new Date("2026-10-18"),
			date: new Date("2026-10-20"),
		}),
	] as never);
	await expect(persistVisualPlan("user", input)).rejects.toMatchObject({
		constructor: VisualPlanConflictError,
		conflict: { id: "44444444-4444-4444-8444-444444444444" },
	});
	expect(prisma.constructionPlan.create).not.toHaveBeenCalled();
});

it("updates only the expected active version and records the new revision", async () => {
	jest
		.mocked(prisma.constructionPlan.findUniqueOrThrow)
		.mockResolvedValue(stored({ version: 2, quantity: 125 }) as never);
	const { plan: result } = await persistVisualPlan("user", {
		...input,
		id: planId,
		version: 1,
		quantity: 125,
	});
	expect(result).toMatchObject({ version: 2, quantity: 125 });
	expect(prisma.constructionPlan.updateMany).toHaveBeenCalledWith({
		where: {
			id: planId,
			siteId,
			planType: "visual_milestone",
			version: 1,
			archivedAt: null,
		},
		data: expect.objectContaining({ version: { increment: 1 } }),
	});
	expect(prisma.constructionPlanRevision.create).toHaveBeenCalledWith({
		data: expect.objectContaining({ action: "update", version: 2 }),
	});
});

it("loads live progress from the start date and respects factual quantities", async () => {
	jest
		.mocked(prisma.constructionPlan.findMany)
		.mockResolvedValue([stored()] as never);
	jest.mocked(prisma.visualPlanningContact.findMany).mockResolvedValue([
		{
			id: "55555555-5555-4555-8555-555555555555",
			siteId,
			name: "Anna Bērziņa",
			phone: "37120000000",
			archivedAt: null,
			createdAt: new Date("2026-10-11"),
			updatedAt: new Date("2026-10-11"),
		},
	] as never);
	jest.mocked(prisma.sitediaryrecords.findMany).mockResolvedValue([
		{
			id: "actual",
			Date: new Date("2026-10-14T10:00:00Z"),
			Works: "XPS",
			Location: "1. stāvs",
			Units: "m²",
			Amounts: 60,
			Comments_Custom_1: null,
		},
	] as never);
	jest.mocked(prisma.whatsAppTaskSend.findMany).mockResolvedValue([
		{
			id: "send-1",
			planId,
			planVersion: 1,
			recipient: "37120000000",
			message: "Pārbaudīt XPS",
			status: "sent",
			createdAt: new Date("2026-10-15T09:00:00Z"),
			completedAt: new Date("2026-10-15T09:00:02Z"),
			items: [
				{
					ordinal: 0,
					page: 1,
					section: null,
					status: "failed",
					metaMessageId: "wamid.1",
					sentAt: new Date("2026-10-15T09:00:02Z"),
					deliveredAt: new Date("2026-10-15T09:00:04Z"),
					readAt: null,
					failedAt: new Date("2026-10-15T09:01:00Z"),
					providerError:
						'[{"code":131042,"error_data":{"details":"Message failed because of errors related to your payment method."}}]',
				},
			],
		},
	] as never);
	const result = await listVisualPlans("user", siteId, drawingId);
	expect(result.plans[0]).toMatchObject({
		id: planId,
		progress: {
			actualIds: ["actual"],
			actualQuantity: 60,
			progressPercent: 60,
			status: "active",
		},
		whatsAppSends: [
			expect.objectContaining({
				id: "send-1",
				recipient: "37120000000",
				createdAt: "2026-10-15T09:00:00.000Z",
				items: [
					expect.objectContaining({
						status: "failed",
						metaMessageId: "wamid.1",
						failedAt: "2026-10-15T09:01:00.000Z",
						failureReason:
							"Meta maksājuma metode nav derīga vai nav aktivizēta.",
					}),
				],
			}),
		],
	});
	expect(result.contacts).toEqual([]);
	expect(prisma.sitediaryrecords.findMany).toHaveBeenCalledWith(
		expect.objectContaining({
			where: expect.objectContaining({
				siteId,
				organizationId,
				archivedAt: null,
			}),
		}),
	);
	expect(getDefaultConstructionQuantityComparison).toBeDefined();
});

it("explains an asynchronous Meta reply-window rejection in the send history", async () => {
	jest
		.mocked(prisma.constructionPlan.findMany)
		.mockResolvedValue([stored()] as never);
	jest.mocked(prisma.whatsAppTaskSend.findMany).mockResolvedValue([
		{
			id: "failed-send",
			planId,
			planVersion: 1,
			recipient: "37120000000",
			message: "Darba uzdevums",
			status: "failed",
			createdAt: new Date(),
			completedAt: new Date(),
			items: [
				{
					ordinal: 0,
					page: 1,
					section: null,
					status: "failed",
					metaMessageId: "wamid.failed",
					sentAt: new Date(),
					deliveredAt: null,
					readAt: null,
					failedAt: new Date(),
					providerError: '[{"code":131047,"title":"Re-engagement message"}]',
				},
			],
		},
	] as never);
	const result = await listVisualPlans("user", siteId, drawingId);
	expect(result.plans[0].whatsAppSends[0].items[0].failureReason).toMatch(
		/24 stundu.*apstiprināto WhatsApp veidni/,
	);
});

it("archives without deleting and restores only when no active item conflicts", async () => {
	jest
		.mocked(prisma.constructionPlan.findUniqueOrThrow)
		.mockResolvedValueOnce(
			stored({
				version: 2,
				archivedAt: new Date("2026-10-15T10:00:00Z"),
			}) as never,
		)
		.mockResolvedValueOnce(stored({ version: 3 }) as never);
	const archived = await archiveVisualPlan("user", {
		siteId,
		id: planId,
		version: 1,
	});
	expect(archived.archivedAt).toBe("2026-10-15T10:00:00.000Z");
	expect(prisma.constructionPlan.updateMany).toHaveBeenCalledWith(
		expect.objectContaining({
			data: expect.objectContaining({
				archivedBy: "user",
				version: { increment: 1 },
			}),
		}),
	);
	jest
		.mocked(prisma.constructionPlan.findFirst)
		.mockResolvedValueOnce(
			stored({ version: 2, archivedAt: new Date() }) as never,
		)
		.mockResolvedValueOnce(null);
	jest.mocked(prisma.constructionPlan.findMany).mockResolvedValue([]);
	const restored = await restoreVisualPlan("user", {
		siteId,
		id: planId,
		version: 2,
	});
	expect(restored).toMatchObject({ version: 3, archivedAt: null });
	expect(prisma.constructionPlanRevision.create).toHaveBeenLastCalledWith({
		data: expect.objectContaining({ action: "restore", version: 3 }),
	});
});

it("recalls only the sender's latest successful contact across project floors", async () => {
	const send = (
		id: string,
		senderUserId: string,
		status: string,
		siteContact: string | null,
	) => ({
		id,
		planId: "another-floor-plan",
		senderUserId,
		status,
		siteContact,
		createdAt: new Date("2026-12-10T12:00:00Z"),
		items: [],
	});
	jest
		.mocked(prisma.whatsAppTaskSend.findMany)
		.mockResolvedValue([
			send("newest-failed", "user", "failed", "Failed value"),
			send("in-progress", "user", "processing", "Queued value"),
			send("legacy", "user", "sent", null),
			send("empty", "user", "sent", ""),
			send("previous", "user", "sent", "Previous contact"),
			send("different-user", "another-user", "sent", "Another contact"),
		] as never);
	const project = await loadVisualPlanningProjectData(siteId, organizationId);
	expect(
		visualPlansForLocation("1. stāvs", project, "user").lastWhatsAppSiteContact,
	).toMatchObject({ value: "", sendId: "empty" });
	expect(
		visualPlansForLocation("2. stāvs", project, "another-user")
			.lastWhatsAppSiteContact,
	).toMatchObject({ value: "Another contact" });
	expect(
		visualPlansForLocation("1. stāvs", project, "first-time-user")
			.lastWhatsAppSiteContact,
	).toBeNull();
});

it("reads project planning once and derives every floor without more queries", async () => {
	jest
		.mocked(prisma.constructionPlan.findMany)
		.mockResolvedValue([
			stored({ actualStartDate: new Date("2026-10-10") }),
			stored({ id: "floor-two", location: "2. stāvs" }),
		] as never);
	const project = await loadVisualPlanningProjectData(siteId, organizationId);
	const first = visualPlansForLocation("1. stāvs", project, "user");
	const second = visualPlansForLocation("2. stāvs", project, "user");
	expect(first.location).toBe("1. stāvs");
	expect(second.location).toBe("2. stāvs");
	expect(first.plans.map((plan) => plan.id)).toEqual([planId]);
	expect(second.plans.map((plan) => plan.id)).toEqual(["floor-two"]);
	expect(first.plans[0].progress.actualStartDate).toBe("2026-10-10");
	expect(second.plans[0].progress.actualStartDate).toBeNull();
	for (const query of [
		prisma.site.findFirst,
		prisma.constructionPlan.findMany,
		prisma.visualPlanningContact.findMany,
		organizationPlanningContacts,
		prisma.sitediaryrecords.findMany,
		prisma.whatsAppTaskSend.findMany,
	])
		expect(query).toHaveBeenCalledTimes(1);
});

it("persists a reported start separately and validates dates against progress", async () => {
	const actualStartDate = "2026-10-11";
	jest
		.mocked(prisma.constructionPlan.findFirst)
		.mockResolvedValue(stored() as never);
	jest.mocked(prisma.constructionPlanProgress.findMany).mockResolvedValue([]);
	const request = { siteId, planId, actualStartDate };
	await expect(persistPlanProgress("user", request)).resolves.toMatchObject({
		actualStartDate,
		entries: [],
	});
	expect(prisma.constructionPlanProgress.create).not.toHaveBeenCalled();
	expect(prisma.constructionPlan.update).toHaveBeenCalledWith({
		where: { id: planId },
		data: {
			actualStartDate: new Date(actualStartDate),
			updatedAt: expect.any(Date),
		},
		select: { id: true },
	});
	await expect(
		persistPlanProgress("user", {
			...request,
			date: "2026-10-10",
			percent: 25,
		}),
	).rejects.toThrow("Izpildes datums ir pirms faktiskā sākuma.");
	expect(prisma.constructionPlanProgress.create).not.toHaveBeenCalled();

	const date = "2026-10-14";
	const progress = {
		id: "report",
		date: new Date(date),
		percent: 100,
		version: 1,
	};
	jest
		.mocked(prisma.constructionPlanProgress.findMany)
		.mockResolvedValue([progress] as never);
	await expect(
		persistPlanProgress("user", { ...request, date, percent: 100 }),
	).resolves.toMatchObject({
		actualStartDate,
		entries: [{ ...progress, date }],
	});
	expect(prisma.constructionPlanProgress.create).toHaveBeenCalledWith({
		data: { planId, date: new Date(date), percent: 100, updatedBy: "user" },
	});
	await expect(
		persistPlanProgress("user", { ...request, actualStartDate: "2026-10-15" }),
	).rejects.toThrow("Faktiskais sākums ir pēc pabeigšanas datuma.");
	expect(prisma.constructionPlan.update).toHaveBeenCalledTimes(2);
});

it("preserves schedule dependencies during a drawing edit and prevents bypassing linked dates", async () => {
	const previous = stored({
		visualAreas: { ...geometry, predecessorIds: [linkedId] },
	});
	jest
		.mocked(prisma.constructionPlan.findFirst)
		.mockResolvedValueOnce(previous as never);
	await persistVisualPlan("user", {
		...input,
		id: planId,
		version: 1,
		geometry: { ...geometry, predecessorIds: [siteId] },
	});
	expect(prisma.constructionPlan.updateMany).toHaveBeenCalledWith(
		expect.objectContaining({
			data: expect.objectContaining({
				visualAreas: expect.objectContaining({ predecessorIds: [linkedId] }),
			}),
		}),
	);
	jest
		.mocked(prisma.constructionPlan.findFirst)
		.mockResolvedValueOnce(previous as never)
		.mockResolvedValueOnce({ id: linkedId } as never);
	await expect(
		persistVisualPlan("user", {
			...input,
			id: planId,
			version: 1,
			startDate: "2026-10-10",
		}),
	).rejects.toThrow("Grafiks");
	expect(prisma.constructionPlan.updateMany).toHaveBeenCalledTimes(1);
});
