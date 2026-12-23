/** @jest-environment node */

import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import {
	withClientAdditionalAccess,
	withClientWeeklyAccess,
} from "./client-weekly-access";
import { requireSbStommeDiaryAccess } from "./diary-access";

jest.mock("@/lib/utils/db", () => ({ prisma: { $transaction: jest.fn() } }));
jest.mock("@/lib/utils/requireUser", () => ({ requireUser: jest.fn() }));
jest.mock("./diary-access", () => ({ requireSbStommeDiaryAccess: jest.fn() }));

const tx = {};
const site = { id: "site", organizationId: "org" };

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(requireUser).mockResolvedValue({ id: "manager" } as never);
	jest
		.mocked(prisma.$transaction)
		.mockImplementation(async (work) => work(tx as never));
});

it("authorizes through the existing project and flow guard for every report operation", async () => {
	jest
		.mocked(requireSbStommeDiaryAccess)
		.mockResolvedValue({ site: site as never, canManageTeam: true });
	const operation = jest.fn(async () => "saved");
	await expect(withClientWeeklyAccess("site", operation, true)).resolves.toBe(
		"saved",
	);
	expect(requireSbStommeDiaryAccess).toHaveBeenCalledWith(
		tx,
		"site",
		"manager",
		expect.anything(),
	);
	expect(operation).toHaveBeenCalledWith(tx, {
		site,
		userId: "manager",
		canManageTeam: true,
	});
});

it("allows a read-only organization owner to export but blocks saving a draft without a project management grant", async () => {
	jest
		.mocked(requireSbStommeDiaryAccess)
		.mockResolvedValue({ site: site as never, canManageTeam: false });
	const operation = jest.fn(async () => "read");
	await expect(withClientWeeklyAccess("site", operation)).resolves.toBe("read");
	await expect(
		withClientWeeklyAccess("site", operation, true),
	).rejects.toMatchObject({ status: 403 });
	expect(operation).toHaveBeenCalledTimes(1);
});

it("does not execute data or translation actions for an inaccessible project or unauthenticated request", async () => {
	jest
		.mocked(requireSbStommeDiaryAccess)
		.mockRejectedValue(new Error("Nav piekļuves projektam."));
	const operation = jest.fn();
	await expect(
		withClientWeeklyAccess("foreign", operation),
	).rejects.toMatchObject({ status: 403 });
	jest.mocked(requireUser).mockRejectedValue(new Error("No session"));
	await expect(withClientWeeklyAccess("site", operation)).rejects.toMatchObject(
		{ status: 401 },
	);
	expect(operation).not.toHaveBeenCalled();
});

it("uses the same project access guard for additional work reports without writing business records", async () => {
	jest
		.mocked(requireSbStommeDiaryAccess)
		.mockResolvedValue({ site: site as never, canManageTeam: true });
	const operation = jest.fn(async () => "report");
	await expect(withClientAdditionalAccess("site", operation)).resolves.toBe(
		"report",
	);
	expect(requireSbStommeDiaryAccess).toHaveBeenCalledWith(
		tx,
		"site",
		"manager",
		expect.anything(),
	);
	jest
		.mocked(requireSbStommeDiaryAccess)
		.mockRejectedValue(new Error("Nav piekļuves projektam."));
	await expect(
		withClientAdditionalAccess("foreign", operation),
	).rejects.toMatchObject({ status: 403 });
	expect(operation).toHaveBeenCalledTimes(1);
});
