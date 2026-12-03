import { Client } from "langsmith/client";
import { GET } from "./route";

jest.mock("langsmith/client", () => ({ Client: jest.fn() }));
jest.mock("next/server", () => ({
	NextResponse: {
		json: (body: unknown, options?: { status: number }) => ({
			status: options?.status ?? 200,
			json: async () => body,
		}),
	},
}));

const originalEnv = process.env;
const originalFetch = global.fetch;
const now = "2026-12-03T11:00:00.000Z";
const projectId = "01a1e3f5-a337-7fc0-a759-668da312b9e5";
const notificationUrl = "https://monitor.example.test/heartbeat";

afterEach(() => {
	process.env = originalEnv;
	global.fetch = originalFetch;
	jest.useRealTimers();
	jest.resetAllMocks();
});

it("queries the v2 project time window and preserves the heartbeat payload", async () => {
	process.env = {
		...originalEnv,
		CRON_SECRET: "test-secret",
		LANGSMITH_PROJECT: "test-project",
		LANGSMITH_HEARTBEAT_WEBHOOK_URL: notificationUrl,
		LANGSMITH_HEARTBEAT_LOOKBACK_MINUTES: "11",
		LANGSMITH_HEARTBEAT_LIMIT: "1",
		LANGSMITH_HEARTBEAT_TAG: 'works-"recorded"',
	};
	jest.useFakeTimers().setSystemTime(new Date(now));
	const readProject = jest.fn().mockResolvedValue({ id: projectId });
	const readSecondRun = jest.fn();
	const query = jest.fn(async function* () {
		yield {
			id: "run-id",
			trace_id: "trace-id",
			name: "Process report",
			run_type: "CHAIN",
			start_time: "2026-12-03T10:59:00Z",
			end_time: "2026-12-03T10:59:02Z",
			tags: ["works-recorded"],
			extra: { metadata: { flow: "whatsapp-site-manager" } },
			outputs: { text: "Darbs saglabāts." },
		};
		readSecondRun();
	});
	jest
		.mocked(Client)
		.mockImplementation(
			() => ({ readProject, runs: { query } }) as unknown as Client,
		);
	const notify = jest.fn().mockResolvedValue({ ok: true });
	global.fetch = notify;

	const result = await GET({
		url: "https://app.example.test/api/webhook/langsmith-heartbeat",
		headers: { get: () => "Bearer test-secret" },
	} as unknown as Request);

	expect(readProject).toHaveBeenCalledWith({ projectName: "test-project" });
	expect(query).toHaveBeenCalledWith({
		project_ids: [projectId],
		is_root: true,
		min_start_time: "2026-12-03T10:49:00.000Z",
		max_start_time: now,
		page_size: 1,
		filter: 'has(tags, "works-\\"recorded\\"")',
		selects: expect.arrayContaining(["ID", "TRACE_ID", "EXTRA", "OUTPUTS"]),
	});
	expect(readSecondRun).not.toHaveBeenCalled();
	expect(notify).toHaveBeenCalledTimes(1);
	expect(notify.mock.calls[0][0]).toBe(notificationUrl);
	expect(JSON.parse(notify.mock.calls[0][1].body)).toMatchObject({
		dedupeKey: "run-id",
		project: "test-project",
		run: {
			traceId: "trace-id",
			runType: "chain",
			latencyMs: 2000,
			flow: "whatsapp-site-manager",
			outputPreview: "Darbs saglabāts.",
		},
	});
	expect(result.status).toBe(200);
	await expect(result.json()).resolves.toMatchObject({
		delivered: 1,
		runsChecked: 1,
	});
});
