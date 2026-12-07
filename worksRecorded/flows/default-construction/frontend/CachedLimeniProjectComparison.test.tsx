import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { RetainedView } from "@/components/providers/RetainedView";
import { CachedLimeniProjectComparison } from "./CachedLimeniProjectComparison";

const mockRead = jest.fn();
const mockWrite = jest.fn();

jest.mock("../visual/project-persistent-cache", () => ({
	PersistentProjectCache: jest.fn().mockImplementation(() => ({
		read: mockRead,
		write: mockWrite,
	})),
}));

jest.mock("next/navigation", () => ({
	usePathname: () => "/dashboard/project-comparison",
}));

const scope = "user:limeni";
const data = (name: string) => ({
	projects: [{ id: "site", name, source: "journal" as const, works: {} }],
});

function response(status: number, name?: string, account = scope) {
	return {
		status,
		ok: status === 200,
		headers: { get: () => '"new"' },
		json: async () => ({ scope: account, data: data(name ?? "") }),
	};
}

const originalFetch = global.fetch;
const mockFetch = jest.fn();

beforeEach(() => {
	jest.clearAllMocks();
	global.fetch = mockFetch;
	mockWrite.mockResolvedValue(undefined);
	mockRead.mockResolvedValue({ scope, etag: '"old"', data: data("Saglabāts") });
});

afterEach(() => {
	global.fetch = originalFetch;
	jest.restoreAllMocks();
});

it("opens from disk before the request completes and reopens without another request", async () => {
	let complete: (value: ReturnType<typeof response>) => void = () => {};
	mockFetch.mockImplementationOnce(
		() =>
			new Promise<ReturnType<typeof response>>((resolve) => {
				complete = resolve;
			}),
	);
	const view = (active: boolean) => (
		<RetainedView active={active}>
			<CachedLimeniProjectComparison scope={scope} />
		</RetainedView>
	);
	const { rerender } = render(view(true));
	expect(await screen.findByText("Saglabāts")).toBeVisible();
	expect(mockFetch).toHaveBeenCalledWith(
		"/api/limeni/project-comparison",
		expect.objectContaining({ headers: { "If-None-Match": '"old"' } }),
	);
	await act(async () => complete(response(200, "Atjaunots")));
	expect(await screen.findByText("Atjaunots")).toBeVisible();
	expect(mockWrite).toHaveBeenCalledWith(
		expect.any(String),
		{ scope, etag: '"new"', data: data("Atjaunots") },
		7,
	);
	rerender(view(false));
	rerender(view(true));
	expect(screen.getByText("Atjaunots")).toBeVisible();
	expect(mockFetch).toHaveBeenCalledTimes(1);

	mockFetch.mockResolvedValueOnce(response(304));
	fireEvent.click(screen.getByRole("button", { name: "Atjaunot" }));
	await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));
	expect(screen.getByText("Atjaunots")).toBeVisible();
	expect(mockWrite).toHaveBeenCalledTimes(1);
});

it("keeps the previous data on a failed check and clears it after access is denied", async () => {
	mockFetch.mockRejectedValueOnce(new Error("offline"));
	render(<CachedLimeniProjectComparison scope={scope} />);
	expect(
		await screen.findByText(/Redzami pēdējie saglabātie dati/),
	).toBeVisible();
	expect(screen.getByText("Saglabāts")).toBeVisible();
	mockFetch.mockResolvedValueOnce(response(403));
	fireEvent.click(screen.getByRole("button", { name: "Atjaunot" }));
	expect(await screen.findByRole("alert")).toHaveTextContent("nav pieejams");
	expect(screen.queryByText("Saglabāts")).not.toBeInTheDocument();
	expect(mockWrite).toHaveBeenLastCalledWith(expect.any(String), null, 7);
});
