import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import { GET } from "./route";

const mockUser = {
	findUnique: jest.fn(),
	findFirst: jest.fn(),
	delete: jest.fn(),
	create: jest.fn(),
};
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		get user() {
			return mockUser;
		},
		$transaction: (callback: (tx: { user: typeof mockUser }) => unknown) =>
			callback({ user: mockUser }),
	},
}));
jest.mock("@kinde-oss/kinde-auth-nextjs/server", () => ({
	getKindeServerSession: () => ({
		getUser: async () => ({
			id: "active",
			email: "new@example.com",
			given_name: "Profile",
			family_name: "Name",
		}),
	}),
}));
jest.mock("next/server", () => ({
	NextResponse: { redirect: (url: string) => url },
}));
jest.mock("@/lib/tgem-invoice-approval/access", () => ({
	ensureTgemAccessDefaults: jest.fn(),
}));

it.each([SB_STOMME_ORGANIZATION_ID, "other"])(
	"retains the invited contact fields on activation only in SB STOMME (%s)",
	async (organizationId) => {
		jest.clearAllMocks();
		mockUser.findUnique.mockResolvedValue(null);
		mockUser.findFirst.mockResolvedValue({ id: "pending", organizationId });
		const contact = {
			firstName: "Anna",
			lastName: "Liepa",
			phone: "37120000001",
			role: "project manager",
			remindersEnabled: true,
			reminderTime: new Date("1970-01-01T16:00:00Z"),
			reminderText: "Sveiki",
		};
		mockUser.delete.mockResolvedValue({
			id: "pending",
			organizationId,
			...contact,
		});
		mockUser.create.mockResolvedValue({ id: "active" });
		await GET();
		expect(mockUser.delete).toHaveBeenCalledWith({ where: { id: "pending" } });
		const created = mockUser.create.mock.calls[0][0].data;
		expect(created).toMatchObject({
			organizationId,
			id: "active",
			status: "active",
		});
		if (organizationId === SB_STOMME_ORGANIZATION_ID)
			expect(created).toMatchObject(contact);
		else {
			expect(created).toMatchObject({ firstName: "Profile", lastName: "Name" });
			expect(created).not.toHaveProperty("role");
			expect(created).not.toHaveProperty("phone");
		}
	},
);
