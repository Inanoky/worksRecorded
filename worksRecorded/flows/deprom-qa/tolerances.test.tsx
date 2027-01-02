import { render, screen } from "@testing-library/react";
import Tolerances from "@/app/deprom-qa/[siteId]/tolerances/page";
import { readBoard } from "./store";

const mockGetUser = jest.fn();
jest.mock("@kinde-oss/kinde-auth-nextjs/server", () => ({
	getKindeServerSession: () => ({ getUser: mockGetUser }),
}));
jest.mock("@kinde-oss/kinde-auth-nextjs/components", () => ({
	LoginLink: ({ postLoginRedirectURL }: { postLoginRedirectURL: string }) => (
		<a href={postLoginRedirectURL}>Sign in</a>
	),
}));
jest.mock("./store", () => ({ readBoard: jest.fn() }));
jest.mock("next/navigation", () => ({
	notFound: () => {
		throw Error("Not found");
	},
}));
const openPage = () =>
	Tolerances({
		params: Promise.resolve({ siteId: "site" }),
		searchParams: Promise.resolve({ stage: "0", point: "1" }),
	});
it("requires sign-in and preserves the exact point on return", async () => {
	mockGetUser.mockResolvedValueOnce(null);
	render(await openPage());
	expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
		"href",
		"/deprom-qa/site/tolerances?stage=0&point=1",
	);
	expect(readBoard).not.toHaveBeenCalled();
});
it("hides examples from users without access to the board", async () => {
	mockGetUser.mockResolvedValueOnce({ id: "visitor" });
	(readBoard as jest.Mock).mockResolvedValueOnce(null);
	await expect(openPage()).rejects.toThrow("Not found");
	expect(readBoard).toHaveBeenCalledWith("site", "visitor");
});
it("labels the reference limits and shows the requested point only", async () => {
	mockGetUser.mockResolvedValueOnce({ id: "qa" });
	(readBoard as jest.Mock).mockResolvedValueOnce({ name: "Test" });
	render(await openPage());
	expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
		"Dimensions and diagonals",
	);
	expect(screen.getByText(/not approved limits/)).toBeInTheDocument();
	expect(screen.getByText(/±16 mm/)).toBeInTheDocument();
	expect(screen.queryByText("Window ID and position")).toBeNull();
});
