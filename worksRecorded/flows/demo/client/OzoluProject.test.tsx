import {
	fireEvent,
	render,
	renderHook,
	screen,
	waitFor,
} from "@testing-library/react";
import { documentLibrary } from "./contract-files";
import fixture from "./fixture.json";
import { currentView, useRouter } from "./navigation";
import { OzoluContracts } from "./OzoluContracts";
import { OzoluEstimate } from "./OzoluEstimate";
import { offerGroups, proposal, total } from "./offer";

jest.mock("./contract-files", () => ({ documentLibrary: jest.fn() }));

test("the offer includes the original budget work once and links to the existing budget and new contracts routes", () => {
	const items = fixture.snapshot.forma2.data.clientCosts.positions.filter(
		(p) => p.kind === "work",
	);
	expect(offerGroups.flatMap((g) => g.items)).toHaveLength(items.length);
	expect(total).toBe(
		items.reduce((sum, p) => sum + Math.round(p.plannedTotalCost * 100), 0),
	);
	render(<OzoluEstimate />);
	fireEvent.click(screen.getByText("Atvērt budžetu"));
	expect(currentView()).toBe("forma2");
	fireEvent.click(screen.getByText("Dokumenti"));
	expect(currentView()).toBe("contracts");
});

test("the sales contact is editable locally without changing the original proposal", () => {
	const { unmount } = render(<OzoluEstimate />);
	fireEvent.click(screen.getByText("Labot"));
	fireEvent.change(screen.getByLabelText("Kontaktpersona"), {
		target: { value: "Aija Liepa" },
	});
	fireEvent.click(screen.getByText("Saglabāt"));
	unmount();
	render(<OzoluEstimate />);
	expect(screen.getByText("Aija Liepa")).toBeTruthy();
	expect(proposal.contact).not.toBe("Aija Liepa");
	localStorage.clear();
});

test("the folder loads on opening, accepts uploads, filters by name and confirms removal", async () => {
	const file = new File(["data"], "Pielikums.docx");
	const storage = jest.mocked(documentLibrary);
	storage
		.mockResolvedValueOnce([])
		.mockResolvedValueOnce([
			{ id: "1", name: file.name, date: Date.now(), blob: file },
		])
		.mockResolvedValueOnce([]);
	const { rerender } = render(<OzoluContracts active={false} />);
	expect(storage).not.toHaveBeenCalled();
	rerender(<OzoluContracts active />);
	await screen.findByText("Mape ir tukša.");
	fireEvent.change(screen.getByLabelText("Izvēlēties dokumentus"), {
		target: { files: [file] },
	});
	await screen.findByText(file.name);
	expect(storage).toHaveBeenLastCalledWith({ add: [file] });
	fireEvent.change(screen.getByRole("searchbox"), { target: { value: "act" } });
	expect(screen.queryByText(file.name)).toBeNull();
	fireEvent.change(screen.getByRole("searchbox"), {
		target: { value: "PIELIKUMS" },
	});
	fireEvent.click(screen.getByLabelText("Dzēst Pielikums.docx"));
	expect(storage).toHaveBeenCalledTimes(2);
	fireEvent.click(screen.getByRole("button", { name: "Dzēst" }));
	expect(storage).toHaveBeenLastCalledWith({ remove: "1" });
	await waitFor(() => expect(screen.queryByText(file.name)).toBeNull());
});

test("existing and new project links still point to the matching Ozolu sections", () => {
	const router = renderHook(useRouter).result.current;
	for (const [path, view] of [
		["analytics", "forma2"],
		["izpildshemas", "visual"],
		["estimate", "estimate"],
		["contracts", "contracts"],
	]) {
		router.push(`/dashboard/sites/example/${path}?tab=1`);
		expect(currentView()).toBe(view);
	}
	router.push("/demo#estimate");
	expect(currentView()).toBe("estimate");
});

test("warehouse, old accounting bookmarks, and project drawings open distinct sections", () => {
	for (const [hash, view] of [
		["warehouse?tab=expenses&entry=one", "accounting"],
		["warehouse?tab=materials", "warehouse"],
		["warehouse", "warehouse"],
		["project", "project"],
		["diary?tab=acts", "diary"],
	]) {
		window.history.replaceState(null, "", `/demo#${hash}`);
		expect(currentView()).toBe(view);
	}
});
