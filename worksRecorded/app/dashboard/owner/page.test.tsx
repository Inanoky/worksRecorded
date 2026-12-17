import { render, screen, within } from "@testing-library/react";
import { notFound, redirect } from "next/navigation";
import OwnerRoute from "@/app/owner/page";
import { getSbStommeOwnerProjects } from "@/flows/sbstomme-construction/owner-data";
import { loadDashboardAccount } from "@/lib/dashboard/dashboard-request-data";
import SbStommeOwnerPage from "./page";

jest.mock("next/navigation", () => ({
	notFound: jest.fn(() => {
		throw new Error("not found");
	}),
	redirect: jest.fn((path: string) => {
		throw new Error(`redirect ${path}`);
	}),
}));
jest.mock("@/lib/utils/requireUser", () => ({
	requireUser: async () => ({ id: "owner-user" }),
}));
jest.mock("@/lib/dashboard/dashboard-request-data", () => ({
	loadDashboardAccount: jest.fn(async () => ({ organizationId: "owner-org" })),
}));
jest.mock("@/flows/sbstomme-construction/owner-data", () => ({
	getSbStommeOwnerProjects: jest.fn(),
}));

it("routes /owner to the authenticated dashboard summary", () => {
	expect(OwnerRoute).toThrow("redirect /dashboard/owner");
	expect(redirect).toHaveBeenCalledWith("/dashboard/owner");
});

it("returns a 404 for users without Owner access", async () => {
	jest.mocked(getSbStommeOwnerProjects).mockResolvedValue(null);
	await expect(SbStommeOwnerPage()).rejects.toThrow("not found");
	expect(loadDashboardAccount).toHaveBeenCalledWith("owner-user");
	expect(getSbStommeOwnerProjects).toHaveBeenCalledWith(
		"owner-user",
		"owner-org",
	);
	expect(notFound).toHaveBeenCalled();
});

it("opens each project's work entries and reports from its progress row", async () => {
	jest.mocked(getSbStommeOwnerProjects).mockResolvedValue([
		{
			id: "one",
			name: "Ražošanas ēka",
			latestEntryDate: "2026-12-15",
			entryCount: 12,
			approvedMinutes: 165,
			pendingCount: 3,
			plannedPositions: 8,
			finishedPositions: 2,
			startedPositions: 1,
		},
		{
			id: "two",
			name: "Noliktava",
			latestEntryDate: null,
			entryCount: 0,
			approvedMinutes: null,
			pendingCount: 0,
			plannedPositions: 0,
			finishedPositions: 0,
			startedPositions: 0,
		},
	]);

	render(await SbStommeOwnerPage());
	expect(screen.getByRole("heading", { name: "Kopsavilkums" })).toBeVisible();
	const projects = within(
		screen.getByRole("list", { name: "SB Stomme projekti" }),
	);
	expect(projects.getByText("2 no 8 pabeigtas")).toBeInTheDocument();
	expect(projects.getByText("Nav plānoto Forma 2 apjomu")).toBeInTheDocument();
	expect(projects.getByText("2 h 45 min")).toBeInTheDocument();
	expect(
		projects.getByRole("link", { name: /Paveiktie darbi.*Ražošanas ēka/ }),
	).toHaveAttribute("href", "/dashboard/sites/one/siteDiary");
	expect(
		projects.getByRole("link", { name: /Atskaites.*Noliktava/ }),
	).toHaveAttribute("href", "/dashboard/sites/two/analytics");
});
