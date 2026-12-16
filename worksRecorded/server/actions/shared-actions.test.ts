const redirectMock = jest.fn((url: string) => {
	const error = new Error("NEXT_REDIRECT") as Error & { digest: string };
	error.digest = `NEXT_REDIRECT;replace;${url}`;
	throw error;
});

jest.mock("next/navigation", () => ({
	redirect: redirectMock,
}));

jest.mock("@/lib/utils/db", () => ({
	prisma: {
		user: {
			findUnique: jest.fn(),
		},
		organization: {
			findUnique: jest.fn(),
		},
		site: {
			create: jest.fn(),
			findFirst: jest.fn(),
			findMany: jest.fn(),
			update: jest.fn(),
		},
		subscription: {
			findUnique: jest.fn(),
		},
	},
}));

jest.mock("@/lib/utils/requireUser", () => ({
	requireUser: jest.fn(),
}));

jest.mock("@/lib/utils/stripe", () => ({
	stripe: {
		customers: {
			create: jest.fn(),
		},
		checkout: {
			sessions: {
				create: jest.fn(),
			},
		},
	},
}));

import defaultConfigLV from "@/components/sitediary/configs/defaultConfigLV_27042026.json";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import { FLOW_CONFIG_ADMIN_USER_ID } from "@/lib/production-flow/config";
import { defaultProgram } from "@/lib/utils/DefaultProgram";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import { CreateSiteAction, orgCheck, updateSiteAction } from "./shared-actions";

jest.mock("@/flows/sbstomme-construction/access", () => ({
	approvedActor: jest.fn(),
}));

beforeAll(() => {
	if (!globalThis.structuredClone) {
		globalThis.structuredClone = <T>(value: T) =>
			JSON.parse(JSON.stringify(value)) as T;
	}
});

function createSiteFormData(
	overrides: Partial<
		Record<"name" | "description" | "subdirectory", string>
	> = {},
) {
	const formData = new FormData();
	formData.set("name", overrides.name ?? "Jauns projekts");
	formData.set("description", overrides.description ?? "Projekta apraksts");
	formData.set("subdirectory", overrides.subdirectory ?? "Brivibas 10");
	return formData;
}

describe("SB Stomme project weather coordinates", () => {
	const actor = { role: "foreman", siteId: "pilot", userId: "user-1" } as const;

	beforeEach(() => {
		jest.clearAllMocks();
		jest
			.mocked(requireUser)
			.mockResolvedValue({ id: actor.userId } as Awaited<
				ReturnType<typeof requireUser>
			>);
		jest
			.mocked(prisma.site.findFirst)
			.mockResolvedValue({ id: "pilot", organizationId: "org-1" } as never);
		jest
			.mocked(approvedActor)
			.mockResolvedValue({ actor, organizationId: "org-1" });
	});

	function coordinateForm(latitude: string, longitude: string) {
		const form = createSiteFormData();
		form.set("siteId", "pilot");
		form.set("weatherLatitude", latitude);
		form.set("weatherLongitude", longitude);
		form.set(
			"geofencePolygon",
			'[{"lat":56,"lng":24},{"lat":56,"lng":25},{"lat":57,"lng":25}]',
		);
		return form;
	}

	it("saves manually entered coordinates alongside the existing project geofence", async () => {
		const form = coordinateForm("56,95", "24.1");
		await expect(updateSiteAction(form)).resolves.toMatchObject({
			success: true,
		});
		expect(approvedActor).toHaveBeenCalledWith(
			prisma,
			"pilot",
			{ kind: "user", id: "user-1" },
			"org-1",
		);
		expect(prisma.site.update).toHaveBeenCalledWith(
			expect.objectContaining({
				data: expect.objectContaining({
					geofenceMapLink: "https://www.google.com/maps/@56.95,24.1,18z",
					geofencePolygon: JSON.parse(String(form.get("geofencePolygon"))),
				}),
			}),
		);
	});

	it("rejects incomplete or invalid coordinate pairs and checks pilot permission before saving", async () => {
		await expect(
			updateSiteAction(coordinateForm("56", "")),
		).resolves.toMatchObject({ success: false });
		await expect(
			updateSiteAction(coordinateForm("92", "24")),
		).resolves.toMatchObject({ success: false });
		jest.mocked(approvedActor).mockResolvedValueOnce(null);
		await expect(
			updateSiteAction(coordinateForm("56", "24")),
		).resolves.toMatchObject({ success: false });
		expect(prisma.site.update).not.toHaveBeenCalled();
	});
});

describe("CreateSiteAction", () => {
	beforeEach(() => {
		jest.clearAllMocks();

		jest.mocked(requireUser).mockResolvedValue({
			id: "user-1",
		} as Awaited<ReturnType<typeof requireUser>>);

		jest.mocked(prisma.user.findUnique).mockResolvedValue({
			organizationId: "org-1",
		} as never);

		jest.mocked(prisma.organization.findUnique).mockResolvedValue({
			orgLanguage: "lv",
		} as never);
	});

	it("creates another site for a user without checking subscription or existing site count", async () => {
		await expect(
			CreateSiteAction(undefined, createSiteFormData()),
		).rejects.toMatchObject({
			digest: "NEXT_REDIRECT;replace;/dashboard/sites",
		});

		expect(prisma.subscription.findUnique).not.toHaveBeenCalled();
		expect(prisma.site.findMany).not.toHaveBeenCalled();
		expect(prisma.site.create).toHaveBeenCalledWith({
			data: {
				description: "Projekta apraksts",
				name: "Jauns projekts",
				subdirectory: "Brivibas 10",
				userId: "user-1",
				organizationId: "org-1",
				siteDiaryRecordsMap: defaultConfigLV,
				sitediarysettings: {
					create: {
						userId: "user-1",
						organizationId: "org-1",
						schema: JSON.stringify(defaultProgram),
					},
				},
			},
		});
		expect(redirectMock).toHaveBeenCalledWith("/dashboard/sites");
	});

	it("returns validation errors without creating a site", async () => {
		const result = await CreateSiteAction(
			undefined,
			createSiteFormData({ name: "" }),
		);

		expect(result).toEqual(
			expect.objectContaining({
				status: "error",
			}),
		);
		expect(prisma.site.create).not.toHaveBeenCalled();
		expect(redirectMock).not.toHaveBeenCalled();
	});

	it("inherits FIMA collaboration only from a configured project in the same organization", async () => {
		jest
			.mocked(prisma.site.findFirst)
			.mockResolvedValueOnce(null)
			.mockResolvedValueOnce({ id: "fima-project" } as never);
		await expect(
			CreateSiteAction(undefined, createSiteFormData()),
		).rejects.toMatchObject({
			digest: "NEXT_REDIRECT;replace;/dashboard/sites",
		});
		expect(prisma.site.findFirst).toHaveBeenCalledWith(
			expect.objectContaining({
				where: {
					organizationId: "org-1",
					siteDiaryRecordsMap: {
						path: ["otherSettings", "fimaCollaboration"],
						equals: true,
					},
				},
			}),
		);
		expect(prisma.site.create).toHaveBeenCalledWith({
			data: expect.objectContaining({
				siteDiaryRecordsMap: expect.objectContaining({
					otherSettings: expect.objectContaining({
						fimaCollaboration: true,
						fitDiaryTableToWidth: true,
					}),
				}),
			}),
		});
	});
	it("inherits the quantity profile from another organization project", async () => {
		jest
			.mocked(prisma.site.findFirst)
			.mockResolvedValueOnce({ id: "site-1" } as never);

		await expect(
			CreateSiteAction(undefined, createSiteFormData()),
		).rejects.toMatchObject({
			digest: "NEXT_REDIRECT;replace;/dashboard/sites",
		});

		expect(prisma.site.create).toHaveBeenCalledWith({
			data: expect.objectContaining({
				siteDiaryRecordsMap: expect.objectContaining({
					otherSettings: expect.objectContaining({
						defaultConstructionQuantityPlanActual: { enabled: true },
					}),
				}),
			}),
		});
	});
});

describe("orgCheck", () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it("allows the configured superuser to open any project", async () => {
		const site = {
			id: "site-2",
			name: "Other project",
			organizationId: "org-2",
		};
		jest.mocked(prisma.site.findFirst).mockResolvedValue(site as never);

		await expect(
			orgCheck(FLOW_CONFIG_ADMIN_USER_ID, "site-2"),
		).resolves.toEqual(site);
		expect(prisma.site.findFirst).toHaveBeenCalledWith({
			where: { id: "site-2" },
			select: { id: true, name: true, organizationId: true },
		});
	});

	it("denies the organization-switching admin access to another organization's project", async () => {
		const userId = "kp_2f5c0987b83a4162ac8819f6339534f8";
		jest.mocked(prisma.site.findFirst).mockResolvedValue(null);

		await expect(orgCheck(userId, "site-2")).resolves.toBe(false);
		expect(prisma.site.findFirst).toHaveBeenCalledWith({
			where: {
				id: "site-2",
				organization: { users: { some: { id: userId } } },
			},
			select: { id: true, name: true, organizationId: true },
		});
	});

	it("keeps organization membership checks for regular users", async () => {
		jest.mocked(prisma.site.findFirst).mockResolvedValue(null);

		await expect(orgCheck("regular-user", "site-2")).resolves.toBe(false);
		expect(prisma.site.findFirst).toHaveBeenCalledWith({
			where: {
				id: "site-2",
				organization: { users: { some: { id: "regular-user" } } },
			},
			select: { id: true, name: true, organizationId: true },
		});
	});
});
