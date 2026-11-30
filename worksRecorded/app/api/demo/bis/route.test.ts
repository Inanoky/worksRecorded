/** @jest-environment node */
import { GET, POST } from "./route";

let mockUser: string | null;
jest.mock("@kinde-oss/kinde-auth-nextjs/server", () => ({
	getKindeServerSession: () => ({
		getUser: async () => (mockUser ? { id: mockUser } : null),
	}),
}));
jest.mock("@/lib/utils/super-user", () => ({
	isSuperUserId: (id: string | null) => id === "demo-admin",
}));

const base = "https://test.bis.gov.lv";
const origin = "http://localhost:3000";
const url = `${origin}/api/demo/bis`;
const fixtureEnv = {
	OZOLU_BIS_ACCESS_TOKEN: "fake-test-token",
	OZOLU_BIS_CASE_ID: "100",
	OZOLU_BIS_ROUND_ID: "200",
};
const originalEnv = process.env;
const originalFetch = globalThis.fetch;
let upstream: jest.Mock;

beforeEach(() => {
	process.env = { ...originalEnv, ...fixtureEnv };
	mockUser = "demo-admin";
	upstream = jest.fn();
	globalThis.fetch = upstream;
});
afterEach(() => {
	process.env = originalEnv;
	globalThis.fetch = originalFetch;
});

it("keeps Test House disabled and avoids BIS calls for unauthorized sessions", async () => {
	mockUser = null;
	expect(await (await GET(new Request(url))).json()).toEqual({
		enabled: false,
	});
	expect((await GET(new Request(`${url}?kind=responsiblePeople`))).status).toBe(
		403,
	);
	expect(
		(
			await POST(
				new Request(url, { method: "POST", headers: { Origin: origin } }),
			)
		).status,
	).toBe(403);
	expect(upstream).not.toHaveBeenCalled();
});

it("rejects external origins and cannot be pointed to a case supplied by the browser", async () => {
	expect(
		(
			await POST(
				new Request(url, {
					method: "POST",
					headers: { Origin: "https://other.example" },
				}),
			)
		).status,
	).toBe(403);
	expect(
		(
			await POST(
				new Request(url, {
					method: "POST",
					headers: { Origin: origin },
					body: JSON.stringify({
						operation: "sync",
						links: [],
						caseId: "999",
						base: "https://bis.gov.lv",
					}),
				}),
			)
		).status,
	).toBe(400);
	expect(upstream).not.toHaveBeenCalled();
});

it("keeps the connection disabled if the configured ID does not match Test House", async () => {
	upstream.mockResolvedValue(
		Response.json({
			data: [
				{ id: "100", attributes: { bis_case_name: "Different house" } },
				{ id: "101", attributes: { bis_case_name: "Test House" } },
			],
		}),
	);
	expect(await (await GET(new Request(url))).json()).toEqual({
		enabled: false,
	});
	expect(upstream).toHaveBeenCalledTimes(1);
});

it("creates a performed work only in the verified test case and round", async () => {
	upstream
		.mockResolvedValueOnce(
			Response.json({
				data: [{ id: "100", attributes: { bis_case_name: "Test House" } }],
			}),
		)
		.mockResolvedValueOnce(Response.json({ data: [{ id: "200" }] }))
		.mockResolvedValueOnce(
			Response.json({
				data: [
					{
						id: "10",
						attributes: {
							responsible_person_id: 10,
							responsible_person_type: "Person",
						},
					},
				],
			}),
		)
		.mockResolvedValueOnce(
			Response.json({ data: { id: "750", attributes: { status: "draft" } } }),
		);
	const response = await POST(
		new Request(url, {
			method: "POST",
			headers: { Origin: origin },
			body: JSON.stringify({
				operation: "send",
				id: "ozolu-1",
				eventDate: "2026-11-20",
				description: "Testa ieraksts",
				employees: 2,
				amount: 12,
				measurement: "12",
				quantityUnit: "m2",
				responsiblePersonId: 10,
				responsiblePersonType: "Person",
				projectDocumentIds: [],
				materials: [],
				attachments: [],
			}),
		}),
	);
	expect(response.status).toBe(200);
	expect((await response.json()).bisId).toBe("750");
	for (const [target, options] of upstream.mock.calls) {
		expect(target.origin).toBe(base);
		expect(options.redirect).toBe("error");
	}
	const [target, options] = upstream.mock.calls.at(-1)!;
	expect(target.pathname).toBe(
		"/bisp/api/portal/bis_cases/100/logbook/performed_works",
	);
	expect(options.method).toBe("POST");
	expect(JSON.parse(options.body).data).toMatchObject({
		type: "performed_work",
		attributes: {
			description: "[Ozolu:ozolu-1] Testa ieraksts",
			case_construction_round_id: 200,
		},
		relationships: {
			detail: {
				data: { attributes: { employees: 2, quantity: 12, measurement: 12 } },
			},
		},
	});
});
