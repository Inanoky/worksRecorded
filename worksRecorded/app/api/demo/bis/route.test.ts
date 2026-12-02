/** @jest-environment node */
import { GET, POST } from "./route";
import {
	GET as warehouseOptions,
	POST as warehousePost,
} from "./warehouse/route";

let mockUser: string | null;
jest.mock("@kinde-oss/kinde-auth-nextjs/server", () => ({
	getKindeServerSession: () => ({
		getUser: async () => (mockUser ? { id: mockUser } : null),
	}),
}));

const mockEnsureToken = jest.fn();
const mockListCases = jest.fn();
const mockListRounds = jest.fn();
const mockSiteBisConfig = jest.fn();
const mockLock = jest.fn();
jest.mock("@/server/actions/BIS/service", () => ({
	ensureUserBisAccessToken: (...args: unknown[]) => mockEnsureToken(...args),
	fetchBisAvailableCases: (...args: unknown[]) => mockListCases(...args),
	fetchBisCaseConstructionRounds: (...args: unknown[]) =>
		mockListRounds(...args),
	getSiteBisConfig: (...args: unknown[]) => mockSiteBisConfig(...args),
}));
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		$transaction: (fn: (tx: object) => unknown) => fn({ $queryRaw: mockLock }),
	},
}));

const base = "https://test.bis.gov.lv";
const origin = "http://localhost:3000";
const url = `${origin}/api/demo/bis`;
const fixtureEnv = {
	BIS_BASE_URL: base,
	OZOLU_BIS_OWNER_USER_ID: "demo-admin",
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
	mockEnsureToken.mockReset().mockResolvedValue({ accessToken: "live-token" });
	mockListCases
		.mockReset()
		.mockResolvedValue([{ id: "100", constructionName: "Project" }]);
	mockListRounds.mockReset().mockResolvedValue([{ id: "200", label: "Round" }]);
	mockSiteBisConfig.mockReset().mockResolvedValue(null);
	mockLock.mockReset().mockResolvedValue([{ locked: true }]);
});

it.each(["200", null])("sends diary draft once (round %s)", async (roundId) => {
	process.env.BIS_BASE_URL = "https://bis.gov.lv";
	if (roundId === null) mockListRounds.mockResolvedValue([]);
	const cookie = `ozolu_bis_live_selection=${encodeURIComponent(JSON.stringify({ userId: "demo-admin", caseId: "100", roundId: roundId ?? undefined }))}`;
	const body = JSON.stringify({
		operation: "send",
		id: "ozolu-live-row",
		eventDate: "2026-11-20",
		description: "Parauga darbs",
		employees: 2,
		amount: 12,
		measurement: "12",
		quantityUnit: "m2",
		responsiblePersonId: 10,
		responsiblePersonType: "Person",
		projectDocumentIds: [],
		materials: [],
		attachments: [],
	});
	const submit = (scope: string) =>
		POST(
			new Request(url, {
				method: "POST",
				headers: {
					Origin: origin,
					Cookie: cookie,
					"x-ozolu-bis-scope": scope,
				},
				body,
			}),
		);
	let created: object | null = null;
	upstream.mockImplementation(async (target: URL, init: RequestInit) => {
		expect(target.origin).toBe("https://bis.gov.lv");
		expect(init.headers).toMatchObject({
			Authorization: "Bearer live-token",
		});
		expect(init.redirect).toBe("error");
		if (target.pathname.endsWith("/available_responsible_persons")) {
			return Response.json({
				data: [
					{
						id: "10",
						attributes: {
							responsible_person_id: 10,
							responsible_person_type: "Person",
						},
					},
				],
			});
		}
		expect(target.pathname).toBe(
			"/bisp/api/portal/bis_cases/100/logbook/performed_works",
		);
		if (init.method === "GET") {
			expect(
				target.searchParams.get("search[case_construction_round_id]"),
			).toBe(roundId);
			expect(target.searchParams.get("search[description]")).toBe(
				"[Ozolu:ozolu-live-row]",
			);
			return Response.json({ data: created ? [created] : [] });
		}
		expect(init.method).toBe("POST");
		const payload = JSON.parse(String(init.body));
		expect(payload.data.attributes).toMatchObject({
			case_construction_round_id: roundId ? Number(roundId) : null,
			description: "[Ozolu:ozolu-live-row] Parauga darbs",
		});
		expect(payload.data.relationships.detail.data.attributes).toMatchObject({
			employees: 2,
			quantity: 12,
			measurement: 12,
		});
		created = {
			...payload.data,
			id: "750",
			attributes: { ...payload.data.attributes, status: "draft" },
		};
		return Response.json({ data: created });
	});
	const scope = `production:100:${roundId ?? "case"}`;
	const stale = await submit("100:200");
	expect(stale.status).toBe(409);
	expect(upstream).not.toHaveBeenCalled();
	mockLock.mockResolvedValueOnce([{ locked: false }]);
	const concurrent = await submit(scope);
	expect(concurrent.status).toBe(409);
	expect(upstream).not.toHaveBeenCalled();
	const first = await submit(scope);
	expect(first.status).toBe(200);
	expect(await first.json()).toMatchObject({ bisId: "750" });
	const retry = await submit(scope);
	expect(await retry.json()).toMatchObject({ bisId: "750" });
	expect(
		upstream.mock.calls.filter(([, init]) => init.method === "POST"),
	).toHaveLength(1);
});

it.each(["200", null])("sends receipt (round %s)", async (roundId) => {
	process.env.BIS_BASE_URL = "https://bis.gov.lv";
	if (roundId === null) mockListRounds.mockResolvedValue([]);
	const cookie = `ozolu_bis_live_selection=${encodeURIComponent(JSON.stringify({ userId: "demo-admin", caseId: "100", roundId: roundId ?? undefined }))}`;
	const headers = {
		Origin: origin,
		Cookie: cookie,
		"x-ozolu-bis-scope": `production:100:${roundId ?? "case"}`,
	};
	const endpoint = `${url}/warehouse`;
	const bisRoundId = roundId ? Number(roundId) : null;
	const material = {
		id: "10",
		attributes: {
			material_kind: "Betons",
			measurement: 12,
			case_construction_round_id: bisRoundId,
		},
	};
	const attributes = {
		case_construction_round_id: bisRoundId,
		event_date: "2026-11-20",
		status: "draft",
	};
	const created = { id: "880", attributes };
	let submitted = false;
	upstream.mockImplementation(async (target: URL, init: RequestInit) => {
		expect(target.origin).toBe("https://bis.gov.lv");
		const path = target.pathname;
		if (path.endsWith("/classifiers"))
			return Response.json({
				data: [{ id: "measure", attributes: { code: 12, name: "m3" } }],
			});
		if (path.endsWith("/construction_materials")) {
			expect(
				target.searchParams.get("filter[case_construction_round_id_eq]"),
			).toBe(roundId);
			return Response.json({
				data: [
					material,
					{
						...material,
						id: "11",
						attributes: {
							...material.attributes,
							case_construction_round_id: 201,
						},
					},
				],
			});
		}
		if (path.endsWith("/received_construction_product_attachments")) {
			expect(init.method).toBe("POST");
			expect((init.body as FormData).get("upload[file]")).toMatchObject({
				name: "ozolu-parauga-rekins.pdf",
				type: "application/pdf",
			});
			return Response.json({
				data: { attributes: { temp_uuid: "invoice-uuid" } },
			});
		}
		if (path.endsWith("/received_construction_products/880/detail"))
			return Response.json({
				data: {
					attributes: {
						identification_number: "[Ozolu:warehouse-row] Betons",
					},
				},
			});
		expect(path).toBe(
			"/bisp/api/portal/bis_cases/100/logbook/received_construction_products",
		);
		if (init.method === "GET")
			return Response.json({ data: submitted ? [created] : [] });
		expect(init.method).toBe("POST");
		expect(JSON.parse(String(init.body)).data).toMatchObject({
			type: "received_construction_product",
			attributes: {
				case_construction_round_id: bisRoundId,
				event_date: "2026-11-20",
			},
			relationships: {
				detail: {
					data: {
						attributes: {
							quantity: "2",
							construction_material_id: "10",
							identification_number: "[Ozolu:warehouse-row] Betons",
						},
					},
				},
				attachments: {
					data: [{ type: "shared_attachments", uuid: "invoice-uuid" }],
				},
			},
		});
		submitted = true;
		return Response.json({ data: created });
	});
	const options = await warehouseOptions(new Request(endpoint, { headers }));
	expect(await options.json()).toMatchObject({
		materialConfigurations: [{ id: "10", measurement_unit: "m3" }],
	});
	const send = (categoryId: string, document: string) =>
		warehousePost(
			new Request(endpoint, {
				method: "POST",
				headers,
				body: JSON.stringify({
					operation: "send",
					id: "warehouse-row",
					categoryId,
					name: "Betons",
					quantity: 2,
					eventDate: "2026-11-20",
					document,
				}),
			}),
		);
	expect((await send("10", "https://unrelated.example/file.pdf")).status).toBe(
		400,
	);
	expect((await send("11", "/demo/ozolu-parauga-rekins.pdf")).status).toBe(422);
	const accepted = await send("10", "/demo/ozolu-parauga-rekins.pdf");
	expect(accepted.status).toBe(200);
	expect(await accepted.json()).toMatchObject({ data: { id: "880" } });
	const retry = await send("10", "/demo/ozolu-parauga-rekins.pdf");
	expect(await retry.json()).toMatchObject({ data: { id: "880" } });
	expect(
		upstream.mock.calls.filter(
			([target, init]) =>
				target.pathname.endsWith("/received_construction_products") &&
				init.method === "POST",
		),
	).toHaveLength(1);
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
