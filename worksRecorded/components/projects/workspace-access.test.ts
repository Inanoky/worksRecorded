const mockUser = jest.fn();
const mockAccess = jest.fn();
const mockFlow = jest.fn();
const mockOwnerAccess = jest.fn();
jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("next/navigation", () => ({
	notFound: () => {
		throw new Error("not-found");
	},
}));
jest.mock("@/lib/utils/requireUser", () => ({ requireUser: () => mockUser() }));
jest.mock("@/lib/projects/authorized-project-site", () => ({
	getAuthorizedProjectSite: (...args: unknown[]) => mockAccess(...args),
}));
jest.mock("@/lib/flows/resolve-flow-module-server", () => ({
	resolveProjectUiFlow: (...args: unknown[]) => mockFlow(...args),
}));

jest.mock("@/flows/sbstomme-construction/owner-access", () => ({
	getSbStommeOwnerAccess: (...args: unknown[]) => mockOwnerAccess(...args),
}));

import { loadWorkspaceAccess } from "./workspace-access";

beforeEach(() => {
	jest.clearAllMocks();
	mockOwnerAccess.mockResolvedValue(null);
	mockUser.mockResolvedValue({ id: "user" });
	mockAccess.mockResolvedValue({
		id: "site",
		name: "Project",
		organizationId: "org",
		bisCaseId: "case",
		siteDiaryRecordsMap: { otherSettings: { fimaCollaboration: true } },
	});
	mockFlow.mockResolvedValue({
		flowModuleKey: "default-construction",
	});
});
it("authorizes the user against the requested project and returns only workspace capabilities", async () => {
	expect((await loadWorkspaceAccess("site")).descriptor).toEqual({
		siteId: "site",
		name: "Project",
		userId: "user",
		organizationId: "org",
		flowModuleKey: "default-construction",
		visualPreload: false,
		fimaActs: true,
		fimaForma2: true,
		constructionWorkspace: false,
	});
	expect(mockAccess).toHaveBeenCalledWith("user", "site");
	expect(mockFlow).toHaveBeenCalledWith({
		siteId: "site",
		organizationId: "org",
	});
});
it("denies revoked access before reading configuration", async () => {
	mockAccess.mockResolvedValue(null);
	await expect(loadWorkspaceAccess("site")).rejects.toThrow("not-found");
	expect(mockFlow).not.toHaveBeenCalled();
});
it("enables standard construction caching without enabling the Limeni or FIMA views", async () => {
	mockAccess.mockResolvedValue({
		id: "site",
		name: "Project",
		organizationId: "org",
		bisCaseId: null,
		siteDiaryRecordsMap: {},
	});
	expect(await loadWorkspaceAccess("site")).toMatchObject({
		descriptor: {
			constructionWorkspace: true,
			visualPreload: false,
			fimaActs: false,
		},
	});
});

it("reports cold workspace access phases without changing the result", async () => {
	const phases: string[] = [];
	const trace = {
		measure: async <T>(phase: string, task: () => T | Promise<T>) => {
			phases.push(phase);
			return task();
		},
	};

	await expect(loadWorkspaceAccess("site", trace)).resolves.toMatchObject({
		descriptor: {
			siteId: "site",
			flowModuleKey: "default-construction",
		},
	});
	expect(phases).toEqual([
		"workspaceAuth",
		"workspaceSiteAccess",
		"workspaceFlow",
	]);
});

it("requires project or owner access even for a member of the assigned organization", async () => {
	mockFlow.mockResolvedValue({
		flowModuleKey: "sbstomme-construction",
	});
	const access = await import("@/flows/sbstomme-construction/access");
	const approval = jest.spyOn(access, "readApprovedProjectActor").mockResolvedValue(null);
	try {
		await expect(loadWorkspaceAccess("site")).rejects.toThrow("not-found");
		approval.mockResolvedValue({
			organizationId: "org",
			actor: { role: "foreman", siteId: "site", userId: "user" },
		});
		await expect(loadWorkspaceAccess("site")).resolves.toMatchObject({
			descriptor: {
				constructionWorkspace: false,
				fimaActs: false,
				fimaForma2: false,
				flowModuleKey: "sbstomme-construction",
				sbStommeRole: "foreman",
			},
		});
	} finally {
		approval.mockRestore();
	}
});

it("gives the approved organization owner read access to a sibling project", async () => {
	mockOwnerAccess.mockResolvedValue({ organizationId: "org" });
	mockFlow.mockResolvedValue({
		flowModuleKey: "sbstomme-construction",
	});
	const access = await import("@/flows/sbstomme-construction/access");
	const approval = jest.spyOn(access, "readApprovedProjectActor").mockResolvedValue(null);
	try {
		await expect(loadWorkspaceAccess("sibling")).resolves.toMatchObject({
			descriptor: {
				siteId: "sibling",
				flowModuleKey: "sbstomme-construction",
				constructionWorkspace: false,
				fimaActs: false,
			},
		});
		expect(mockAccess).toHaveBeenCalledWith("user", "sibling");
		expect(mockOwnerAccess).toHaveBeenCalledWith("user", "org");
	} finally {
		approval.mockRestore();
	}
});
