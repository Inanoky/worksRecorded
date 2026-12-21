import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import type { WorkspaceDescriptor } from "@/components/projects/workspace-store";
import { projectPermissions } from "@/flows/sbstomme-construction/permissions";
import { prisma } from "@/lib/utils/db";
import {
	getSbStommeTeam,
	setSbStommeMember,
} from "@/server/actions/sbstomme-access";
import { updateSbStommeDeviationSettings } from "@/server/actions/sbstomme-deviations";
import { getOrganizationLanguageByUserId } from "@/server/actions/shared-actions";
import ProjectSettingsPage from "./page";

const mockSearch = new URLSearchParams();
jest.mock("next/navigation", () => ({
	useSearchParams: () => mockSearch,
	notFound: jest.fn(),
}));
jest.mock("@/components/projects/workspace-access", () => ({
	getWorkspaceAccess: jest.fn(),
}));
jest.mock("@/components/projects/ProjectRegistration", () => ({
	RegisterProjectPage: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@/lib/utils/db", () => ({
	prisma: { site: { findUnique: jest.fn() } },
}));
jest.mock("@/lib/flows/registry", () => ({
	getFlowModuleUi: () => ({ hideBisSettings: true }),
}));
jest.mock("@/flows/default-construction/visual/planning-contacts", () => ({
	listVisualPlanningContacts: jest.fn(),
}));
jest.mock("@/server/actions/BIS/service", () => ({}));
jest.mock("@/server/actions/shared-actions", () => ({
	getOrganizationLanguageByUserId: jest.fn(),
}));
jest.mock("@/server/actions/sbstomme-access", () => ({
	getSbStommeTeam: jest.fn(),
	setSbStommeMember: jest.fn(),
	setSbStommeWorkerLanguage: jest.fn(),
}));
jest.mock("@/server/actions/sbstomme-inspections", () => ({
	setSbStommeInspectionWorkers: jest.fn(),
}));
jest.mock("@/server/actions/sbstomme-deviations", () => ({
	updateSbStommeDeviationSettings: jest.fn(),
}));
jest.mock("@/components/dashboard/DashboardSettingsLink", () => ({
	DashboardSettingsLink: () => null,
}));
jest.mock("@/components/joyride/JoyRideSteps", () => ({
	getJoyRideSteps: () => ({}),
}));
jest.mock("@/components/joyride/TourRunner", () => ({
	__esModule: true,
	default: () => null,
}));
jest.mock("@/components/settings/BisIntegrationCard", () => ({
	BisIntegrationCard: () => null,
}));
jest.mock("@/components/settings/ConfirmDeleteSite", () => ({
	ConfirmDeleteSite: () => null,
}));
jest.mock("@/components/settings/PhotoExportCard", () => ({
	PhotoExportCard: () => null,
}));
jest.mock("@/components/settings/UploadImageForm", () => ({
	UploadImageForm: () => <h2>Projekta attēls</h2>,
}));
jest.mock("@/components/settings/VisualPlanningContactsCard", () => ({
	VisualPlanningContactsCard: () => null,
}));
jest.mock("@/components/settings/VisualWhatsAppConnectionsCard", () => ({
	VisualWhatsAppConnectionsCard: () => null,
}));
jest.mock("@/components/settings/VisualWhatsAppGroupsCard", () => ({
	VisualWhatsAppGroupsCard: () => null,
}));
jest.mock("./updatesiteform", () => ({
	UpdateSiteForm: () => <h2>Projekta informācija</h2>,
}));

function descriptor(
	siteId: string,
	role?: WorkspaceDescriptor["sbStommeRole"],
	flowModuleKey: WorkspaceDescriptor["flowModuleKey"] = "sbstomme-construction",
): WorkspaceDescriptor {
	return {
		siteId,
		userId: "manager",
		organizationId: "myorg",
		name: siteId,
		flowModuleKey,
		sbStommeRole: role,
	};
}

beforeEach(() => {
	jest.clearAllMocks();
	mockSearch.delete("section");
	jest
		.mocked(prisma.site.findUnique)
		.mockResolvedValue({ name: "MyOrg project" } as never);
	jest.mocked(getOrganizationLanguageByUserId).mockResolvedValue("lv");
});

it.each(["foreman", "project_manager"] as const)(
	"shows the moved nonconformity report settings only to the project manager (%s)",
	async (role) => {
		const siteId = "project-settings";
		jest.mocked(getWorkspaceAccess).mockResolvedValue(descriptor(siteId, role));
		jest.mocked(prisma.site.findUnique).mockResolvedValue({
			name: "MyOrg project",
			sbStommeDeviationAddress: "Objekts A",
			sbStommeDeviationCurrency: "SEK",
		} as never);
		const actor = { siteId, role, userId: "manager" } as const;
		jest.mocked(getSbStommeTeam).mockResolvedValue({
			actor,
			permissions: projectPermissions(actor),
			workers: [],
			users: [],
		});
		render(await ProjectSettingsPage({ params: Promise.resolve({ siteId }) }));
		if (role === "foreman") {
			expect(
				screen.queryByRole("heading", { name: "Neatbilstību iestatījumi" }),
			).not.toBeInTheDocument();
		} else {
			expect(
				await screen.findByRole("heading", {
					name: "Neatbilstību iestatījumi",
				}),
			).toBeVisible();
			expect(screen.getByLabelText("Projekta adrese")).toHaveValue("Objekts A");
			fireEvent.change(screen.getByLabelText("Projekta adrese"), {
				target: { value: "Objekts B" },
			});
			fireEvent.change(screen.getByLabelText("Izmaksu valūta"), {
				target: { value: "EUR" },
			});
			fireEvent.click(
				screen.getByRole("button", { name: "Saglabāt iestatījumus" }),
			);
			await waitFor(() =>
				expect(updateSbStommeDeviationSettings).toHaveBeenCalledTimes(1),
			);
			const [project, input] = jest.mocked(updateSbStommeDeviationSettings).mock
				.calls[0];
			expect(project).toBe(siteId);
			expect(input.get("address")).toBe("Objekts B");
			expect(input.get("currency")).toBe("EUR");
		}
	},
);

it.each([
	["a", "foreman"],
	["b", "project_manager"],
] as const)(
	"shows and manages the team in the regular settings of project %s",
	async (siteId, role) => {
		jest.mocked(getWorkspaceAccess).mockResolvedValue(descriptor(siteId, role));
		const actor = { siteId, role, userId: "manager" } as const;
		const team = {
			actor,
			permissions: projectPermissions(actor),
			workers: [
				{
					id: `worker-${siteId}`,
					name: `Darbinieks ${siteId}`,
					phone: "+37120000001",
					approvedAt: null,
					whatsappLanguage: "lv" as const,
					canSubmitInspection: false,
				},
			],
			users: [],
		};
		jest.mocked(getSbStommeTeam).mockResolvedValue(team);
		jest.mocked(setSbStommeMember).mockResolvedValue(undefined);
		render(await ProjectSettingsPage({ params: Promise.resolve({ siteId }) }));

		const teamHeading = screen.getByRole("heading", { name: "Komanda" });
		expect(teamHeading).toBeVisible();
		for (const name of ["Projekta attēls", "Projekta informācija"]) {
			expect(
				teamHeading.compareDocumentPosition(
					screen.getByRole("heading", { name }),
				),
			).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
		}
		expect(await screen.findByText(`Darbinieks ${siteId}`)).toBeVisible();
		expect(getSbStommeTeam).toHaveBeenCalledWith(siteId);
		jest.mocked(getSbStommeTeam).mockResolvedValueOnce({
			...team,
			workers: [{ ...team.workers[0], approvedAt: new Date() }],
		});
		fireEvent.click(screen.getByRole("button", { name: "Apstiprināt" }));
		await waitFor(() =>
			expect(setSbStommeMember).toHaveBeenCalledWith(siteId, {
				kind: "worker",
				id: `worker-${siteId}`,
				role: "worker",
			}),
		);
		expect(
			await screen.findByRole("button", { name: "Atsaukt piekļuvi" }),
		).toBeVisible();
	},
);

it.each([
	descriptor("ordinary", "project_manager", "default-construction"),
	descriptor("read-only"),
])("keeps the team controls out of settings for $siteId", async (workspace) => {
	jest.mocked(getWorkspaceAccess).mockResolvedValue(workspace);
	render(
		await ProjectSettingsPage({
			params: Promise.resolve({ siteId: workspace.siteId }),
		}),
	);
	expect(
		screen.queryByRole("heading", { name: "Komanda" }),
	).not.toBeInTheDocument();
	expect(getSbStommeTeam).not.toHaveBeenCalled();
});

it("opens the Team section directly and uses the organization's language", async () => {
	const siteId = "english-project";
	const actor = { siteId, role: "foreman", userId: "manager" } as const;
	jest
		.mocked(getWorkspaceAccess)
		.mockResolvedValue(descriptor(siteId, actor.role));
	jest.mocked(getOrganizationLanguageByUserId).mockResolvedValue("en");
	jest.mocked(getSbStommeTeam).mockResolvedValue({
		actor,
		permissions: projectPermissions(actor),
		workers: [],
		users: [],
	});
	mockSearch.set("section", "team");
	const previous = Object.getOwnPropertyDescriptor(
		HTMLElement.prototype,
		"scrollIntoView",
	);
	const scroll = jest.fn();
	Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
		configurable: true,
		value: scroll,
	});
	try {
		render(
			await ProjectSettingsPage({
				params: Promise.resolve({ siteId }),
				searchParams: Promise.resolve({ section: "team" }),
			}),
		);
		expect(screen.getByRole("heading", { name: "Team" })).toBeVisible();
		expect(
			await screen.findByText(
				"No workers have been assigned to this project yet.",
			),
		).toBeVisible();
		await waitFor(() =>
			expect(scroll).toHaveBeenCalledWith({ block: "start" }),
		);
	} finally {
		if (previous)
			Object.defineProperty(HTMLElement.prototype, "scrollIntoView", previous);
		else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
	}
});
