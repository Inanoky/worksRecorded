import { act, render, screen, waitFor } from "@testing-library/react";
import { RetainedView } from "@/components/providers/RetainedView";
import { CachedLimeniGantt } from "./CachedLimeniGantt";

const mockRead = jest.fn(),
	mockWrite = jest.fn(),
	mockFetch = jest.fn();
jest.mock("../visual/project-persistent-cache", () => ({
	PersistentProjectCache: jest
		.fn()
		.mockImplementation(() => ({ read: mockRead, write: mockWrite })),
}));
jest.mock("../visual/actions", () => ({ saveVisualPlanProgress: jest.fn() }));
jest.mock("../visual/visual-client-cache", () => ({
	invalidateVisualPlanningClientCache: jest.fn(),
}));
jest.mock(
	"next/dynamic",
	() =>
		() =>
		({ data }: { data: { today: string } }) => <div>{data.today}</div>,
);
jest.mock("@/components/providers/ProjectOpeningOverlay", () => ({
	ProjectOpeningOverlay: () => null,
}));
const before = global.fetch;
const scope = "uid:org";
const view = (active: boolean) => (
	<RetainedView active={active}>
		<CachedLimeniGantt scope={scope} />
	</RetainedView>
);
beforeEach(() => {
	jest.clearAllMocks();
	global.fetch = mockFetch;
	mockRead.mockResolvedValue({
		data: { tasks: [], today: "cached" },
		scope,
		etag: "old",
	});
	mockWrite.mockResolvedValue(undefined);
});
afterEach(() => {
	global.fetch = before;
});
test("scoped cache renders before the network response, accepts the latest data and reopens without a new request", async () => {
	let finish: (value: unknown) => void = () => {};
	mockFetch.mockImplementationOnce(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	);
	const { rerender } = render(view(true));
	expect(await screen.findByText("cached")).toBeVisible();
	await waitFor(() =>
		expect(mockFetch).toHaveBeenCalledWith(
			"/api/limeni/grafiks",
			expect.objectContaining({ headers: { "If-None-Match": "old" } }),
		),
	);
	await act(async () =>
		finish({
			status: 200,
			ok: true,
			headers: { get: () => "new" },
			json: async () => ({ scope, data: { today: "new", tasks: [] } }),
		}),
	);
	expect(await screen.findByText("new")).toBeVisible();
	expect(mockWrite).toHaveBeenCalledWith(
		"grafiks:v1",
		expect.objectContaining({ scope, etag: "new" }),
		7,
	);
	rerender(view(false));
	rerender(view(true));
	expect(screen.getByText("new")).toBeVisible();
	expect(mockFetch).toHaveBeenCalledTimes(1);
});
test("denied access clears cached data", async () => {
	mockFetch.mockResolvedValue({ ok: false, status: 403 });
	render(view(true));
	await waitFor(() =>
		expect(mockWrite).toHaveBeenCalledWith("grafiks:v1", null),
	);
	expect(screen.queryByText("cached")).toBeNull();
});
