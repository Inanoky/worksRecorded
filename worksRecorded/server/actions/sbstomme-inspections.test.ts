import { revalidatePath } from "next/cache";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import { inspectionToday } from "@/flows/sbstomme-construction/inspection-fields";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import {
	reviewSbStommeInspection,
	setSbStommeInspectionWorkers,
} from "./sbstomme-inspections";

jest.mock("next/navigation", () => ({
	notFound: () => {
		throw new Error("not found");
	},
}));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/lib/utils/requireUser", () => ({ requireUser: jest.fn() }));
jest.mock("@/components/projects/workspace-access", () => ({
	getWorkspaceAccess: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/access", () => ({
	approvedActor: jest.fn(),
}));
jest.mock("@/lib/utils/db", () => {
	const db = {
		sbStommeInspection: {
			findFirst: jest.fn(),
			updateManyAndReturn: jest.fn(),
		},
		sbStommeProjectMember: { findMany: jest.fn(), updateMany: jest.fn(), upsert: jest.fn() },
		workers: { findMany: jest.fn() },
	};
	return { prisma: { ...db, $transaction: jest.fn(async (run) => run(db)) } };
});

const siteId = "sb-project";
const organizationId = "sb-org";
const userId = "manager";
const id = "dbe6507d-9f22-4ced-8fb9-cdf2769a9234";
const revision = "2026-12-17T10:00:00.000Z";
const date = new Date(`${inspectionToday()}T00:00:00Z`);
const photo = "https://utfs.io/f/inspection";
const scope = { id, siteId, organizationId };
const report = {
	id,
	number: 12,
	inspectionDate: date,
	createdAt: date,
	updatedAt: new Date("2026-12-17T11:00:00Z"),
	supplier: "Piegādātājs B",
	submittedBy: "Anna Testa",
	problems: ["damage"],
	description: "Bojāta mala",
	photos: [photo],
	approvedAt: date,
};

function reviewInput(intent = "approve") {
	const input = new FormData();
	input.set("supplier", "Piegādātājs B");
	input.set("inspection_date", inspectionToday());
	input.set("problems", "damage");
	input.set("description", "Bojāta mala");
	input.set("intent", intent);
	return input;
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(requireUser).mockResolvedValue({ id: userId } as never);
	jest.mocked(approvedActor).mockResolvedValue({
		organizationId,
		actor: { role: "foreman", siteId, userId },
	});
	jest
		.mocked(prisma.sbStommeInspection.findFirst)
		.mockResolvedValue({ photos: [photo], problems: report.problems } as never);
	jest
		.mocked(prisma.sbStommeInspection.updateManyAndReturn)
		.mockResolvedValue([report] as never);
});

it("returns the revised journal row after an authorized approval with the previous revision", async () => {
	const result = await reviewSbStommeInspection(
		siteId,
		id,
		revision,
		reviewInput(),
	);
	expect(result).toMatchObject({
		ok: true,
		row: {
			id: `inspection:${id}`,
			Works: "Pieņemšanas kontrole",
			sbStommeInspection: {
				supplier: report.supplier,
				approvedAt: date,
				canReview: true,
				updatedAt: report.updatedAt,
			},
		},
	});
	expect(prisma.sbStommeInspection.updateManyAndReturn).toHaveBeenCalledWith(
		expect.objectContaining({
			where: { ...scope, updatedAt: new Date(revision) },
			data: {
				supplier: report.supplier,
				inspectionDate: date,
				problems: ["damage"],
				description: report.description,
				approvedAt: expect.any(Date),
				approvedBy: userId,
			},
		}),
	);
	expect(revalidatePath).not.toHaveBeenCalled();
});

it("returns the inspection to pending when a manager saves changes for review", async () => {
	jest
		.mocked(prisma.sbStommeInspection.updateManyAndReturn)
		.mockResolvedValue([{ ...report, approvedAt: null }] as never);
	await expect(
		reviewSbStommeInspection(siteId, id, revision, reviewInput("save")),
	).resolves.toMatchObject({
		ok: true,
		row: { sbStommeInspection: { approvedAt: null } },
	});
	expect(prisma.sbStommeInspection.updateManyAndReturn).toHaveBeenCalledWith(
		expect.objectContaining({
			data: expect.objectContaining({ approvedAt: null, approvedBy: null }),
		}),
	);
});

it("does not overwrite a newer inspection or approve a defect without a photo", async () => {
	jest
		.mocked(prisma.sbStommeInspection.updateManyAndReturn)
		.mockResolvedValueOnce([]);
	await expect(
		reviewSbStommeInspection(siteId, id, revision, reviewInput()),
	).resolves.toEqual({ ok: false, notice: "conflict" });
	jest
		.mocked(prisma.sbStommeInspection.findFirst)
		.mockResolvedValueOnce({ photos: [], problems: report.problems } as never);
	await expect(
		reviewSbStommeInspection(siteId, id, revision, reviewInput()),
	).resolves.toEqual({ ok: false, notice: "photo-required" });
	expect(prisma.sbStommeInspection.updateManyAndReturn).toHaveBeenCalledTimes(
		1,
	);
	expect(revalidatePath).not.toHaveBeenCalled();
});

it("retains a saved custom problem on review and rejects an unlisted replacement", async () => {
	const selected = "custom:Bojāta palete";
	jest.mocked(prisma.sbStommeInspection.findFirst).mockResolvedValue({
		photos: [photo], problems: [selected],
	} as never);
	jest.mocked(prisma.sbStommeInspection.updateManyAndReturn).mockResolvedValue([
		{ ...report, problems: [selected] },
	] as never);
	const input = reviewInput();
	input.set("problems", "custom:Cita projekta problēma");
	await expect(reviewSbStommeInspection(siteId, id, revision, input)).resolves.toEqual({
		ok: false, notice: "invalid",
	});
	input.set("problems", selected);
	const result = await reviewSbStommeInspection(siteId, id, revision, input);
	expect(result).toMatchObject({
		ok: true,
		row: { Comments: expect.stringContaining("Bojāta palete"), sbStommeInspection: { problems: [selected] } },
	});
	expect(prisma.sbStommeInspection.updateManyAndReturn).toHaveBeenCalledTimes(1);
});

it("prevents approving an inspection outside the manager's authorized project", async () => {
	jest.mocked(approvedActor).mockResolvedValueOnce(null);
	await expect(
		reviewSbStommeInspection(siteId, id, revision, reviewInput()),
	).rejects.toThrow("not found");
	expect(prisma.sbStommeInspection.findFirst).not.toHaveBeenCalled();
	expect(prisma.sbStommeInspection.updateManyAndReturn).not.toHaveBeenCalled();
});

it("assigns inspection access directly to organization workers and keeps the two-person limit", async () => {
	const input = new FormData();
	input.append("inspector", "worker-a");
	input.append("inspector", "worker-b");
	jest.mocked(prisma.workers.findMany).mockResolvedValue([
		{ id: "worker-a", phone: "37120000001" },
		{ id: "worker-b", phone: "37120000002" },
	] as never);
	jest.mocked(prisma.sbStommeProjectMember.findMany).mockResolvedValue([]);
	await setSbStommeInspectionWorkers(siteId, input);
	expect(prisma.workers.findMany).toHaveBeenCalledWith({
		where: expect.objectContaining({
			id: { in: ["worker-a", "worker-b"] },
			OR: [{ organizationId }, { organizationId: null, Site: { organizationId } }],
		}),
		select: { id: true, phone: true },
	});
	for (const workerId of ["worker-a", "worker-b"]) {
		expect(prisma.sbStommeProjectMember.upsert).toHaveBeenCalledWith(expect.objectContaining({
			where: { siteId_workerId: { siteId, workerId } },
			create: expect.objectContaining({
				siteId, workerId, userId: null, role: "worker", canSubmitInspection: true,
				approvedAt: expect.any(Date), approvedByUserId: userId,
			}),
		}));
	}
	expect(revalidatePath).toHaveBeenCalledWith(
		`/dashboard/sites/${siteId}/settings`,
	);
	input.append("inspector", "worker-c");
	await expect(setSbStommeInspectionWorkers(siteId, input)).rejects.toThrow(
		"līdz diviem",
	);
	expect(prisma.sbStommeProjectMember.updateMany).toHaveBeenCalledTimes(1);
});

it("rejects an inspector outside the organization before changing assignments", async () => {
	const input = new FormData();
	input.append("inspector", "foreign-worker");
	jest.mocked(prisma.workers.findMany).mockResolvedValueOnce([]);
	await expect(setSbStommeInspectionWorkers(siteId, input)).rejects.toThrow();
	expect(prisma.sbStommeProjectMember.updateMany).not.toHaveBeenCalled();
	expect(prisma.sbStommeProjectMember.upsert).not.toHaveBeenCalled();
});

it("clears every inspection assignment for the selected project", async () => {
	jest.mocked(prisma.workers.findMany).mockResolvedValueOnce([]);
	jest.mocked(prisma.sbStommeProjectMember.findMany).mockResolvedValueOnce([]);
	await setSbStommeInspectionWorkers(siteId, new FormData());
	expect(prisma.sbStommeProjectMember.updateMany).toHaveBeenCalledWith({
		where: {
			siteId,
			role: "worker",
			userId: null,
			site: { organizationId },
			canSubmitInspection: true,
		},
		data: { canSubmitInspection: false },
	});
	expect(prisma.sbStommeProjectMember.upsert).not.toHaveBeenCalled();
});
