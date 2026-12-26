import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import fixture from "./fixture.json";
import { OfferConversation } from "./OfferConversation";
import { SalesArchive } from "./SalesArchive";
import * as archive from "./sales-archive";

afterEach(() => {
	localStorage.clear();
	jest.restoreAllMocks();
});

test("offer history keeps team names, replies and text when reopening sales", () => {
	const view = render(<OfferConversation />);
	const input = screen.getByLabelText("Jauns komentārs");
	fireEvent.change(input, { target: { value: "Kas pārbaudīs apjomus?" } });
	fireEvent.click(screen.getByText("Pievienot komentāru"));
	const row = screen.getByText("Kas pārbaudīs apjomus?").closest("li");
	if (!row) throw Error("Comment missing");
	fireEvent.click(within(row).getByText("Atbildēt"));
	fireEvent.change(screen.getByRole("combobox", { name: /Autors/ }), {
		target: { value: fixture.workers[1].id },
	});
	fireEvent.change(input, { target: { value: "Pārbaudīšu rīt." } });
	fireEvent.click(screen.getByText("Pievienot atbildi"));
	view.unmount();
	render(<OfferConversation />);
	const reply = screen.getByText("Pārbaudīšu rīt.").closest("li");
	expect(reply).toHaveTextContent(fixture.workers[1].name);
	expect(reply).toHaveTextContent(fixture.workers[0].name);
	expect(reply).toHaveTextContent("Kas pārbaudīs apjomus?");
});
test("email attachments also appear under documents and can be removed with their message", async () => {
	let list: archive.SalesItem[] = [];
	jest.spyOn(archive, "salesArchive").mockImplementation(async (change) => {
		if (change && "add" in change) list = [...list, ...change.add];
		if (change && "remove" in change)
			list = list.filter((entry) => entry.id !== change.remove);
		return list;
	});
	render(<SalesArchive active />);
	fireEvent.click(screen.getByText("Pievienot e-pastu"));
	const modal = within(screen.getByRole("dialog"));
	for (const [field, value] of [
		["Temats", "Darbu apjomi"],
		["No", "Laura"],
		["Kam", "Jānis"],
		["E-pasta saturs", "Pielikumā ir apjomu tabula."],
	]) {
		fireEvent.change(modal.getByLabelText(field), { target: { value } });
	}
	fireEvent.change(modal.getByLabelText("Pielikumi"), {
		target: { files: [new File(["test"], "Apjomi.xlsx")] },
	});
	fireEvent.click(modal.getByText("Saglabāt e-pastu"));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	fireEvent.click(screen.getByText("Darbu apjomi"));
	expect(screen.getByText("Pielikumā ir apjomu tabula.")).toBeVisible();
	fireEvent.click(screen.getByText("Dokumenti (3)"));
	expect(screen.getByText("Apjomi.xlsx")).toBeVisible();
	expect(screen.getAllByRole("link")).toHaveLength(2);
	fireEvent.change(screen.getByLabelText("Cenu pieprasījuma dokumenti"), {
		target: { files: [new File(["plan"], "plan.pdf")] },
	});
	await screen.findByText("Dokumenti (4)");
	fireEvent.click(screen.getByText("E-pasti (3)"));
	fireEvent.click(screen.getByLabelText("Dzēst · Darbu apjomi"));
	fireEvent.click(screen.getByText("Dzēst"));
	await screen.findByText("E-pasti (2)");
	expect(screen.getByText("Dokumenti (3)")).toBeVisible();
});
