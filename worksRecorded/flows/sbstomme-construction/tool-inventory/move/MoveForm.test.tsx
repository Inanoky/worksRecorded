import { fireEvent, render, screen, within } from "@testing-library/react";
import { toolBulkEditSchema } from "../model";
import { MoveForm } from "./MoveForm";
import { MoveConflict, scanPhoto, submitMove } from "./move-client";
import {
	destinations,
	type MoveInventory,
	type MoveTool,
	matches,
	moveRequest,
	resolveScans,
	toolSearchText,
} from "./move-model";

jest.mock("./move-client", () => ({
	...jest.requireActual("./move-client"),
	scanPhoto: jest.fn(),
	submitMove: jest.fn(),
}));

const site = { id: "p1", name: "Rīga" };
const tool: MoveTool = {
	id: "4c33454f-9289-45cc-b559-0c8675b1d5e0",
	revision: 3,
	name: "Līmeņrādis",
	manufacturer: "Bosch",
	model: "GLL 3-80",
	serialNumber: "007-6",
	photoUpdatedAt: null,
	locationKind: "unknown",
	locationSiteId: null,
	locationName: null,
};
const second: MoveTool = {
	...tool,
	id: "6cf25bea-e32f-41c6-ae60-c7430f47300e",
	name: "Perforators",
	manufacturer: "Hilti",
	model: "TE 60",
	serialNumber: "10024",
	locationKind: "warehouse",
	photoUpdatedAt: "2026-12-01",
};
const inventory: MoveInventory = {
	site,
	projects: [site],
	tools: [tool, second],
};
const click = (name: string | RegExp) =>
	fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
	jest.clearAllMocks();
	HTMLDialogElement.prototype.showModal = function () {
		this.setAttribute("open", "");
	};
	HTMLDialogElement.prototype.close = function () {
		this.removeAttribute("open");
	};
});

it("searches unlocated tools, combines selections and skips tools already at the destination", async () => {
	jest.mocked(submitMove).mockResolvedValueOnce(1);
	render(<MoveForm inventory={inventory} />);
	expect(screen.getByRole("button", { name: "Pārvietot" })).toBeDisabled();
	expect(
		screen.queryByRole("link", { name: "Atpakaļ uz WhatsApp" }),
	).toBeNull();
	click("Meklēt instrumentu");
	const dialog = within(screen.getByRole("dialog"));
	const search = dialog.getByRole("searchbox");
	fireEvent.change(search, { target: { value: "limenradis 0076" } });
	expect(dialog.queryByText("Perforators")).toBeNull();
	fireEvent.click(dialog.getByText("Līmeņrādis"));
	fireEvent.change(search, { target: { value: "TE60" } });
	fireEvent.click(dialog.getByText("Perforators"));
	click("Gatavs (2)");
	expect(submitMove).not.toHaveBeenCalled();
	click("Izvēlēties vietu");
	expect(screen.getByRole("button", { name: "Remonts" })).toBeEnabled();
	fireEvent.change(screen.getByRole("searchbox"), {
		target: { value: "nolikt" },
	});
	click("Noliktava");
	expect(screen.getByText("Jau galamērķī")).toBeInTheDocument();
	click("Pārvietot (1)");
	const payload = moveRequest(inventory.tools, destinations([site])[1]);
	expect(toolBulkEditSchema.safeParse(payload).success).toBe(true);
	expect(payload.tools).toEqual([{ id: tool.id, revision: 3 }]);
	expect(submitMove).toHaveBeenCalledWith(
		"/api/sites/p1/sbstomme/tools",
		payload,
	);
	expect(await screen.findByText("Pārvietošana pabeigta")).toBeInTheDocument();
	expect(screen.getByRole("button", { name: "Pārvietot vēl" })).toBeEnabled();
	expect(
		screen.getByRole("link", { name: "Atpakaļ uz WhatsApp" }),
	).toHaveAttribute("href", "https://wa.me/37127445304");
});

it("reads labels before choosing a destination and preserves selections on conflict", async () => {
	jest
		.mocked(scanPhoto)
		.mockResolvedValueOnce(["007-6", "007-6", "10024"])
		.mockResolvedValueOnce(["10024"]);
	jest
		.mocked(submitMove)
		.mockRejectedValueOnce(new MoveConflict("Dati mainīti"));
	render(<MoveForm inventory={inventory} />);
	const file = new File(["test"], "sample.jpg", { type: "image/jpeg" });
	fireEvent.change(screen.getByLabelText("Instrumentu foto"), {
		target: { files: [file, file] },
	});
	expect(
		await screen.findByText("Instruments jau atlasīts."),
	).toBeInTheDocument();
	expect(scanPhoto).toHaveBeenCalledTimes(2);
	expect(screen.getByRole("button", { name: "Pārvietot (2)" })).toBeDisabled();
	click(/Noņemt Perforators/);
	click("Izvēlēties vietu");
	click("Rīga");
	click("Pārvietot (1)");
	expect(await screen.findByRole("alert")).toHaveTextContent("Dati mainīti");
	expect(screen.getByText("Līmeņrādis")).toBeInTheDocument();
	expect(
		screen.getByRole("button", { name: "Atjaunot sarakstu" }),
	).toBeEnabled();
	expect(submitMove).toHaveBeenCalledTimes(1);
});

it("never guesses duplicate or partial serial numbers and searches past 200 rows", () => {
	const tools = [...inventory.tools, { ...tool, id: "duplicate" }];
	expect(resolveScans(["007-6", "007", "10 024"], tools)).toEqual({
		matched: [second.id],
		unresolved: ["007-6", "007"],
	});
	const large = Array.from({ length: 400 }, (_, i) => ({
		...tool,
		serialNumber: `SB-${i}`,
	}));
	expect(large.filter((t) => matches("sb399", toolSearchText(t, [])))).toEqual([
		large[399],
	]);
});
