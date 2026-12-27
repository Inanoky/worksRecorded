/** @jest-environment node */

import sharp from "sharp";
import * as XLSX from "xlsx";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import {
	listSbStommeWorkerProjects,
	readApprovedProjectActor,
} from "@/flows/sbstomme-construction/access";
import { readSbStommeOwnerAccess } from "@/flows/sbstomme-construction/owner-access";
import { getAuthorizedProjectSite } from "@/lib/projects/authorized-project-site";
import { requireUser } from "@/lib/utils/requireUser";
import { GET, PATCH, POST } from "./route";

const mockTx = {
	flowAssignment: { findUnique: jest.fn() },
	user: { findFirst: jest.fn(), findMany: jest.fn() },
	workers: { findMany: jest.fn() },
	sbStommeProjectMember: { findMany: jest.fn() },
	site: { findMany: jest.fn() },
	sbStommeToolPhoto: {
		findFirst: jest.fn(),
		upsert: jest.fn(),
		deleteMany: jest.fn(),
	},
	sbStommeToolChange: { createMany: jest.fn() },
	sbStommeTool: {
		findFirst: jest.fn(),
		create: jest.fn(),
		findMany: jest.fn(),
		createManyAndReturn: jest.fn(),
		updateMany: jest.fn(),
	},
	sbStommeToolMovement: {
		create: jest.fn(),
		createMany: jest.fn(),
		findFirst: jest.fn(),
	},
	sbStommeToolAssignment: { createMany: jest.fn(), groupBy: jest.fn() },
	sbStommeToolTransferRequest: {
		findFirst: jest.fn(),
		findMany: jest.fn(),
		updateMany: jest.fn(),
	},
};
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		$transaction: (task: (tx: typeof mockTx) => unknown) => task(mockTx),
	},
}));
jest.mock("@/lib/utils/requireUser", () => ({ requireUser: jest.fn() }));
jest.mock("@/lib/projects/authorized-project-site", () => ({
	getAuthorizedProjectSite: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/access", () => ({
	listSbStommeWorkerProjects: jest.fn(),
	readApprovedProjectActor: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/owner-access", () => ({
	readSbStommeOwnerAccess: jest.fn(),
}));

const site = {
	id: "site",
	organizationId: "org",
	name: "Objekts A",
	siteDiaryRecordsMap: {},
	bisCaseId: null,
	bisCaseNumber: null,
	organization: null,
};
const assignment = {
	organizationId: "org",
	flowModuleKey: "sbstomme-construction",
	enabled: true,
};
const context = { params: Promise.resolve({ siteId: "site" }) };
const url = "https://example.test/api/sites/site/sbstomme/tools";

const bulkIds = [
	"d7d2c026-15cc-46de-aebf-0d7b99bca56a",
	"cc58416e-668e-4a47-a69a-342fe8381657",
];
function sendBulk(input: unknown) {
	return PATCH(
		new Request(url, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(input),
		}),
		context,
	);
}

function sendWorkbook(mode: "preview" | "import", selection?: string[]) {
	const workbook = XLSX.utils.book_new();
	XLSX.utils.book_append_sheet(
		workbook,
		XLSX.utils.aoa_to_sheet([
			["Instrumenta nosaukums", "Sērijas nr", "Atrašanās vieta"],
			["Urbis", "123", "Objekts A"],
		]),
		"Instrumenti",
	);
	const bytes = XLSX.write(workbook, {
		type: "array",
		bookType: "xlsx",
	}) as ArrayBuffer;
	const form = new FormData();
	form.set("file", new File([bytes], "instrumenti.xlsx"));
	form.set("mode", mode);
	if (selection) form.set("selection", JSON.stringify(selection));
	return POST(new Request(url, { method: "POST", body: form }), context);
}

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(requireUser).mockResolvedValue({ id: "manager" } as never);
	jest.mocked(getAuthorizedProjectSite).mockResolvedValue(site);
	jest.mocked(readApprovedProjectActor).mockResolvedValue({
		organizationId: "org",
		actor: { role: "foreman", siteId: "site", userId: "manager" },
	});
	jest.mocked(readSbStommeOwnerAccess).mockResolvedValue(null);
	mockTx.flowAssignment.findUnique.mockResolvedValue(assignment);
	mockTx.user.findFirst.mockResolvedValue({
		firstName: "Testa",
		lastName: "Vadītājs",
	});
	mockTx.site.findMany.mockImplementation(({ where }) =>
		Promise.resolve(where.userId ? [] : [{ id: "site", name: "Objekts A" }]),
	);
	mockTx.user.findMany.mockResolvedValue([]);
	mockTx.workers.findMany.mockResolvedValue([]);
	mockTx.sbStommeProjectMember.findMany.mockResolvedValue([
		{
			siteId: "site",
			role: "foreman",
			approvedAt: new Date(),
			approvedByUserId: "boss",
		},
	]);
	mockTx.sbStommeTool.findMany.mockResolvedValue([]);
});

it.each(["approved", "declined", "duplicate", "revoked", "already-approved"])(
	"processes a WhatsApp registration only after permitted approval (%s)",
	async (scenario) => {
		const requestId = "c9ec7a5a-9ea1-4913-97ac-88c8d92c5ef3";
		const decision = scenario === "declined" ? "declined" : "approved";
		jest
			.mocked(listSbStommeWorkerProjects)
			.mockResolvedValue(
				scenario === "revoked"
					? []
					: [{ id: site.id, name: site.name, language: "lv" }],
			);
		mockTx.sbStommeToolTransferRequest.findFirst.mockResolvedValue({
			id: requestId,
			status: scenario === "already-approved" ? "approved" : "pending",
			workerId: "worker",
			destinationKind: "project",
			items: [
				{
					id: bulkIds[0],
					name: "Urbis",
					serialNumber: "0007",
					revision: 1,
					fromLocation: "Jauns instruments",
					registration: { manufacturer: "Hilti", model: "TE-6" },
				},
			],
		});
		mockTx.sbStommeToolTransferRequest.updateMany.mockResolvedValue({
			count: 1,
		});
		mockTx.sbStommeTool.create.mockResolvedValue({ id: "registered" });
		if (scenario === "duplicate")
			mockTx.sbStommeTool.findMany.mockResolvedValue([
				{ serialNumber: "00 07" },
			]);
		const response = await PATCH(
			new Request(url, {
				method: "PATCH",
				body: JSON.stringify({
					action: "decide-transfer",
					decision,
					requestId,
				}),
			}),
			context,
		);
		expect(response.status).toBe(
			["revoked", "duplicate"].includes(scenario) ? 409 : 200,
		);
		if (scenario !== "approved") {
			expect(mockTx.sbStommeTool.create).not.toHaveBeenCalled();
			expect(mockTx.sbStommeToolMovement.create).not.toHaveBeenCalled();
			return;
		}
		expect(mockTx.sbStommeTool.create).toHaveBeenCalledWith(
			expect.objectContaining({
				data: expect.objectContaining({
					organizationId: "org",
					locationSiteId: site.id,
					serialNumber: "0007",
					manufacturer: "Hilti",
					model: "TE-6",
				}),
			}),
		);
		expect(mockTx.sbStommeToolMovement.create).toHaveBeenCalledWith(
			expect.objectContaining({
				data: expect.objectContaining({
					toolId: "registered",
					transferRequestId: requestId,
					actorId: "manager",
				}),
			}),
		);
		expect(mockTx.sbStommeToolTransferRequest.updateMany).toHaveBeenCalledWith(
			expect.objectContaining({
				data: expect.objectContaining({
					status: "approved",
					items: [expect.objectContaining({ outcome: "registered" })],
				}),
			}),
		);
	},
);

it("exposes the organization inventory to an approved foreman", async () => {
	const response = await GET(new Request(url), context);
	expect(response.status).toBe(200);
	expect(response.headers.get("Cache-Control")).toBe("private, no-store");
	expect(await response.json()).toEqual({
		projects: [{ id: "site", name: "Objekts A" }],
		people: [],
		tools: [],
		transferRequestsEnabled: true,
	});
	expect(mockTx.sbStommeTool.findMany).toHaveBeenCalledWith(
		expect.objectContaining({ where: { organizationId: "org" } }),
	);
});

it.each([
	{ case: "normal", revision: 1, legacy: false, allowed: true, moved: false },
	{
		case: "revoked access",
		revision: 1,
		legacy: false,
		allowed: false,
		moved: false,
	},
	{
		case: "responsible person changed",
		revision: 2,
		legacy: false,
		allowed: true,
		moved: false,
	},
	{
		case: "responsible person changed on an older request",
		revision: 2,
		legacy: true,
		allowed: true,
		moved: false,
	},
	{
		case: "instrument moved after submission",
		revision: 2,
		legacy: false,
		allowed: false,
		moved: true,
	},
])(
	"checks a cross-project request at its receiving project when $case",
	async ({ case: scenario, revision, legacy, allowed, moved }) => {
		const requestId = "c9ec7a5a-9ea1-4913-97ac-88c8d92c5ef3";
		const receiving = {
			id: "receiving",
			name: "Objekts B",
			language: "lv",
		} as const;
		const sending = { id: site.id, name: site.name, language: "lv" } as const;
		const tool = {
			id: bulkIds[0],
			revision,
			name: "Urbis",
			model: "TE-6",
			manufacturer: "Hilti",
			serialNumber: "123",
			locationKind: "project",
			locationSiteId: sending.id,
			locationName: sending.name,
			writtenOffAt: null,
			responsiblePerson: "Jaunais atbildīgais",
			responsiblePersonKey: "worker:new",
		};
		jest
			.mocked(getAuthorizedProjectSite)
			.mockResolvedValue({ ...site, ...receiving });
		jest.mocked(readApprovedProjectActor).mockResolvedValue({
			organizationId: "org",
			actor: { role: "foreman", siteId: receiving.id, userId: "manager" },
		});
		jest
			.mocked(listSbStommeWorkerProjects)
			.mockResolvedValue(
				scenario === "revoked access" ? [receiving] : [sending, receiving],
			);
		mockTx.site.findMany.mockResolvedValue([sending, receiving]);
		mockTx.sbStommeToolTransferRequest.findFirst.mockResolvedValue({
			id: requestId,
			status: "pending",
			workerId: "worker",
			destinationKind: "project",
			createdAt: new Date("2026-12-25T10:00:00Z"),
			items: [
				{
					id: tool.id,
					revision: 1,
					name: tool.name,
					serialNumber: tool.serialNumber,
					fromLocation: sending.name,
					...(legacy
						? {}
						: {
								snapshot: {
									model: tool.model,
									manufacturer: tool.manufacturer,
									locationKind: "project",
									locationSiteId: sending.id,
								},
							}),
				},
			],
		});
		mockTx.sbStommeTool.findMany.mockResolvedValue(
			scenario === "revoked access" ? [] : [tool],
		);
		mockTx.sbStommeToolMovement.findFirst.mockResolvedValue(
			moved ? { id: "another-move" } : null,
		);
		mockTx.sbStommeToolAssignment.groupBy.mockResolvedValue([
			{ toolId: tool.id, _count: { _all: 1 } },
		]);
		mockTx.sbStommeToolTransferRequest.updateMany.mockResolvedValue({
			count: 1,
		});
		mockTx.sbStommeTool.updateMany.mockResolvedValue({ count: 1 });
		const response = await PATCH(
			new Request(url, {
				method: "PATCH",
				body: JSON.stringify({
					action: "decide-transfer",
					requestId,
					decision: "approved",
				}),
			}),
			{ params: Promise.resolve({ siteId: receiving.id }) },
		);
		expect(mockTx.sbStommeToolTransferRequest.findFirst).toHaveBeenCalledWith(
			expect.objectContaining({
				where: expect.objectContaining({ id: requestId, siteId: receiving.id }),
			}),
		);
		expect(response.status).toBe(allowed ? 200 : 409);
		if (!allowed) {
			expect(
				mockTx.sbStommeToolTransferRequest.updateMany,
			).not.toHaveBeenCalled();
			expect(mockTx.sbStommeTool.updateMany).not.toHaveBeenCalled();
			return;
		}
		expect(mockTx.sbStommeTool.updateMany).toHaveBeenCalledWith(
			expect.objectContaining({
				where: expect.objectContaining({ OR: [{ id: tool.id, revision }] }),
			}),
		);
		expect(
			mockTx.sbStommeTool.updateMany.mock.calls[0][0].data,
		).not.toHaveProperty("responsiblePersonKey");
		expect(mockTx.sbStommeToolMovement.createMany).toHaveBeenCalledWith({
			data: [
				expect.objectContaining({
					fromLocation: sending.name,
					toLocation: receiving.name,
					transferRequestId: requestId,
				}),
			],
		});
	},
);

it.each([
	{ locationKind: "unknown", locationName: null, fromLocation: "Nav norādīta" },
	{
		locationKind: "unmapped",
		locationName: "Vecais objekts",
		fromLocation: "Vecais objekts",
	},
])(
	"approves a move from an $locationKind location into an SB STOMME project",
	async ({ locationKind, locationName, fromLocation }) => {
		const organizationId = SB_STOMME_ORGANIZATION_ID;
		const requestId = "c9ec7a5a-9ea1-4913-97ac-88c8d92c5ef3";
		jest
			.mocked(getAuthorizedProjectSite)
			.mockResolvedValue({ ...site, organizationId });
		jest.mocked(readApprovedProjectActor).mockResolvedValue({
			organizationId,
			actor: { role: "foreman", siteId: site.id, userId: "manager" },
		});
		mockTx.flowAssignment.findUnique.mockResolvedValue({
			...assignment,
			organizationId,
		});
		jest
			.mocked(listSbStommeWorkerProjects)
			.mockResolvedValue([{ id: site.id, name: site.name, language: "lv" }]);
		const item = {
			id: bulkIds[0],
			revision: 1,
			name: "Urbis",
			serialNumber: "123",
		};
		const snapshot = {
			model: null,
			manufacturer: null,
			locationKind,
			locationSiteId: null,
		};
		mockTx.sbStommeToolTransferRequest.findFirst.mockResolvedValue({
			id: requestId,
			status: "pending",
			workerId: "worker",
			destinationKind: "project",
			createdAt: new Date(),
			items: [{ ...item, snapshot, fromLocation }],
		});
		mockTx.sbStommeTool.findMany.mockResolvedValue([
			{ ...item, ...snapshot, locationName, writtenOffAt: null },
		]);
		mockTx.sbStommeToolTransferRequest.updateMany.mockResolvedValue({
			count: 1,
		});
		mockTx.sbStommeTool.updateMany.mockResolvedValue({ count: 1 });
		const response = await sendBulk({
			action: "decide-transfer",
			requestId,
			decision: "approved",
		});
		expect(response.status).toBe(200);
		expect(mockTx.sbStommeTool.updateMany).toHaveBeenCalledWith(
			expect.objectContaining({
				where: expect.objectContaining({ organizationId, writtenOffAt: null }),
				data: expect.objectContaining({
					locationKind: "project",
					locationSiteId: site.id,
				}),
			}),
		);
		expect(mockTx.sbStommeToolMovement.createMany).toHaveBeenCalledWith({
			data: [
				expect.objectContaining({
					toolId: item.id,
					fromLocation,
					toLocation: site.name,
					transferRequestId: requestId,
				}),
			],
		});
	},
);

it("approves the remaining tools in a warehouse request and records why others were skipped", async () => {
	const requestId = "c9ec7a5a-9ea1-4913-97ac-88c8d92c5ef3";
	const otherSite = {
		id: "another-site",
		name: "Objekts B",
		language: "lv",
	} as const;
	const reviewing = { id: site.id, name: site.name, language: "lv" } as const;
	jest
		.mocked(listSbStommeWorkerProjects)
		.mockResolvedValue([reviewing, otherSite]);
	mockTx.site.findMany.mockResolvedValue([reviewing, otherSite]);
	const fromProject = {
		id: bulkIds[0],
		revision: 1,
		name: "Urbis",
		serialNumber: "123",
		model: "TE-6",
		manufacturer: "Hilti",
		locationKind: "project",
		locationSiteId: otherSite.id,
		locationName: otherSite.name,
		writtenOffAt: null,
	};
	const fromRepair = {
		...fromProject,
		id: bulkIds[1],
		serialNumber: "456",
		locationKind: "repair",
		locationSiteId: null,
		locationName: null,
	};
	const arrived = {
		...fromProject,
		id: "e7726da4-2a8b-4977-bb00-376729e7e580",
		serialNumber: "789",
	};
	const archived = {
		...fromProject,
		id: "ab3e3843-6a67-4a46-92b0-cf97675e5655",
		serialNumber: "901",
	};
	const items = [fromProject, fromRepair, arrived, archived].map((tool) => ({
		id: tool.id,
		revision: tool.revision,
		name: tool.name,
		serialNumber: tool.serialNumber,
		fromLocation: tool.locationName ?? "Remonts",
		snapshot: {
			model: tool.model,
			manufacturer: tool.manufacturer,
			locationKind: tool.locationKind,
			locationSiteId: tool.locationSiteId,
		},
	}));
	mockTx.sbStommeToolTransferRequest.findFirst.mockResolvedValue({
		id: requestId,
		status: "pending",
		workerId: "worker",
		destinationKind: "warehouse",
		createdAt: new Date("2026-12-25T10:00:00Z"),
		items,
	});
	mockTx.sbStommeTool.findMany
		.mockResolvedValueOnce([
			fromProject,
			fromRepair,
			{
				...arrived,
				revision: 2,
				locationKind: "warehouse",
				locationSiteId: null,
				locationName: null,
			},
			{ ...archived, revision: 2, writtenOffAt: new Date() },
		])
		.mockResolvedValueOnce([fromProject, fromRepair]);
	mockTx.sbStommeToolTransferRequest.updateMany.mockResolvedValue({ count: 1 });
	mockTx.sbStommeTool.updateMany.mockResolvedValue({ count: 2 });

	const response = await sendBulk({
		action: "decide-transfer",
		requestId,
		decision: "approved",
	});
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ status: "approved" });
	expect(mockTx.sbStommeToolTransferRequest.updateMany).toHaveBeenCalledWith(
		expect.objectContaining({
			data: expect.objectContaining({
				items: [
					{ ...items[0], outcome: "moved" },
					{ ...items[1], outcome: "moved" },
					{ ...items[2], outcome: "already_at_destination" },
					{ ...items[3], outcome: "written_off" },
				],
			}),
		}),
	);
	expect(mockTx.sbStommeTool.updateMany).toHaveBeenCalledWith(
		expect.objectContaining({
			where: expect.objectContaining({
				OR: [
					{ id: fromProject.id, revision: 1 },
					{ id: fromRepair.id, revision: 1 },
				],
			}),
		}),
	);
	expect(mockTx.sbStommeToolMovement.createMany).toHaveBeenCalledWith({
		data: [
			expect.objectContaining({
				toolId: fromProject.id,
				fromLocation: "Objekts B",
				toLocation: "Noliktava",
				transferRequestId: requestId,
			}),
			expect.objectContaining({
				toolId: fromRepair.id,
				fromLocation: "Remonts",
				toLocation: "Noliktava",
				transferRequestId: requestId,
			}),
		],
	});
});

it("closes a pending request with zero moves when its only tool has been written off", async () => {
	const requestId = "c9ec7a5a-9ea1-4913-97ac-88c8d92c5ef3";
	const item = {
		id: bulkIds[0],
		revision: 1,
		name: "Urbis",
		serialNumber: "123",
		fromLocation: "Noliktava",
	};
	jest
		.mocked(listSbStommeWorkerProjects)
		.mockResolvedValue([{ id: site.id, name: site.name, language: "lv" }]);
	mockTx.sbStommeToolTransferRequest.findFirst.mockResolvedValue({
		id: requestId,
		status: "pending",
		workerId: "worker",
		destinationKind: "project",
		createdAt: new Date("2026-12-25T10:00:00Z"),
		items: [item],
	});
	mockTx.sbStommeTool.findMany.mockResolvedValue([
		{
			...item,
			revision: 2,
			writtenOffAt: new Date(),
			locationKind: "warehouse",
			locationSiteId: null,
		},
	]);
	mockTx.sbStommeToolTransferRequest.updateMany.mockResolvedValue({ count: 1 });
	const response = await sendBulk({
		action: "decide-transfer",
		requestId,
		decision: "approved",
	});
	expect(response.status).toBe(200);
	expect(mockTx.sbStommeToolTransferRequest.updateMany).toHaveBeenCalledWith(
		expect.objectContaining({
			data: expect.objectContaining({
				status: "approved",
				items: [{ ...item, outcome: "written_off" }],
			}),
		}),
	);
	expect(mockTx.sbStommeTool.updateMany).not.toHaveBeenCalled();
	expect(mockTx.sbStommeToolMovement.createMany).not.toHaveBeenCalled();
});

it.each([
	"worker",
	"unapproved",
	"another-flow",
	"inactive",
	"missing-site",
] as const)(
	"denies %s before reading tools or previewing an import",
	async (scenario) => {
		if (scenario === "worker")
			jest.mocked(readApprovedProjectActor).mockResolvedValue({
				organizationId: "org",
				actor: { role: "worker", siteId: "site", workerId: "worker" },
				language: "lv",
			});
		if (scenario === "unapproved")
			jest.mocked(readApprovedProjectActor).mockResolvedValue(null);
		if (scenario === "another-flow")
			mockTx.flowAssignment.findUnique.mockResolvedValue({
				...assignment,
				flowModuleKey: "default-construction",
			});
		if (scenario === "inactive") mockTx.user.findFirst.mockResolvedValue(null);
		if (scenario === "missing-site")
			jest.mocked(getAuthorizedProjectSite).mockResolvedValue(null);
		expect((await GET(new Request(url), context)).status).toBe(403);
		expect((await sendWorkbook("preview")).status).toBe(403);
		expect(mockTx.sbStommeTool.findMany).not.toHaveBeenCalled();
	},
);

it("requires a separate import confirmation and reuses the parsed selection for the write", async () => {
	const previewResponse = await sendWorkbook("preview");
	expect(previewResponse.status).toBe(200);
	const preview = await previewResponse.json();
	expect(preview.rows).toHaveLength(1);
	expect(preview.rows[0]).toMatchObject({
		name: "Urbis",
		serialNumber: "123",
		locationSiteId: "site",
	});
	expect(mockTx.sbStommeTool.createManyAndReturn).not.toHaveBeenCalled();
	const invalid = await sendWorkbook("import", ["unknown-row"]);
	expect(invalid.status).toBe(400);
	mockTx.sbStommeTool.createManyAndReturn.mockResolvedValue([
		{
			id: "tool",
			locationKind: "project",
			locationSiteId: "site",
			locationName: "Objekts A",
		},
	]);
	const imported = await sendWorkbook("import", [preview.rows[0].sourceKey]);
	expect(imported.status).toBe(200);
	expect(await imported.json()).toEqual({ imported: 1 });
	expect(mockTx.sbStommeToolMovement.createMany).toHaveBeenCalledTimes(1);
});

it("runs a confirmed batch move in the authenticated organization and rejects repeated or foreign IDs", async () => {
	const tools = bulkIds.map((id) => ({ id, revision: 1 }));
	const edit = {
		action: "bulk",
		tools,
		changes: {
			location: {
				locationKind: "warehouse",
				locationSiteId: null,
				locationName: null,
			},
		},
	};
	expect(
		(await sendBulk({ ...edit, tools: [tools[0], tools[0]] })).status,
	).toBe(400);
	expect(mockTx.sbStommeTool.updateMany).not.toHaveBeenCalled();
	mockTx.sbStommeTool.findMany.mockResolvedValue([
		{
			...tools[0],
			locationKind: "project",
			locationSiteId: "site",
			locationName: "Objekts A",
		},
	]);
	expect((await sendBulk(edit)).status).toBe(404);
	expect(mockTx.sbStommeTool.updateMany).not.toHaveBeenCalled();
	mockTx.sbStommeTool.findMany.mockResolvedValue(
		tools.map((tool) => ({
			...tool,
			locationKind: "project",
			locationSiteId: "site",
			locationName: "Objekts A",
		})),
	);
	mockTx.sbStommeTool.updateMany.mockResolvedValue({ count: 2 });
	const response = await sendBulk(edit);
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ updated: 2, moved: 2 });
	expect(mockTx.sbStommeTool.updateMany).toHaveBeenCalledWith(
		expect.objectContaining({
			where: { organizationId: "org", writtenOffAt: null, OR: tools },
		}),
	);
	expect(mockTx.sbStommeToolMovement.createMany).toHaveBeenCalledWith(
		expect.objectContaining({
			data: tools.map(({ id }) =>
				expect.objectContaining({
					toolId: id,
					actorId: "manager",
					toLocation: "Noliktava",
				}),
			),
		}),
	);
});

it("validates organization identity keys for custody changes and rejects arbitrary text", async () => {
	const tools = bulkIds.map((id) => ({ id, revision: 1 }));
	const request = {
		action: "bulk",
		tools,
		changes: { responsiblePersonKey: "worker:employee" },
	};
	mockTx.sbStommeTool.findMany.mockResolvedValue(
		tools.map((tool) => ({
			...tool,
			locationKind: "warehouse",
			locationSiteId: null,
			locationName: null,
			responsiblePersonKey: null,
			responsiblePerson: null,
			writtenOffAt: null,
		})),
	);
	expect(
		(
			await sendBulk({
				...request,
				changes: { responsiblePerson: "unlinked text" },
			})
		).status,
	).toBe(400);
	expect((await sendBulk(request)).status).toBe(400);
	expect(mockTx.sbStommeTool.updateMany).not.toHaveBeenCalled();
	mockTx.workers.findMany.mockResolvedValue([
		{
			id: "employee",
			name: "Jānis",
			surname: "Bērziņš",
			Site: null,
			sbStommeProjectMemberships: [],
		},
	]);
	mockTx.sbStommeTool.updateMany.mockResolvedValue({ count: 2 });
	expect((await sendBulk(request)).status).toBe(200);
	expect(mockTx.sbStommeToolAssignment.createMany).toHaveBeenCalledWith({
		data: tools.map(({ id }) =>
			expect.objectContaining({
				toolId: id,
				toPersonKey: "worker:employee",
				toPersonName: "Jānis Bērziņš",
			}),
		),
	});
});

it("authorizes write-off against each tool's actual project and never the current navigation project", async () => {
	const tools = bulkIds.map((id) => ({ id, revision: 1 }));
	const request = { action: "writeoff", tools, reason: "Bojāti" };
	mockTx.sbStommeTool.findMany.mockResolvedValue(
		tools.map((tool, i) => ({
			...tool,
			locationKind: "project",
			locationSiteId: i === 0 ? "site" : "other-site",
			locationName: "Site",
			writtenOffAt: null,
		})),
	);
	expect((await sendBulk({ ...request, reason: " " })).status).toBe(400);
	expect((await sendBulk(request)).status).toBe(403);
	mockTx.sbStommeProjectMember.findMany.mockResolvedValue([
		{
			siteId: "site",
			role: "project_manager",
			approvedAt: new Date(),
			approvedByUserId: "boss",
		},
	]);
	expect((await sendBulk(request)).status).toBe(403);
	expect(mockTx.sbStommeTool.updateMany).not.toHaveBeenCalled();
	jest
		.mocked(readSbStommeOwnerAccess)
		.mockResolvedValue({ organizationId: "org" });
	mockTx.sbStommeTool.updateMany.mockResolvedValue({ count: 2 });
	expect((await sendBulk(request)).status).toBe(200);
	expect(mockTx.sbStommeTool.updateMany).toHaveBeenCalledWith(
		expect.objectContaining({
			data: expect.objectContaining({
				writtenOffAt: expect.any(Date),
				writtenOffByUserId: "manager",
				writeOffReason: "Bojāti",
			}),
		}),
	);
});

function useSbInventory() {
	const organizationId = SB_STOMME_ORGANIZATION_ID;
	jest
		.mocked(getAuthorizedProjectSite)
		.mockResolvedValue({ ...site, organizationId });
	jest.mocked(readApprovedProjectActor).mockResolvedValue({
		organizationId,
		actor: { role: "foreman", siteId: site.id, userId: "manager" },
	});
	mockTx.flowAssignment.findUnique.mockResolvedValue({
		...assignment,
		organizationId,
	});
}

const inventoryEdit = {
	id: bulkIds[0],
	revision: 1,
	name: "Urbis",
	serialNumber: "9001",
	manufacturer: null,
	model: null,
	owner: "A",
	purchaseDate: null,
	warrantyUntil: null,
	responsiblePerson: null,
	locationKind: "warehouse",
	locationSiteId: null,
	locationName: null,
};
function sendToolPhoto(file: File | null) {
	const body = new FormData();
	body.set("edit", JSON.stringify({ ...inventoryEdit, owner: "B" }));
	if (file) body.set("photo", file);
	else body.set("removePhoto", "true");
	return PATCH(new Request(url, { method: "PATCH", body }), context);
}

it("returns only thumbnail metadata and the number of recorded events for SB STOMME without an approval queue", async () => {
	useSbInventory();
	mockTx.sbStommeTool.findMany.mockResolvedValue([
		{
			...inventoryEdit,
			photo: { updatedAt: new Date("2026-01-01T10:00:00Z") },
			_count: { changes: 2, movements: 3, assignments: 1 },
		},
	]);
	const result = await GET(new Request(url), context);
	const list = await result.json();
	expect(result.status).toBe(200);
	expect(list).toMatchObject({
		directInventory: true,
		tools: [{ photoUpdatedAt: "2026-01-01T10:00:00.000Z", historyCount: 6 }],
	});
	expect(list.tools[0]).not.toHaveProperty("photo");
	expect(list).not.toHaveProperty("transferRequestsEnabled");
	expect(mockTx.sbStommeToolTransferRequest.findMany).not.toHaveBeenCalled();
});

it("persists two bounded WebP sizes, records edits, and scopes both private images to the manager organization", async () => {
	useSbInventory();
	const image = await sharp({
		create: { width: 1600, height: 800, channels: 3, background: "blue" },
	})
		.jpeg()
		.toBuffer();
	mockTx.sbStommeTool.findFirst.mockResolvedValue({
		...inventoryEdit,
		photo: null,
	});
	mockTx.sbStommeTool.updateMany.mockResolvedValue({ count: 1 });
	const result = await sendToolPhoto(
		new File([new Uint8Array(image)], "tool.jpg", { type: "image/jpeg" }),
	);
	expect(result.status).toBe(200);
	const saved = mockTx.sbStommeToolPhoto.upsert.mock.calls[0][0].create;
	expect(saved.toolId).toBe(inventoryEdit.id);
	expect(mockTx.sbStommeToolChange.createMany).toHaveBeenCalledWith({
		data: expect.arrayContaining([
			expect.objectContaining({
				field: "photo",
				fromValue: null,
				toValue: "Foto",
				actorId: "manager",
			}),
			expect.objectContaining({ field: "owner", fromValue: "A", toValue: "B" }),
		]),
	});
	for (const [size, width] of [
		["thumbnail", 144],
		["preview", 1280],
	] as const) {
		mockTx.sbStommeToolPhoto.findFirst.mockResolvedValue({
			[size]: saved[size],
		});
		const response = await GET(
			new Request(`${url}?toolId=${inventoryEdit.id}&photo=${size}`),
			context,
		);
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe("image/webp");
		expect(response.headers.get("cache-control")).toContain("no-store");
		expect(
			await sharp(Buffer.from(await response.arrayBuffer())).metadata(),
		).toMatchObject({ format: "webp", width });
		expect(mockTx.sbStommeToolPhoto.findFirst).toHaveBeenCalledWith(
			expect.objectContaining({
				where: {
					toolId: inventoryEdit.id,
					tool: { organizationId: SB_STOMME_ORGANIZATION_ID },
				},
			}),
		);
	}
	mockTx.sbStommeTool.findFirst.mockResolvedValue({
		...inventoryEdit,
		photo: { updatedAt: new Date() },
	});
	expect((await sendToolPhoto(null)).status).toBe(200);
	expect(mockTx.sbStommeToolPhoto.deleteMany).toHaveBeenCalledWith({
		where: { toolId: inventoryEdit.id },
	});
});

it("rejects foreign, unreadable and stale tool photos without changing history", async () => {
	const invalid = new File(["not an image"], "bad.png", { type: "image/png" });
	expect((await sendToolPhoto(invalid)).status).toBe(403);
	const endpoint = `${url}?toolId=${inventoryEdit.id}&photo=preview`;
	expect((await GET(new Request(endpoint), context)).status).toBe(403);
	useSbInventory();
	expect((await sendToolPhoto(invalid)).status).toBe(400);
	mockTx.sbStommeToolPhoto.findFirst.mockResolvedValue(null);
	expect((await GET(new Request(endpoint), context)).status).toBe(404);
	mockTx.sbStommeTool.findFirst.mockResolvedValue({
		...inventoryEdit,
		photo: { updatedAt: new Date() },
	});
	mockTx.sbStommeTool.updateMany.mockResolvedValue({ count: 0 });
	expect((await sendToolPhoto(null)).status).toBe(409);
	expect(mockTx.sbStommeToolPhoto.upsert).not.toHaveBeenCalled();
	expect(mockTx.sbStommeToolPhoto.deleteMany).not.toHaveBeenCalled();
	expect(mockTx.sbStommeToolChange.createMany).not.toHaveBeenCalled();
});
