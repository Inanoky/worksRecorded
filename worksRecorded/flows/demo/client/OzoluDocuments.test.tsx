import { fireEvent, render, screen, within } from "@testing-library/react";
import { ContractPanel } from "./ContractPanel";
import { DriveFolder, folderLink } from "./DriveFolder";
import { OzoluWarranty } from "./OzoluWarranty";

afterEach(() => localStorage.clear());
function fill(name: string, value: string) {
	fireEvent.change(screen.getByLabelText(name), { target: { value } });
}

test("a shared folder link survives a reload, rejects alternate hosts, and can be unlinked", () => {
	const valid =
		"https://drive.google.com/drive/u/1/folders/AB_12-c?usp=sharing&resourcekey=abc";
	expect(
		folderLink("https://drive.google.com.evil.example/drive/folders/foo"),
	).toBe("");
	expect(folderLink("https://drive.google.com/file/d/123/view")).toBe("");
	const { unmount } = render(<DriveFolder />);
	fireEvent.click(screen.getByLabelText("Pievienot Google Drive mapi"));
	fill("Mapes saite", valid);
	fireEvent.click(screen.getByText("Saglabāt"));
	unmount();
	render(<DriveFolder />);
	expect(screen.getByRole("link", { name: /Google Drive/ })).toHaveAttribute(
		"href",
		valid,
	);
	fireEvent.click(screen.getByLabelText("Mainīt Google Drive mapi"));
	fireEvent.click(screen.getByText("Noņemt saiti"));
	expect(screen.queryByRole("link")).toBeNull();
});
test("the side panel previews previous text and routes the signed attachment to the selected revision", async () => {
	const change = jest.fn().mockResolvedValue(true);
	const asset = (value: string) => ({
		name: "Līgums.txt",
		blob: new Blob([value]),
		date: Date.now(),
	});
	render(
		<ContractPanel
			doc={{ id: "doc", ...asset("second"), history: [asset("original")] }}
			busy={false}
			error=""
			onChange={change}
			onClose={jest.fn()}
		/>,
	);
	await screen.findByText("second");
	fill("Versiju vēsture", "1");
	await screen.findByText("original");
	fireEvent.click(screen.getByText("Parakstīt"));
	expect(
		screen.getByRole("link", { name: /Atvērt eParakstu/ }),
	).toHaveAttribute("href", "https://risinam.eparaksts.lv/");
	const signed = new File(["returned"], "Līgums.edoc");
	fireEvent.change(screen.getByLabelText(/Pievienot parakstīto failu/), {
		target: { files: [signed] },
	});
	expect(change).toHaveBeenCalledWith({ id: "doc", version: 1, signed });
	await screen.findByText("Parakstīt");
});
test("warranty tickets persist, filter by status and record completed repairs", () => {
	const { unmount } = render(<OzoluWarranty active />);
	fireEvent.click(screen.getByText("Jauns pieteikums"));
	fill("Defekts", "Loga blīvējums");
	fill("Vieta", "1. stāvs");
	fill("Atbildīgais", "Anna");
	fill("Termiņš", "2036-01-10");
	fireEvent.click(screen.getByText("Saglabāt"));
	fireEvent.click(screen.getByText("Loga blīvējums"));
	fireEvent.change(
		within(screen.getByRole("dialog")).getByLabelText("Statuss"),
		{ target: { value: "resolved" } },
	);
	fill("Piezīmes un paveiktais", "Nomainīta blīve");
	fireEvent.click(screen.getByText("Saglabāt"));
	unmount();
	render(<OzoluWarranty active />);
	fill("Filtrēt pēc statusa", "open");
	expect(screen.queryByText("Loga blīvējums")).toBeNull();
	fill("Filtrēt pēc statusa", "resolved");
	fireEvent.click(screen.getByText("Loga blīvējums"));
	expect(screen.getByLabelText("Piezīmes un paveiktais")).toHaveValue(
		"Nomainīta blīve",
	);
});

test("SharePoint accepts only secure tenant links, stored independently from Drive", () => {
	const drive = "https://drive.google.com/drive/folders/AB_12-c";
	const link = "https://ozolu.sharepoint.com/:f:/s/Buvnieciba/Eh123?e=abc";
	expect(
		folderLink(
			"https://ozolu.sharepoint.com/sites/Ozolu/Shared%20Documents/Forms/AllItems.aspx?id=abc",
			"sharepoint",
		),
	).toBeTruthy();
	for (const invalid of [
		drive,
		"http://ozolu.sharepoint.com/sites/ABC",
		"https://ozolu.sharepoint.com.evil.example/sites/ABC",
		"https://user@ozolu.sharepoint.com/sites/ABC",
		"https://ozolu.sharepoint.com/:w:/s/ABC",
	]) {
		expect(folderLink(invalid, "sharepoint")).toBe("");
	}
	const folders = (
		<>
			<DriveFolder />
			<DriveFolder provider="sharepoint" />
		</>
	);
	const first = render(folders);
	for (const [name, value] of [
		["Google Drive", drive],
		["SharePoint", link],
	]) {
		fireEvent.click(screen.getByLabelText(`Pievienot ${name} mapi`));
		fill("Mapes saite", value);
		fireEvent.click(screen.getByText("Saglabāt"));
	}
	first.unmount();
	render(folders);
	expect(screen.getByRole("link", { name: /SharePoint/ })).toHaveAttribute(
		"href",
		link,
	);
	fireEvent.click(screen.getByLabelText("Mainīt SharePoint mapi"));
	fireEvent.click(screen.getByText("Noņemt saiti"));
	expect(screen.queryByRole("link", { name: /SharePoint/ })).toBeNull();
	expect(screen.getByRole("link", { name: /Google Drive/ })).toHaveAttribute(
		"href",
		drive,
	);
});

test("pre-handover snags have independent numbers and stay separate from claims", () => {
	render(<OzoluWarranty active />);
	fireEvent.click(screen.getByText("Defektu saraksts"));
	fireEvent.click(screen.getByText("Jauns defekts"));
	fill("Defekts", "Noregulēt durvis");
	fill("Vieta", "104");
	fill("Atbildīgais", "Anna");
	fill("Termiņš", "2036-11-30");
	fireEvent.click(screen.getByText("Saglabāt"));
	expect(screen.getByText("D-003")).toBeVisible();
	fireEvent.click(screen.getByText("Pieteikumi"));
	expect(screen.queryByText("Noregulēt durvis")).toBeNull();
	fireEvent.click(screen.getByText("Defektu saraksts"));
	expect(screen.getByText("Noregulēt durvis")).toBeVisible();
});
test("the payout schedule accepts comma decimals, records payment dates and can reopen payments", () => {
	render(<OzoluWarranty active />);
	fireEvent.click(screen.getByText("Ieturējumu izmaksa"));
	const open = () =>
		fireEvent.click(screen.getByLabelText("Labot Pēc darbu nodošanas"));
	open();
	fill("Summa, EUR", "100,123");
	fireEvent.click(screen.getByText("Saglabāt"));
	expect(screen.getByRole("alert")).toBeVisible();
	fill("Summa, EUR", "100,23");
	fill("Izmaksas datums", "2026-01-05");
	fireEvent.click(screen.getByText("Saglabāt"));
	fireEvent.click(screen.getByText("Pieteikumi"));
	fireEvent.click(screen.getByText("Ieturējumu izmaksa"));
	expect(screen.getByText("05.01.2026.")).toBeVisible();
	expect(screen.getAllByText(/100,23/)).toHaveLength(2);
	open();
	fill("Izmaksas datums", "");
	fireEvent.click(screen.getByText("Saglabāt"));
	expect(screen.queryByText("05.01.2026.")).toBeNull();
});
