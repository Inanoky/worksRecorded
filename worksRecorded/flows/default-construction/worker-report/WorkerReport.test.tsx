import { fireEvent, render, screen, within } from "@testing-library/react";
import type { Pilot } from "./report";
import { WorkerReport } from "./WorkerReport";

const floor = {
	label: "2. stāvs",
	width: 720,
	height: 720,
	scale: 100,
	image: "data:image/png;base64,QQ==",
};
const task = {
	floor: 0,
	type: "Estrich" as const,
	work: "Sausā betona grīda",
	quantity: 320,
	start: "2026-01-21",
	finish: "2026-01-22",
	polygons: [
		[
			{ x: 0, y: 0 },
			{ x: 1, y: 0 },
			{ x: 0, y: 1 },
		],
	],
};
const data: Pilot = {
	site: "Projekts",
	floors: [floor, { ...floor, label: "3. stāvs", scale: 50 }],
	tasks: [
		task,
		{ ...task, work: "ThermoWhite", type: "ThermoWhite", floor: 1 },
	],
	worker: "Testa darbinieks",
};

beforeEach(() => {
	Object.defineProperty(window, "PointerEvent", {
		configurable: true,
		value: MouseEvent,
	});
});
function setup() {
	const result = render(<WorkerReport data={data} />);
	const drawing = screen.getByRole("application");
	drawing.setPointerCapture = jest.fn();
	drawing.getBoundingClientRect = () =>
		({ top: 0, left: 0, width: 360, height: 360 / 0.93 }) as DOMRect;
	const tap = (clientX: number, clientY: number) => {
		const drawing = screen.getByRole("application");
		drawing.setPointerCapture = jest.fn();
		drawing.getBoundingClientRect = () =>
			({ top: 0, left: 0, width: 360, height: 360 / 0.93 }) as DOMRect;
		fireEvent.pointerDown(drawing, { clientX, clientY });
		fireEvent.pointerUp(drawing, { clientX, clientY });
	};
	return {
		...result,
		drawing,
		tap,
		preview: within(screen.getByLabelText("WhatsApp priekšskatījums")),
	};
}
it("renders only the test group and updates the report when a task corner moves", () => {
	const { drawing, preview } = setup();
	expect(preview.getByText("Limeni API test")).toBeInTheDocument();
	expect(preview.getByText("Estrich · 322,58 m²")).toBeInTheDocument();
	fireEvent.pointerDown(drawing, { clientX: 0, clientY: 14 });
	fireEvent.pointerMove(drawing, { clientX: 100, clientY: 100 });
	fireEvent.pointerUp(drawing, { clientX: 100, clientY: 100 });
	expect(preview.queryByText("Estrich · 322,58 m²")).toBeNull();
	fireEvent.click(screen.getByText("Atsaukt"));
	expect(preview.getByText("Estrich · 322,58 m²")).toBeInTheDocument();
	expect(task.polygons[0][0]).toEqual({ x: 0, y: 0 });
});
it("switches to floor mode, draws with taps, changes the scale on a new floor, and clears stale work", () => {
	const { tap, preview } = setup();
	fireEvent.click(screen.getByText("Pēc stāva"));
	expect(screen.getByText("Saglabāt testa atskaiti")).toBeDisabled();
	fireEvent.change(screen.getByLabelText("Stāvs"), { target: { value: "1" } });
	fireEvent.change(screen.getByLabelText("Biezums"), {
		target: { value: "70" },
	});
	fireEvent.change(screen.getByLabelText("Cements"), {
		target: { value: "9" },
	});
	tap(90, 104);
	tap(270, 104);
	tap(90, 284);
	expect(preview.getByText("Estrich · 20,16 m²")).toBeInTheDocument();
	expect(preview.getByText("Cements · 9 maisi")).toBeInTheDocument();
	fireEvent.click(screen.getByText("Skatīt ziņu"));
	expect(screen.getByRole("main")).toHaveAttribute("data-step", "review");
	fireEvent.change(screen.getByLabelText("Stāvs"), { target: { value: "0" } });
	expect(screen.getByText("Saglabāt testa atskaiti")).toBeDisabled();
	expect(preview.queryByText("Cements · 9 maisi")).toBeNull();
});
it("supports partial completion, restoring the task, and changing the worker's task", () => {
	const { tap, preview } = setup();
	fireEvent.click(screen.getByText("Iezīmēt daļu"));
	tap(40, 70);
	tap(150, 70);
	tap(40, 180);
	expect(preview.getByText("Estrich · 30,12 m²")).toBeInTheDocument();
	fireEvent.click(screen.getByRole("button", { name: "Visa zona" }));
	expect(preview.getByText("Estrich · 322,58 m²")).toBeInTheDocument();
	fireEvent.change(screen.getByLabelText("Uzdevums"), {
		target: { value: "1" },
	});
	expect(screen.getByLabelText("Līme")).toHaveValue("");
	expect(preview.queryByText("Estrich · 322,58 m²")).toBeNull();
});

it("requires manual live quantities and a verified WhatsApp connection before sending", async () => {
	const send = jest.fn().mockResolvedValue(undefined);
	const delivery = {
		send,
		refresh: jest.fn(),
		ready: false,
		problem: "Nav savienots",
	};
	const { rerender } = render(<WorkerReport data={data} delivery={delivery} />);
	expect(screen.getByLabelText("Biezums")).toHaveValue("");
	fireEvent.change(screen.getByLabelText("Biezums"), {
		target: { value: "62" },
	});
	fireEvent.change(screen.getByLabelText("Cements"), {
		target: { value: "12" },
	});
	expect(screen.getByText("Nosūtīt uz Limeni API test")).toBeDisabled();
	rerender(
		<WorkerReport
			data={data}
			delivery={{ ...delivery, ready: true, problem: "" }}
		/>,
	);
	fireEvent.click(screen.getByText("Nosūtīt uz Limeni API test"));
	expect(await screen.findByText("Pieņemts nosūtīšanai")).toBeDisabled();
	expect(send).toHaveBeenCalledTimes(1);
	expect(send).toHaveBeenCalledWith(
		expect.objectContaining({
			task: 0,
			points: null,
			floor: 0,
			type: "Estrich",
		}),
		[],
	);
});
