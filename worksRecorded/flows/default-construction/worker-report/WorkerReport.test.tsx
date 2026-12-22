import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import type { ReportClient } from "./report-client";
import { makeDrawing, reportFile } from "./report-image";
import { WorkerReport } from "./WorkerReport";

jest.mock("./report-image", () => ({
	...jest.requireActual("./report-image"),
	makeDrawing: jest.fn(),
	reportFile: jest.fn(),
}));
const drawing = new File(["image"], "report.jpg", { type: "image/jpeg" });
const floor = {
	key: "second",
	label: "2. stāvs",
	width: 720,
	height: 720,
	scale: 100,
	levels: [],
};
const data = {
	workers: ["Anna Testa", "Otra Persona"],
	projects: [
		{ id: "a", name: "Šmerļa iela 3", hasPlans: true },
		{ id: "b", name: "Ķemeru iela", hasPlans: true },
		{ id: "c", name: "Bez plāna", hasPlans: false },
	],
	initialSite: "a",
	until: Date.now() + 864000,
};
const load = jest.fn().mockResolvedValue(new Blob(["overview"]));
const plans = jest
	.fn()
	.mockResolvedValue([
		floor,
		{ ...floor, key: "third", label: "3. stāvs" },
		{ ...floor, key: "roof", label: "Jumts", reason: "Jāprecizē mērogs" },
	]);
const client = {
	scope: "test:",
	assets: () => ({ levels: [], load }),
	plans,
} as unknown as ReportClient;
const share = jest.fn();
const setup = () =>
	render(
		<WorkerReport
			data={data}
			client={client}
			error=""
			ready
			retry={jest.fn()}
		/>,
	);
beforeEach(() => {
	localStorage.clear();
	jest.clearAllMocks();
	jest.mocked(makeDrawing).mockResolvedValue(document.createElement("canvas"));
	jest.mocked(reportFile).mockResolvedValue(drawing);
	Object.assign(window, { PointerEvent: MouseEvent });
	Object.assign(URL, {
		createObjectURL: jest.fn(() => "blob:test"),
		revokeObjectURL: jest.fn(),
	});
	Object.assign(navigator, { canShare: () => true, share });
	Object.assign(HTMLDialogElement.prototype, {
		showModal(this: HTMLDialogElement) {
			this.setAttribute("open", "");
		},
		close(this: HTMLDialogElement) {
			this.removeAttribute("open");
		},
	});
});
const click = (name: RegExp | string) =>
	fireEvent.click(screen.getByRole("button", { name }));
const change = (label: string, value: string) =>
	fireEvent.change(screen.getByLabelText(label), { target: { value } });
async function openZoneEditor() {
	const view = setup();
	await screen.findByText("2. stāvs");
	click(/Darbinieks/);
	click("Anna Testa");
	change("Plāns", "second");
	change("Darba veids", "Estrich");
	await waitFor(() =>
		expect(screen.getByRole("button", { name: "Iezīmēt zonu" })).toBeEnabled(),
	);
	click("Iezīmēt zonu");
	const canvas = screen.getByRole("application");
	canvas.setPointerCapture = jest.fn();
	canvas.getBoundingClientRect = () =>
		({ top: 0, left: 0, width: 360, height: 360 / 0.93 }) as DOMRect;
	const tap = (clientX: number, clientY: number) => {
		fireEvent.pointerDown(canvas, { clientX, clientY, button: 0 });
		fireEvent.pointerUp(canvas, { clientX, clientY, button: 0 });
	};
	return { view, canvas, tap };
}
async function prepare() {
	const { tap } = await openZoneEditor();
	tap(60, 70);
	tap(260, 70);
	tap(260, 280);
	click("Atsaukt");
	expect(
		screen.getByRole("button", { name: "Apstiprināt zonu" }),
	).toBeDisabled();
	tap(260, 280);
	click("Apstiprināt zonu");
	change("Biezums (mm)", "65");
	change("Cements (maisi)", "12");
	await screen.findByText("Apskatīt atskaiti");
}
it("keeps buildings and people searchable and defers every plan image until selection", async () => {
	const first = setup();
	expect(await screen.findByText(/Jumts/)).toBeDisabled();
	expect(load).not.toHaveBeenCalled();
	click(/Projekts/);
	expect(screen.getByText("Nav plānu").closest("button")).toBeDisabled();
	change("Meklēt · Projekts", "kemeru");
	click("Ķemeru iela");
	await waitFor(() =>
		expect(plans).toHaveBeenLastCalledWith("b", expect.anything()),
	);
	click(/Darbinieks/);
	change("Meklēt · Darbinieks", "anna");
	expect(
		within(screen.getByRole("dialog")).queryByText("Otra Persona"),
	).toBeNull();
	click("Anna Testa");
	first.unmount();
	setup();
	await screen.findByText("2. stāvs");
	expect(
		screen.getByRole("button", { name: /Projekts · Ķemeru/ }),
	).toBeEnabled();
	expect(
		screen.getByRole("button", { name: /Darbinieks · Anna/ }),
	).toBeEnabled();
	expect(load).not.toHaveBeenCalled();
});
it("prepares on-device, retains work after cancelling, and only shares the current file", async () => {
	await prepare();
	expect(load).toHaveBeenCalledTimes(1);
	expect(share).not.toHaveBeenCalled();
	share.mockRejectedValueOnce(new DOMException("cancel", "AbortError"));
	click("Kopīgot WhatsApp");
	expect(share).toHaveBeenCalledWith({
		files: [drawing],
		text: expect.stringMatching(
			/Anna Testa.*Šmerļa iela 3 · 2. stāvs.*Estrich · .* m².*65 mm.*Cements · 12 maisi/s,
		),
	});
	await waitFor(() =>
		expect(
			screen.getByRole("button", { name: "Kopīgot WhatsApp" }),
		).toBeEnabled(),
	);
	expect(screen.queryByText("Kopēt ziņu")).toBeNull();
	change("Darba veids", "ThermoWhite");
	expect(screen.getByLabelText("Līme (maisi)")).toHaveValue("");
	expect(
		screen.getByRole("button", { name: "Kopīgot WhatsApp" }),
	).toBeDisabled();
	change("Biezums (mm)", "44");
	change("Līme (maisi)", "7");
	await screen.findByText("Apskatīt atskaiti");
	Object.assign(navigator, { canShare: () => false });
	click("Kopīgot WhatsApp");
	expect(
		(screen.getByLabelText("Ziņa") as HTMLTextAreaElement).value,
	).toContain("Līme · 7 maisi");
	expect(screen.getByText("Lejupielādēt attēlu")).toHaveAttribute(
		"download",
		"report.jpg",
	);
	expect(share).toHaveBeenCalledTimes(1);
	change("Plāns", "third");
	await screen.findByText("Iezīmēt zonu");
	expect(screen.queryByText("Apskatīt atskaiti")).toBeNull();
	expect(screen.queryByText("Kopēt ziņu")).toBeNull();
});
it("offers the caption for copying before an image-only share", async () => {
	await prepare();
	Object.assign(navigator, { canShare: (payload: ShareData) => !payload.text });
	share.mockResolvedValue(undefined);
	click("Kopīgot WhatsApp");
	expect(share).not.toHaveBeenCalled();
	expect(screen.getByText("Kopēt ziņu")).toBeEnabled();
	click("Kopīgot attēlu");
	await waitFor(() => expect(share).toHaveBeenCalledWith({ files: [drawing] }));
});
it("labels XPS bags in the caption without redrawing the shared image", async () => {
	await prepare();
	const initialCalls = jest.mocked(reportFile).mock.calls.length;
	change("Darba veids", "XPS");
	expect(screen.getByLabelText("Materiāls (maisi)")).toHaveValue("");
	change("Biezums (mm)", "25");
	change("Materiāls (maisi)", "33");
	fireEvent.click(screen.getByText("Apskatīt atskaiti"));
	expect(screen.getByText(/Materiāls · 33 maisi/)).toBeVisible();
	expect(reportFile).toHaveBeenCalledTimes(initialCalls);
	share.mockResolvedValue(undefined);
	click("Kopīgot WhatsApp");
	await waitFor(() =>
		expect(share).toHaveBeenCalledWith({
			files: [drawing],
			text: expect.stringMatching(
				/XPS · .* m².*Biezums 25 mm.*Materiāls · 33 maisi/s,
			),
		}),
	);
});
it("updates the required indicators, validation and share button when work changes", async () => {
	await prepare();
	const button = () => screen.getByRole("button", { name: "Kopīgot WhatsApp" });
	expect(screen.getByLabelText("Cements (maisi)")).toBeRequired();
	change("Darba veids", "ThermoWhite");
	expect(screen.getByLabelText("Līme (maisi)")).toBeRequired();
	expect(button()).toBeDisabled();
	change("Darba veids", "XPS");
	expect(screen.getByLabelText("Biezums (mm)")).toBeRequired();
	const bags = screen.getByLabelText("Materiāls (maisi)");
	expect(bags).toBeRequired();
	change("Biezums (mm)", "25");
	fireEvent.blur(bags);
	expect(bags).toHaveAccessibleDescription("Aizpildiet šo lauku.");
	expect(button()).toBeDisabled();
	change("Materiāls (maisi)", "0");
	expect(bags).toHaveAccessibleDescription("Ievadiet skaitli virs 0.");
	expect(button()).toBeDisabled();
	change("Materiāls (maisi)", "33");
	expect(bags).toBeValid();
	expect(button()).toBeEnabled();
	change("Biezums (mm)", "");
	expect(button()).toBeDisabled();
	expect(screen.queryByText("Apskatīt atskaiti")).toBeNull();
	change("Darba veids", "Smilts");
	expect(screen.getByLabelText("Biezums (mm)")).toBeRequired();
	expect(screen.getByLabelText("Materiāls (maisi)")).not.toBeRequired();
	expect(button()).toBeDisabled();
	change("Biezums (mm)", "20");
	expect(button()).toBeEnabled();
	for (const work of ["Plēve / hidroizolācija", "PEPI Trafo"]) {
		change("Darba veids", work);
		expect(screen.getByLabelText("Biezums (mm)")).not.toBeRequired();
		expect(screen.getByLabelText("Materiāls (maisi)")).not.toBeRequired();
		expect(button()).toBeEnabled();
	}
	expect(share).not.toHaveBeenCalled();
});
it("blocks sharing Papilddarbi until the visible description is filled and includes it only for that work", async () => {
	await prepare();
	const button = () => screen.getByRole("button", { name: "Kopīgot WhatsApp" });
	change("Darba veids", "Papilddarbi");
	const description = screen.getByLabelText("Darba apraksts");
	expect(description).toBeVisible();
	expect(description).toBeRequired();
	expect(screen.getByLabelText("Biezums (mm)")).not.toBeRequired();
	expect(screen.getByLabelText("Materiāls (maisi)")).not.toBeRequired();
	expect(button()).toBeDisabled();
	change("Darba apraksts", "   ");
	fireEvent.blur(description);
	expect(description).toHaveAccessibleDescription("Aprakstiet paveikto darbu.");
	expect(button()).toBeDisabled();
	change("Darba apraksts", "Aizpildītas plaisas");
	expect(button()).toBeEnabled();
	change("Darba apraksts", "");
	expect(button()).toBeDisabled();
	change("Darba apraksts", "Salaboti pakāpieni");
	share.mockResolvedValue(undefined);
	click("Kopīgot WhatsApp");
	await waitFor(() => expect(button()).toBeEnabled());
	expect(share).toHaveBeenCalledWith({
		files: [drawing],
		text: expect.stringMatching(
			/Papilddarbi · .* m².*Darba apraksts · Salaboti pakāpieni/s,
		),
	});
	change("Darba veids", "PEPI Trafo");
	expect(screen.queryByLabelText("Darba apraksts")).toBeNull();
	click("Kopīgot WhatsApp");
	await waitFor(() => expect(button()).toBeEnabled());
	expect(share).toHaveBeenLastCalledWith({
		files: [drawing],
		text: expect.not.stringContaining("Salaboti pakāpieni"),
	});
});

describe("mobile zone editor scroll lock", () => {
	const touchPoints = Object.getOwnPropertyDescriptor(
		navigator,
		"maxTouchPoints",
	);
	const { top, left } = document.body.style;
	beforeEach(() => {
		Object.defineProperty(navigator, "maxTouchPoints", {
			configurable: true,
			value: 5,
		});
		jest.replaceProperty(window, "scrollX", 8);
		jest.replaceProperty(window, "scrollY", 360);
		jest.spyOn(window, "scrollTo").mockImplementation(() => {});
		document.body.style.top = "4px";
		document.body.style.left = "3px";
	});
	afterEach(() => {
		jest.restoreAllMocks();
		if (touchPoints)
			Object.defineProperty(navigator, "maxTouchPoints", touchPoints);
		else Reflect.deleteProperty(navigator, "maxTouchPoints");
		document.body.style.top = top;
		document.body.style.left = left;
	});
	const touchMove = (target: Element) =>
		fireEvent.touchMove(target, { bubbles: true, cancelable: true });
	it.each(["confirm", "cancel", "escape", "unmount"])(
		"restores both scroll axes and releases the lock on %s",
		async (exit) => {
			const { view, canvas, tap } = await openZoneEditor();
			const dialog = screen.getByRole("dialog");
			expect(document.documentElement).toHaveClass("wr-zone-open");
			expect(document.body.style.top).toBe("-360px");
			expect(document.body.style.left).toBe("-8px");
			expect(touchMove(canvas)).toBe(false);
			expect(touchMove(dialog)).toBe(false);
			expect(touchMove(screen.getByRole("button", { name: "Atcelt" }))).toBe(
				false,
			);
			if (exit === "confirm") {
				tap(60, 70);
				tap(260, 70);
				tap(260, 280);
				click("Apstiprināt zonu");
				await screen.findByText("Labot zonu");
			} else if (exit === "cancel") click("Atcelt");
			else if (exit === "escape")
				fireEvent(dialog, new Event("cancel", { cancelable: true }));
			else view.unmount();
			expect(document.documentElement).not.toHaveClass("wr-zone-open");
			expect(document.body.style.top).toBe("4px");
			expect(document.body.style.left).toBe("3px");
			expect(window.scrollTo).toHaveBeenLastCalledWith({
				left: 8,
				top: 360,
				behavior: "instant",
			});
			expect(touchMove(dialog)).toBe(true);
			expect(touchMove(document.body)).toBe(true);
		},
	);
	it("keeps corner dragging, pinch zoom and plan panning while the page is locked", async () => {
		const { canvas, tap } = await openZoneEditor();
		const plan = within(canvas).getByRole("img");
		const point = (
			type: string,
			pointerId: number,
			clientX: number,
			clientY: number,
		) =>
			fireEvent(
				canvas,
				Object.assign(
					new MouseEvent(type, { bubbles: true, clientX, clientY, button: 0 }),
					{ pointerId, pointerType: "touch" },
				),
			);
		tap(60, 70);
		tap(260, 70);
		tap(260, 280);
		const polygon = () => plan.querySelector("polygon")?.getAttribute("points");
		const before = polygon();
		expect(before).toBeTruthy();
		point("pointerdown", 1, 60, 70);
		point("pointermove", 1, 88, 102);
		point("pointerup", 1, 88, 102);
		expect(polygon()).not.toBe(before);
		click("Atsaukt");
		expect(polygon()).toBe(before);
		const initial = plan.getAttribute("viewBox");
		point("pointerdown", 1, 120, 190);
		point("pointerdown", 2, 220, 190);
		point("pointermove", 2, 310, 190);
		point("pointerup", 2, 310, 190);
		point("pointerup", 1, 120, 190);
		const zoomed = plan.getAttribute("viewBox");
		expect(zoomed).not.toBe(initial);
		point("pointerdown", 3, 180, 185);
		point("pointermove", 3, 220, 205);
		point("pointerup", 3, 220, 205);
		expect(plan.getAttribute("viewBox")).not.toBe(zoomed);
		expect(polygon()).toBe(before);
		expect(window.scrollTo).not.toHaveBeenCalled();
		click("Atcelt");
		click(/Projekts/);
		expect(touchMove(screen.getByRole("dialog"))).toBe(true);
		expect(document.documentElement).not.toHaveClass("wr-zone-open");
	});
});
it("leaves non-touch editor scrolling behavior unchanged", async () => {
	const { canvas } = await openZoneEditor();
	expect(document.documentElement).not.toHaveClass("wr-zone-open");
	expect(fireEvent.touchMove(canvas, { cancelable: true })).toBe(true);
	click("Atcelt");
});
