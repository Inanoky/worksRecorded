/** @jest-environment node */

import { getKindeServerSession } from "@kinde-oss/kinde-auth-nextjs/server";
import {
	getLimeniComparisonScope,
	loadLimeniProjectComparison,
	readLimeniComparisonRevision,
} from "@/flows/default-construction/backend/limeni-project-comparison";
import { GET } from "./route";

jest.mock("@kinde-oss/kinde-auth-nextjs/server", () => ({
	getKindeServerSession: jest.fn(),
}));
jest.mock(
	"@/flows/default-construction/backend/limeni-project-comparison",
	() => ({
		getLimeniComparisonScope: jest.fn(),
		loadLimeniProjectComparison: jest.fn(),
		readLimeniComparisonRevision: jest.fn(),
	}),
);
const revisions = new Map([["site", "version"]]);

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(getKindeServerSession).mockReturnValue({
		getUser: async () => ({ id: "user" }),
	} as ReturnType<typeof getKindeServerSession>);
	jest.mocked(getLimeniComparisonScope).mockResolvedValue("user:limeni");
	jest
		.mocked(readLimeniComparisonRevision)
		.mockResolvedValue({ etag: '"revision"', revisions });
	jest.mocked(loadLimeniProjectComparison).mockResolvedValue({ projects: [] });
});

const request = (etag: string) =>
	new Request("https://worksrecorded.com/api/limeni/project-comparison", {
		headers: { "If-None-Match": etag },
	});

it("checks access before serving a conditional response", async () => {
	jest.mocked(getLimeniComparisonScope).mockResolvedValue(null);
	const response = await GET(request('"revision"'));
	expect(response.status).toBe(403);
	expect(readLimeniComparisonRevision).not.toHaveBeenCalled();
	expect(loadLimeniProjectComparison).not.toHaveBeenCalled();
});

it("skips comparison calculations when the data has not changed", async () => {
	const unchanged = await GET(request('"revision"'));
	expect(unchanged.status).toBe(304);
	expect(loadLimeniProjectComparison).not.toHaveBeenCalled();
	const updated = await GET(request('"old"'));
	expect(await updated.json()).toEqual({
		scope: "user:limeni",
		data: { projects: [] },
	});
	expect(updated.headers.get("Cache-Control")).toBe("private, no-store");
	expect(updated.headers.get("ETag")).toBe('"revision"');
	expect(loadLimeniProjectComparison).toHaveBeenCalledTimes(1);
	expect(loadLimeniProjectComparison).toHaveBeenCalledWith(revisions);
});
