import { render, screen } from "@testing-library/react";
import { redirect } from "next/navigation";
import { MembersTable } from "@/components/settings/MembersTable";
import { WorkersSettingsTable } from "@/components/settings/WorkersSettingsTable";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import { TGEM_ORGANIZATION_ID } from "@/lib/client-flows/constants";
import { getFlowModuleUi } from "@/lib/flows/registry";
import { resolveFlowModuleKeyForRuntime } from "@/lib/flows/resolve-flow-module-server";
import { DEFAULT_TGEM_NOTIFICATION_SETTINGS } from "@/lib/tgem-invoice-approval/notification-settings";
import { requireUser } from "@/lib/utils/requireUser";
import {
	getOrganizationMaterialConfigurationTemplateOptions,
	getOrganizationMaterialConfigurationTemplates,
} from "@/server/actions/material-configuration-template-actions";
import {
	getOrganizationWorkers,
	getWhatsappReminderLogs,
} from "@/server/actions/settings-actions";
import { getOrganizationIdByUserId } from "@/server/actions/shared-actions";
import { getTgemNotificationSettings } from "@/server/actions/tgem-notification-settings-actions";
import { loadOrganizationSettings } from "./load-settings";
import { OrganizationSettingsView } from "./OrganizationSettingsView";

jest.mock("@/lib/utils/requireUser", () => ({
	requireUser: jest.fn(async () => ({ id: "viewer" })),
}));
jest.mock("next/navigation", () => ({
	redirect: jest.fn(() => {
		throw new Error("redirect");
	}),
}));
jest.mock("@/server/actions/shared-actions", () => ({
	getOrganizationIdByUserId: jest.fn(),
	getOrganizationLanguageByUserId: async () => "lv",
}));
jest.mock("@/server/actions/settings-actions", () => ({
	getUserData: async () => [],
	getOrganizationWorkers: jest.fn(async () => ({ workers: [], projects: [] })),
	getWhatsappReminderLogs: jest.fn(async () => ({
		logs: [],
		nextCursor: null,
	})),
}));
jest.mock("@/server/actions/material-configuration-template-actions", () => ({
	getOrganizationMaterialConfigurationTemplates: jest.fn(async () => []),
	getOrganizationMaterialConfigurationTemplateOptions: jest.fn(async () => ({
		materialMeasures: [],
		materialTypes: [],
	})),
}));
jest.mock("@/lib/flows/registry", () => ({
	getFlowModuleUi: jest.fn(() => ({})),
}));
jest.mock("@/lib/flows/resolve-flow-module-server", () => ({
	resolveFlowModuleKeyForRuntime: jest.fn(async () => "tgem-invoice-approval"),
}));
jest.mock("@/server/actions/tgem-notification-settings-actions", () => ({
	getTgemNotificationSettings: jest.fn(async () => ({
		organizationId: "tgem-org",
		revision: 0,
		canManage: true,
		recipients: [],
		availableRecipients: [],
	})),
}));
jest.mock(
	"@/flows/tgem-invoice-approval/frontend/TgemNotificationSettings",
	() => ({
		TgemNotificationSettings: () => <div>TGEM approval notifications</div>,
	}),
);
jest.mock("@/flows/sbstomme-construction/SbStommeOrganizationTeam", () => ({
	SbStommeOrganizationTeam: () => <div>Organizācijas komanda</div>,
}));
jest.mock("@/components/settings/MembersTable", () => ({
	MembersTable: jest.fn(() => <div>Members</div>),
}));
jest.mock("@/components/settings/WorkersSettingsTable", () => ({
	WorkersSettingsTable: jest.fn(() => <div>Workers</div>),
}));
jest.mock("@/components/settings/WhatsappReminderLogsTable", () => ({
	WhatsappReminderLogsTable: () => <div>Reminder logs</div>,
}));
jest.mock(
	"@/components/settings/MaterialConfigurationTemplatesSettings",
	() => ({ MaterialConfigurationTemplatesSettings: () => <div>BIS</div> }),
);
jest.mock("@/components/settings/OrganizationLanguageSwitcher", () => ({
	OrganizationLanguageSwitcher: () => <div>Language</div>,
}));

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(getFlowModuleUi).mockReturnValue({});
});

it("simplifies only the specified TGEM organization and skips hidden-card queries", async () => {
	jest
		.mocked(getOrganizationIdByUserId)
		.mockResolvedValue(TGEM_ORGANIZATION_ID);
	render(<OrganizationSettingsView data={await loadOrganizationSettings()} />);
	expect(screen.getByText("Members")).toBeInTheDocument();
	expect(screen.getByText("Language")).toBeInTheDocument();
	expect(screen.getByText("TGEM approval notifications")).toBeInTheDocument();
	for (const title of ["BIS", "Workers", "Reminder logs"]) {
		expect(screen.queryByText(title)).not.toBeInTheDocument();
	}
	expect(jest.mocked(MembersTable).mock.calls[0][0]).toEqual(
		expect.objectContaining({
			titleVariant: "team",
			hideRole: true,
			hideStatus: true,
			hideReminders: true,
			hidePhone: false,
		}),
	);
	expect(getOrganizationWorkers).not.toHaveBeenCalled();
	expect(getWhatsappReminderLogs).not.toHaveBeenCalled();
	expect(getOrganizationMaterialConfigurationTemplates).not.toHaveBeenCalled();
});

it("omits notification configuration from settings data and hides it for non-admin members", async () => {
	jest
		.mocked(getOrganizationIdByUserId)
		.mockResolvedValue(TGEM_ORGANIZATION_ID);
	jest.mocked(getTgemNotificationSettings).mockResolvedValueOnce({
		organizationId: TGEM_ORGANIZATION_ID,
		revision: 0,
		canManage: false,
		deliveryConfigured: true,
		settings: DEFAULT_TGEM_NOTIFICATION_SETTINGS,
		recipients: [],
		availableRecipients: [],
	});
	const data = await loadOrganizationSettings();
	expect(data.tgemNotificationSettings).toBeNull();
	render(<OrganizationSettingsView data={data} />);
	expect(
		screen.queryByText("TGEM approval notifications"),
	).not.toBeInTheDocument();
	expect(screen.getByText("Members")).toBeInTheDocument();
	expect(screen.getByText("Language")).toBeInTheDocument();
});

it("hides cached notification settings whose server permission disallows editing", async () => {
	jest
		.mocked(getOrganizationIdByUserId)
		.mockResolvedValue(TGEM_ORGANIZATION_ID);
	const data = await loadOrganizationSettings();
	expect(data.tgemNotificationSettings?.canManage).toBe(true);
	const notificationSettings = data.tgemNotificationSettings;
	if (!notificationSettings)
		throw new Error("Expected editable notification settings");
	render(
		<OrganizationSettingsView
			data={{
				...data,
				tgemNotificationSettings: {
					...notificationSettings,
					canManage: false,
				},
			}}
		/>,
	);
	expect(
		screen.queryByText("TGEM approval notifications"),
	).not.toBeInTheDocument();
});

it("preserves other organizations even when they use the same flow", async () => {
	jest
		.mocked(getOrganizationIdByUserId)
		.mockResolvedValue("another-organization");
	render(<OrganizationSettingsView data={await loadOrganizationSettings()} />);
	for (const title of ["BIS", "Workers", "Reminder logs"]) {
		expect(screen.getByText(title)).toBeInTheDocument();
	}
	expect(getWhatsappReminderLogs).toHaveBeenCalledWith("another-organization");
	expect(jest.mocked(MembersTable).mock.calls[0][0]).toEqual(
		expect.objectContaining({
			titleVariant: "default",
			hideRole: false,
			hideStatus: false,
			hideReminders: false,
		}),
	);
});

it("preserves existing flow settings outside TGEM", async () => {
	jest
		.mocked(getOrganizationIdByUserId)
		.mockResolvedValue("another-organization");
	jest.mocked(getFlowModuleUi).mockReturnValue({
		hideOrganizationMaterialSettings: true,
		hideMemberReminderSettings: true,
		hideMemberRoleSettings: true,
		settingsTitleVariant: "adminPanel",
	});
	render(<OrganizationSettingsView data={await loadOrganizationSettings()} />);
	expect(screen.queryByText("BIS")).not.toBeInTheDocument();
	expect(screen.queryByText("Reminder logs")).not.toBeInTheDocument();
	expect(screen.getByText("Workers")).toBeInTheDocument();
	expect(jest.mocked(MembersTable).mock.calls[0][0]).toEqual(
		expect.objectContaining({ titleVariant: "adminPanel", hideStatus: false }),
	);
});

it("combines the two settings tables only for the SB STOMME organization", async () => {
	jest
		.mocked(getOrganizationIdByUserId)
		.mockResolvedValue(SB_STOMME_ORGANIZATION_ID);
	jest
		.mocked(resolveFlowModuleKeyForRuntime)
		.mockResolvedValueOnce("sbstomme-construction");
	jest.mocked(getFlowModuleUi).mockReturnValueOnce({
		hideWorkerProjectAssignment: true,
		showWorkerWhatsappLanguage: true,
	});
	render(<OrganizationSettingsView data={await loadOrganizationSettings()} />);
	expect(screen.getByText("Organizācijas komanda")).toBeVisible();
	expect(screen.queryByText("Members")).toBeNull();
	expect(screen.queryByText("Workers")).toBeNull();
	expect(screen.getByText("Reminder logs")).toBeVisible();
	expect(getOrganizationWorkers).toHaveBeenCalledWith(
		SB_STOMME_ORGANIZATION_ID,
		false,
	);
});

it("hides BIS templates and worker project assignments for SB Stomme", async () => {
	jest.mocked(getOrganizationIdByUserId).mockResolvedValue("myorg");
	jest
		.mocked(resolveFlowModuleKeyForRuntime)
		.mockResolvedValueOnce("sbstomme-construction");
	jest
		.mocked(getFlowModuleUi)
		.mockImplementationOnce(
			jest.requireActual<typeof import("@/lib/flows/registry")>(
				"@/lib/flows/registry",
			).getFlowModuleUi,
		);
	render(<OrganizationSettingsView data={await loadOrganizationSettings()} />);
	expect(screen.queryByText("BIS")).not.toBeInTheDocument();
	expect(getOrganizationMaterialConfigurationTemplates).not.toHaveBeenCalled();
	expect(
		getOrganizationMaterialConfigurationTemplateOptions,
	).not.toHaveBeenCalled();
	expect(jest.mocked(WorkersSettingsTable).mock.calls[0][0]).toMatchObject({
		showWhatsappLanguage: true,
		hideProjectAssignment: true,
	});
	expect(getOrganizationWorkers).toHaveBeenCalledWith("myorg", false);
});

it("resolves the organization from the authenticated user rather than a client argument", async () => {
	jest.mocked(getOrganizationIdByUserId).mockResolvedValue("assigned-org");
	const data = await loadOrganizationSettings();
	expect(getOrganizationIdByUserId).toHaveBeenCalledWith("viewer");
	expect(data.orgId).toBe("assigned-org");
	expect(getOrganizationWorkers).toHaveBeenCalledWith("assigned-org", true);
});

it("does not read settings without an assigned organization", async () => {
	jest.mocked(getOrganizationIdByUserId).mockResolvedValue(null);
	await expect(loadOrganizationSettings()).rejects.toThrow("redirect");
	expect(redirect).toHaveBeenCalledWith("/dashboard");
	expect(getOrganizationWorkers).not.toHaveBeenCalled();
	expect(getOrganizationMaterialConfigurationTemplates).not.toHaveBeenCalled();
});

it("does not read settings when authentication fails", async () => {
	jest.mocked(requireUser).mockRejectedValueOnce(new Error("login required"));
	await expect(loadOrganizationSettings()).rejects.toThrow("login required");
	expect(getOrganizationIdByUserId).not.toHaveBeenCalled();
	expect(getOrganizationWorkers).not.toHaveBeenCalled();
});

it("does not load or render TGEM notification controls for construction organizations", async () => {
	jest.mocked(getOrganizationIdByUserId).mockResolvedValue("construction-org");
	jest
		.mocked(resolveFlowModuleKeyForRuntime)
		.mockResolvedValueOnce("default-construction");
	render(<OrganizationSettingsView data={await loadOrganizationSettings()} />);
	expect(screen.getByText("BIS")).toBeVisible();
	expect(
		screen.queryByText("TGEM approval notifications"),
	).not.toBeInTheDocument();
	expect(getTgemNotificationSettings).not.toHaveBeenCalled();
});
