import { act, render, waitFor } from "@testing-library/react";
import { WorkspaceCatalogRefresh } from "./WorkspaceCatalogRefresh";
import { WorkspaceNavigationContext } from "./WorkspaceNavigation";
import { createWorkspaceStore } from "./workspace-store";

const mockRouter = { refresh: jest.fn() };
jest.mock("next/navigation", () => ({
	usePathname: () => window.location.pathname,
	useRouter: () => mockRouter,
}));

const originalFetch = global.fetch;

beforeEach(() => {
	mockRouter.refresh.mockClear();
	window.history.replaceState(null, "", "/dashboard");
	jest.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});

afterEach(() => {
	global.fetch = originalFetch;
	jest.restoreAllMocks();
});

function renderCatalog() {
	const store = createWorkspaceStore("user", "org");
	const clear = jest.spyOn(store, "clear");
	const workspace = { store, navigate: () => false };
	const view = () => (
		<WorkspaceNavigationContext.Provider value={workspace}>
			<WorkspaceCatalogRefresh scope="user:org" revision="r1" />
		</WorkspaceNavigationContext.Provider>
	);
	const app = render(view());
	return {
		clear,
		navigate(path: string) {
			window.history.replaceState(null, "", path);
			app.rerender(view());
		},
	};
}

function catalogResponse(scope: string, revision: string) {
	return { status: 200, ok: true, json: async () => ({ scope, revision }) };
}

it("keeps the catalog request alive when opening a project and refreshes on return", async () => {
	const first = Promise.withResolvers<ReturnType<typeof catalogResponse>>();
	const request = jest
		.fn()
		.mockReturnValueOnce(first.promise)
		.mockResolvedValueOnce(catalogResponse("user:org", "r2"));
	global.fetch = request;
	const catalog = renderCatalog();
	const [, options] = request.mock.calls[0];

	catalog.navigate("/dashboard/sites/site/dashboard");
	expect(options.signal.aborted).toBe(false);
	await act(async () => first.resolve(catalogResponse("user:org", "r2")));
	expect(mockRouter.refresh).not.toHaveBeenCalled();

	catalog.navigate("/dashboard");
	await waitFor(() => expect(mockRouter.refresh).toHaveBeenCalledTimes(1));
	expect(request.mock.calls[1][1].headers).toEqual({
		"If-None-Match": '"user:org:r1"',
	});
});

it("invalidates retained routes after the active organization changes", async () => {
	global.fetch = jest
		.fn()
		.mockResolvedValue(catalogResponse("user:new-org", "r1"));
	const catalog = renderCatalog();
	await waitFor(() => expect(catalog.clear).toHaveBeenCalledTimes(1));
	expect(mockRouter.refresh).toHaveBeenCalledTimes(1);
});

it("keeps the current workspace during a temporary request failure", async () => {
	const request = jest
		.fn()
		.mockResolvedValueOnce({ status: 503, ok: false })
		.mockResolvedValueOnce(catalogResponse("user:org", "r2"));
	global.fetch = request;
	const catalog = renderCatalog();
	await act(async () => expect(request).toHaveBeenCalledTimes(1));
	await act(async () => {
		window.dispatchEvent(new Event("focus"));
	});
	expect(mockRouter.refresh).toHaveBeenCalledTimes(1);
	expect(catalog.clear).not.toHaveBeenCalled();
});
