import { getAuthorizedProjectSite } from "@/lib/projects/authorized-project-site";
import { requireUser } from "@/lib/utils/requireUser";
import { getProdevBisReview, saveProdevBisReview } from "./prodev-bis-review";

const database = {
	query: jest.fn(),
	update: jest.fn(),
	transaction: jest.fn(),
	actor: jest.fn(),
};
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		$queryRaw: (...args: unknown[]) => database.query(...args),
		user: { findUnique: (...args: unknown[]) => database.actor(...args) },
		$transaction: (...args: unknown[]) => database.transaction(...args),
	},
}));
jest.mock("@/lib/projects/authorized-project-site", () => ({
	getAuthorizedProjectSite: jest.fn(),
}));
jest.mock("@/lib/utils/requireUser", () => ({ requireUser: jest.fn() }));

const scope = {
	siteId: "c39cb04c-8ce5-477d-acd0-99586a82d850",
	recordId: "52d7cc72-a72f-49eb-a0ea-800279bb1716",
};
const change = {
	...scope,
	requestId: "51d11e4d-f40a-4c88-a2de-2d8466a0d8d8",
	status: "send_to_bis" as const,
	expectedVersion: 0,
};
const site = {
	id: scope.siteId,
	organizationId: "org",
	organization: { name: "ProDev", orgLanguage: "lv" },
};

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(requireUser).mockResolvedValue({ id: "reviewer" } as never);
	jest.mocked(getAuthorizedProjectSite).mockResolvedValue(site as never);
	database.actor.mockResolvedValue({
		firstName: "Testa",
		lastName: "Lietotājs",
	});
	database.query.mockResolvedValue([
		{ id: scope.recordId, evalMetadata: { priorMetadata: true } },
	]);
	database.transaction.mockImplementation((run) =>
		run({
			$queryRaw: database.query,
			$executeRaw: database.update,
		}),
	);
});

it("defaults to Nesūtīt for old records", async () => {
	await expect(getProdevBisReview(scope)).resolves.toEqual([
		{
			recordId: scope.recordId,
			state: { version: 0, status: "do_not_send", history: [] },
		},
	]);
	expect(database.query).toHaveBeenCalledWith(
		expect.objectContaining({
			values: [scope.recordId, scope.siteId, "org", scope.siteId, "org"],
		}),
	);
});

it("records the reviewer and the transition, retaining other metadata and ignoring retries", async () => {
	const [{ state: saved }] = await saveProdevBisReview(change);
	expect(saved).toMatchObject({
		status: "send_to_bis",
		version: 1,
		history: [
			{
				id: change.requestId,
				from: "do_not_send",
				to: "send_to_bis",
				actorId: "reviewer",
				actorName: "Testa Lietotājs",
				at: expect.any(String),
			},
		],
	});
	const [sql, payload] = database.update.mock.calls[0];
	expect(sql.join("?")).toContain('THEN member."evalMetadata"');
	expect(JSON.parse(payload)).toEqual([
		{ recordId: scope.recordId, state: saved },
	]);
	database.query.mockResolvedValue([
		{ id: scope.recordId, evalMetadata: { prodevBisReview: saved } },
	]);
	expect(await saveProdevBisReview(change)).toEqual([
		{ recordId: scope.recordId, state: saved },
	]);
	expect(database.update).toHaveBeenCalledTimes(1);
	await expect(
		saveProdevBisReview({
			...change,
			requestId: scope.recordId,
			status: "do_not_send",
		}),
	).rejects.toThrow("ir mainīta");
});

it.each(["ready_for_approval", "coordinate_with_prodev"] as const)(
	"marks every active sibling %s while keeping its history and version",
	async (status) => {
		const siblingId = "307f5d01-e733-4300-8ca1-6b59ab847e8b";
		const original = { originalDiaryRecordId: scope.recordId };
		database.query.mockResolvedValue([
			{
				id: siblingId,
				evalMetadata: {
					prodevDailySplit: original,
					prodevBisReview: { version: 4, status: "send_to_bis", history: [] },
				},
			},
			{ id: scope.recordId, evalMetadata: { prodevDailySplit: original } },
		]);
		await expect(
			saveProdevBisReview({ ...change, status }),
		).resolves.toMatchObject([
			{
				recordId: siblingId,
				state: {
					status,
					version: 5,
					history: [{ from: "send_to_bis" }],
				},
			},
			{
				recordId: scope.recordId,
				state: {
					status,
					version: 1,
					history: [{ from: "do_not_send" }],
				},
			},
		]);
		expect(database.update).toHaveBeenCalledTimes(1);
		expect(JSON.parse(database.update.mock.calls[0][1])).toMatchObject([
			{ recordId: siblingId, state: { status, version: 5 } },
			{ recordId: scope.recordId, state: { status, version: 1 } },
		]);
	},
);

it("saves all twenty split rows in one write", async () => {
	const group = Array.from({ length: 20 }, (_, index) => ({
		id: index === 0 ? scope.recordId : `sibling-${index}`,
		evalMetadata: {
			prodevDailySplit: { originalDiaryRecordId: scope.recordId },
		},
	}));
	database.query.mockResolvedValue(group);
	const saved = await saveProdevBisReview(change);
	expect(saved).toHaveLength(20);
	expect(database.update).toHaveBeenCalledTimes(1);
	expect(JSON.parse(database.update.mock.calls[0][1])).toEqual(saved);
});

it("rejects other organizations and other status values", async () => {
	jest
		.mocked(getAuthorizedProjectSite)
		.mockResolvedValue({ ...site, organization: { name: "FIMA" } } as never);
	await expect(saveProdevBisReview(change)).rejects.toThrow(
		"Nav piekļuves ProDev",
	);
	await expect(
		saveProdevBisReview({ ...change, status: "approved" } as never),
	).rejects.toThrow();
	expect(database.transaction).not.toHaveBeenCalled();
});
