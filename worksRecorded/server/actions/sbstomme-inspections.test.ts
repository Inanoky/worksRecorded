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
		sbStommeProjectMember: { count: jest.fn(), updateMany: jest.fn() },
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
		.mockResolvedValue({ photos: [photo] } as never);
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
		.mockResolvedValueOnce({ photos: [] } as never);
	await expect(
		reviewSbStommeInspection(siteId, id, revision, reviewInput()),
	).resolves.toEqual({ ok: false, notice: "photo-required" });
	expect(prisma.sbStommeInspection.updateManyAndReturn).toHaveBeenCalledTimes(
		1,
	);
	expect(revalidatePath).not.toHaveBeenCalled();
});

it("prevents approving an inspection outside the manager's authorized project", async () => {
	jest.mocked(approvedActor).mockResolvedValueOnce(null);
	await expect(
		reviewSbStommeInspection(siteId, id, revision, reviewInput()),
	).rejects.toThrow("not found");
	expect(prisma.sbStommeInspection.findFirst).not.toHaveBeenCalled();
	expect(prisma.sbStommeInspection.updateManyAndReturn).not.toHaveBeenCalled();
});

it("keeps the assignment limit and approved-worker scope in team settings", async () => {
	const input = new FormData();
	input.append("inspector", "worker-a");
	input.append("inspector", "worker-b");
	jest.mocked(prisma.sbStommeProjectMember.count).mockResolvedValue(2);
	await setSbStommeInspectionWorkers(siteId, input);
	expect(prisma.sbStommeProjectMember.updateMany).toHaveBeenLastCalledWith({
		where: expect.objectContaining({
			siteId,
			role: "worker",
			workerId: { in: ["worker-a", "worker-b"] },
			approvedAt: { not: null },
			approvedByUserId: { not: null },
		}),
		data: { canSubmitInspection: true },
	});
	expect(revalidatePath).toHaveBeenCalledWith(
		`/dashboard/sites/${siteId}/settings`,
	);
	input.append("inspector", "worker-c");
	await expect(setSbStommeInspectionWorkers(siteId, input)).rejects.toThrow(
		"līdz diviem",
	);
	expect(prisma.sbStommeProjectMember.updateMany).toHaveBeenCalledTimes(2);
});
