import { revalidatePath } from "next/cache";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import {
	getSbStommeDeviationPage,
	getSbStommeDeviationRevision,
	resolveSbStommeDeviation,
	updateSbStommeDeviationSettings,
} from "@/server/actions/sbstomme-deviations";
import LegacyDeviationsPage from "./page";

jest.mock("next/navigation", () => ({
	notFound: () => {
		throw new Error("not found");
	},
	redirect: (href: string) => {
		throw new Error(`redirect ${href}`);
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
		sbStommeDeviation: {
			aggregate: jest.fn(),
			count: jest.fn(),
			findMany: jest.fn(),
			findFirst: jest.fn(),
			updateMany: jest.fn(),
		},
		site: { findUnique: jest.fn(), update: jest.fn() },
	};
	return { prisma: { ...db, $transaction: jest.fn(async (run) => run(db)) } };
});

const scope = { siteId: "myorg-project", organizationId: "myorg" };
const descriptor = {
	...scope,
	userId: "manager",
	flowModuleKey: "sbstomme-construction" as const,
	sbStommeRole: "project_manager" as const,
	name: "Projekts",
};
const reportId = "02f00dad-bdb1-44d1-b281-86e4c381553c";

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(getWorkspaceAccess).mockResolvedValue(descriptor);
	jest.mocked(requireUser).mockResolvedValue({ id: "manager" } as never);
});

it.each([
	[undefined, "all"],
	["open", "open"],
	["resolved", "resolved"],
	["unknown", "all"],
])(
	"redirects a legacy report link to the filtered diary (%s)",
	async (status, expected) => {
		await expect(
			LegacyDeviationsPage({
				params: Promise.resolve({ siteId: scope.siteId }),
				searchParams: Promise.resolve({ status }),
			}),
		).rejects.toThrow(
			`redirect /dashboard/sites/myorg-project/dashboard?neatbilstibas=${expected}`,
		);
		expect(prisma.sbStommeDeviation.findMany).not.toHaveBeenCalled();
	},
);

it("keeps the redirect and legacy report reads authorized for SB Stomme projects", async () => {
	jest.mocked(getWorkspaceAccess).mockResolvedValue({
		...descriptor,
		flowModuleKey: "default-construction",
	});
	await expect(
		LegacyDeviationsPage({
			params: Promise.resolve({ siteId: scope.siteId }),
			searchParams: Promise.resolve({}),
		}),
	).rejects.toThrow("not found");
	await expect(getSbStommeDeviationPage(scope.siteId, {})).rejects.toThrow(
		"not found",
	);
	await expect(getSbStommeDeviationRevision(scope.siteId)).rejects.toThrow(
		"not found",
	);
	expect(prisma.sbStommeDeviation.aggregate).not.toHaveBeenCalled();
	expect(prisma.sbStommeDeviation.findMany).not.toHaveBeenCalled();
});

it("resolves the selected project's nonconformity once and preserves its original resolution time on retry", async () => {
	jest.mocked(approvedActor).mockResolvedValue({
		organizationId: scope.organizationId,
		actor: { role: "foreman", userId: "manager", siteId: scope.siteId },
	});
	jest
		.mocked(prisma.sbStommeDeviation.updateMany)
		.mockResolvedValueOnce({ count: 1 })
		.mockResolvedValueOnce({ count: 0 });
	const result = await resolveSbStommeDeviation(scope.siteId, reportId);
	expect(revalidatePath).not.toHaveBeenCalled();
	expect(prisma.sbStommeDeviation.updateMany).toHaveBeenCalledWith({
		where: { ...scope, id: reportId, resolvedAt: null },
		data: { resolvedAt: result.resolvedAt, resolvedBy: "manager" },
	});
	jest
		.mocked(prisma.sbStommeDeviation.findFirst)
		.mockResolvedValueOnce({ resolvedAt: result.resolvedAt } as never);
	await expect(
		resolveSbStommeDeviation(scope.siteId, reportId),
	).resolves.toEqual(result);
	jest
		.mocked(prisma.sbStommeDeviation.updateMany)
		.mockResolvedValueOnce({ count: 0 });
	jest.mocked(prisma.sbStommeDeviation.findFirst).mockResolvedValueOnce(null);
	await expect(
		resolveSbStommeDeviation(scope.siteId, reportId),
	).rejects.toThrow("not found");
});

it("denies mutation by someone without an approved manager grant", async () => {
	jest.mocked(approvedActor).mockResolvedValueOnce(null);
	await expect(
		resolveSbStommeDeviation(scope.siteId, reportId),
	).rejects.toThrow("not found");
	expect(prisma.sbStommeDeviation.updateMany).not.toHaveBeenCalled();
});

it.each(["foreman", "project_manager"] as const)(
	"keeps report settings restricted to project managers (%s)",
	async (role) => {
		jest.mocked(approvedActor).mockResolvedValue({
			organizationId: scope.organizationId,
			actor: { role, userId: "manager", siteId: scope.siteId },
		});
		const input = new FormData();
		input.set("address", "Objekts B");
		input.set("currency", "EUR");
		if (role === "foreman") {
			await expect(
				updateSbStommeDeviationSettings(scope.siteId, input),
			).rejects.toThrow("not found");
			expect(prisma.site.update).not.toHaveBeenCalled();
		} else {
			await updateSbStommeDeviationSettings(scope.siteId, input);
			expect(prisma.site.update).toHaveBeenCalledWith({
				where: { id: scope.siteId, organizationId: scope.organizationId },
				data: {
					sbStommeDeviationAddress: "Objekts B",
					sbStommeDeviationCurrency: "EUR",
				},
			});
		}
	},
);
