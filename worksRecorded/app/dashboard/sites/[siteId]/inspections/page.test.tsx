import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { prisma } from "@/lib/utils/db";
import { getSbStommeInspectionPage } from "@/server/actions/sbstomme-inspections";
import LegacyInspectionsPage from "./page";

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
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		sbStommeInspection: { count: jest.fn(), findMany: jest.fn() },
		sbStommeProjectMember: { findMany: jest.fn() },
	},
}));

const siteId = "myorg-project";
const workspace = {
	siteId,
	organizationId: "myorg",
	flowModuleKey: "sbstomme-construction" as const,
	name: "Projekts",
};

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(getWorkspaceAccess).mockResolvedValue(workspace as never);
	jest.mocked(prisma.sbStommeInspection.count).mockResolvedValue(0);
	jest.mocked(prisma.sbStommeInspection.findMany).mockResolvedValue([]);
	jest.mocked(prisma.sbStommeProjectMember.findMany).mockResolvedValue([]);
});

it.each([
	[{}, "pienemsanas=all"],
	[{ status: "pending" }, "pienemsanas=pending"],
	[
		{ status: "approved", week: "2026-12-17" },
		"pienemsanas=approved&week=2026-12-14",
	],
	[{ status: "unknown" }, "pienemsanas=all"],
])(
	"redirects legacy acceptance report links to their diary filter",
	async (query, expected) => {
		await expect(
			LegacyInspectionsPage({
				params: Promise.resolve({ siteId }),
				searchParams: Promise.resolve(query),
			}),
		).rejects.toThrow(
			`redirect /dashboard/sites/${siteId}/dashboard?${expected}`,
		);
		expect(prisma.sbStommeInspection.findMany).not.toHaveBeenCalled();
	},
);

it("keeps the redirect and legacy inspection reads authorized for SB Stomme projects", async () => {
	jest
		.mocked(getWorkspaceAccess)
		.mockResolvedValue({
			...workspace,
			flowModuleKey: "default-construction",
		} as never);
	await expect(
		LegacyInspectionsPage({
			params: Promise.resolve({ siteId }),
			searchParams: Promise.resolve({}),
		}),
	).rejects.toThrow("not found");
	await expect(getSbStommeInspectionPage(siteId, {})).rejects.toThrow(
		"not found",
	);
	expect(prisma.sbStommeInspection.count).not.toHaveBeenCalled();
	expect(prisma.sbStommeInspection.findMany).not.toHaveBeenCalled();
});

it("requires a project ID for inspection data and returns only phone eligibility for approved workers", async () => {
	await expect(getSbStommeInspectionPage("", {})).rejects.toThrow("not found");
	expect(getWorkspaceAccess).not.toHaveBeenCalled();
	jest
		.mocked(getWorkspaceAccess)
		.mockResolvedValue({ ...workspace, sbStommeRole: "foreman" } as never);
	jest
		.mocked(prisma.sbStommeProjectMember.findMany)
		.mockResolvedValue([
			{
				workerId: "worker",
				canSubmitInspection: false,
				worker: { name: "Anna", surname: "Testa", phone: "37112345678" },
			},
		] as never);
	const result = await getSbStommeInspectionPage(siteId, {
		week: "2026-12-14",
	});
	expect(result.workers).toEqual([
		{
			workerId: "worker",
			canSubmitInspection: false,
			worker: { name: "Anna", surname: "Testa", hasPhone: true },
		},
	]);
});
