import { loadWorkspaceCatalogRevision } from "@/components/projects/workspace-catalog";
import { GET } from "./route";

const mockGetUser = jest.fn();
jest.mock("@kinde-oss/kinde-auth-nextjs/server", () => ({
	getKindeServerSession: () => ({ getUser: mockGetUser }),
}));
jest.mock("@/components/projects/workspace-catalog", () => ({
	loadWorkspaceCatalogRevision: jest.fn(),
}));
const original = { Request: global.Request, Response: global.Response };
beforeAll(() =>
	Object.assign(
		global,
		jest.requireActual("next/dist/compiled/@edge-runtime/primitives/fetch"),
	),
);
afterAll(() => Object.assign(global, original));
beforeEach(() => {
	jest.clearAllMocks();
	mockGetUser.mockResolvedValue({ id: "user" });
	jest
		.mocked(loadWorkspaceCatalogRevision)
		.mockResolvedValue({ scope: "user:org", revision: "r1" });
});
it("returns a bodyless unchanged response scoped to the authenticated identity", async () => {
	const response = await GET(
		new Request("https://test", {
			headers: { "If-None-Match": '"user:org:r1"' },
		}),
	);
	expect(response.status).toBe(304);
	expect(await response.text()).toBe("");
	expect(loadWorkspaceCatalogRevision).toHaveBeenCalledWith("user");
});
it.each(["other:org:r1", "user:previous-org:r1"])(
	"does not reuse a cache tag for %s",
	async (oldTag) => {
		const response = await GET(
			new Request("https://test", {
				headers: { "If-None-Match": `"${oldTag}"` },
			}),
		);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			scope: "user:org",
			revision: "r1",
		});
	},
);
it("checks authentication before looking up the project catalog", async () => {
	mockGetUser.mockResolvedValue(null);
	expect((await GET(new Request("https://test"))).status).toBe(401);
	expect(loadWorkspaceCatalogRevision).not.toHaveBeenCalled();
});
it("keeps a temporary session lookup failure distinct from signing out", async () => {
	mockGetUser.mockRejectedValue(new Error("Session lookup failed"));
	const response = await GET(new Request("https://test"));
	expect(response.status).toBe(503);
	expect(response.headers.get("Cache-Control")).toBe("private, no-store");
	expect(loadWorkspaceCatalogRevision).not.toHaveBeenCalled();
});

it("keeps a temporary catalog failure distinct from signing out", async () => {
	jest
		.mocked(loadWorkspaceCatalogRevision)
		.mockRejectedValue(new Error("Database timeout"));
	const response = await GET(new Request("https://test"));
	expect(response.status).toBe(503);
	expect(response.headers.get("ETag")).toBeNull();
});
