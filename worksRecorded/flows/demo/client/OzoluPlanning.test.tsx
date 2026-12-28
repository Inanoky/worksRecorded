import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { day, iso, schedule, type Task, tasksOf } from "./schedule";

jest.mock("@/flows/default-construction/visual/VisualView", () => () => null);
jest.mock("@/flows/default-construction/visual/visual-client-cache", () => ({
	invalidateVisualPlanningClientCache: jest.fn(),
}));

function sample(id: string): Task {
	return {
		id,
		version: 1,
		location: "1. stāvs",
		work: id,
		startDate: "2026-11-02",
		endDate: "2026-11-03",
		archivedAt: null,
	};
}

test("multi-step dependencies keep durations and reject cycles and stale edits atomically", () => {
	const a = sample("a"),
		b = sample("b"),
		c = sample("c");
	const tasks = [c, a, b];
	const links = { b: ["a"], c: ["a", "b"] };
	schedule(tasks, links, { ...a, endDate: "2026-11-05" });
	expect([b.startDate, b.endDate, c.startDate, c.endDate]).toEqual([
		"2026-11-06",
		"2026-11-07",
		"2026-11-08",
		"2026-11-09",
	]);
	const previous = JSON.stringify([tasks, links]);
	expect(() => schedule(tasks, links, { ...a, predecessors: ["c"] })).toThrow(
		"ciklu",
	);
	expect(() => schedule(tasks, links, { ...a, version: 1 })).toThrow(
		"mainījies",
	);
	expect(() => schedule(tasks, links, { ...a, endDate: "2026-10-31" })).toThrow(
		"datumus",
	);
	expect(JSON.stringify([tasks, links])).toBe(previous);
	schedule(tasks, links, { ...b, predecessors: [], startDate: "2026-11-01" });
	expect(b.startDate).toBe("2026-11-01");
	expect(links.b).toEqual([]);
});

test("drag a drawing task, extend its end, link the next task and restore the link", async () => {
	const previous = globalThis.structuredClone;
	const pointer = window.PointerEvent;
	const observer = window.ResizeObserver;
	window.ResizeObserver = jest.fn(() => ({
		observe: jest.fn(),
		unobserve: jest.fn(),
		disconnect: jest.fn(),
	}));
	globalThis.structuredClone = (value) => JSON.parse(JSON.stringify(value));
	Object.defineProperty(window, "PointerEvent", {
		configurable: true,
		value: MouseEvent,
	});
	try {
		const store = await import("./store");
		const { OzoluPlanning } = await import("./OzoluPlanning");
		const { invalidateVisualPlanningClientCache } = await import(
			"@/flows/default-construction/visual/visual-client-cache"
		);
		function Chart() {
			const data = useSyncExternalStore(store.subscribe, store.getData);
			return <OzoluPlanning data={data} active />;
		}
		window.history.replaceState(null, "", "/demo#visual?tab=gantt");
		render(<Chart />);
		expect(screen.getByLabelText("Grafika mērogs")).toBeVisible();
		fireEvent.click(screen.getByText("Rasējumi"));
		expect(screen.queryByLabelText("Grafika mērogs")).toBeNull();
		fireEvent.click(screen.getByText("Ganta diagramma"));
		const tasks = () => tasksOf(store.getData());
		act(() => {
			store.saveLocal((draft) => {
				const later = tasksOf(draft).at(-1);
				if (later) later.endDate = "2026-12-31";
			});
		});
		const [first, second] = tasks();
		expect(screen.getByTitle("2026-12-30")).toBeInTheDocument();
		expect(screen.getByTitle("2026-12-31")).toBeInTheDocument();
		expect(screen.getAllByLabelText(/^Pārvietot · /)).toHaveLength(
			tasks().length,
		);
		const bar = screen.getAllByLabelText(/^Pārvietot · /)[0];
		bar.setPointerCapture = jest.fn();
		const scale = screen.getByLabelText("Grafika mērogs");
		expect(scale).toHaveValue("1");
		const width = () =>
			Number.parseFloat(bar.parentElement?.style.width ?? "0");
		const initialWidth = width();
		fireEvent.click(screen.getByLabelText("Pietuvināt grafiku"));
		expect(width()).toBeGreaterThan(initialWidth);
		fireEvent.click(screen.getByLabelText("Attālināt grafiku"));
		expect(width()).toBe(initialWidth);
		fireEvent.change(scale, { target: { value: "7" } });
		expect(width()).toBeLessThan(initialWidth);
		fireEvent.change(scale, { target: { value: "1" } });
		expect(width()).toBe(initialWidth);
		expect(tasks()[0].startDate).toBe(first.startDate);
		fireEvent.pointerDown(bar, { button: 0, clientX: 5 });
		fireEvent.pointerMove(bar, { clientX: 37 });
		fireEvent.pointerUp(bar, { clientX: 37 });
		expect(tasks()[0].startDate).toBe(iso(day(first.startDate) + 1));
		fireEvent.keyDown(screen.getAllByLabelText(/^Mainīt beigas · /)[0], {
			key: "ArrowRight",
		});
		expect(tasks()[0].endDate).toBe(iso(day(first.endDate) + 2));
		fireEvent.keyDown(screen.getAllByLabelText(/^Pārvietot · /)[1], {
			key: "Enter",
		});
		const dialog = within(screen.getByRole("dialog"));
		fireEvent.click(dialog.getAllByRole("checkbox")[0]);
		fireEvent.click(dialog.getByText("Saglabāt"));
		expect(invalidateVisualPlanningClientCache).toHaveBeenCalledTimes(3);
		expect(day(tasks()[1].startDate)).toBeGreaterThan(day(tasks()[0].endDate));
		const persisted = JSON.parse(
			localStorage.getItem("worksrecorded:ozolu:client:v4") ?? "{}",
		);
		expect(persisted.planLinks[second.id]).toEqual([first.id]);
		expect(tasksOf(persisted)[1].startDate).toBe(tasks()[1].startDate);
		const { invokeLocalAction } = await import("./actions");
		await act(async () => {
			await invokeLocalAction("", "archiveVisualPlanningItem", [
				{ id: first.id },
			]);
		});
		expect(tasks().some((t) => t.id === first.id)).toBe(false);
		fireEvent.keyDown(screen.getAllByLabelText(/^Pārvietot · /)[0], {
			key: "Enter",
		});
		fireEvent.click(within(screen.getByRole("dialog")).getByText("Saglabāt"));
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(store.getData().planLinks?.[second.id]).toEqual([]);
	} finally {
		window.history.replaceState(null, "", "/demo");
		globalThis.structuredClone = previous;
		window.ResizeObserver = observer;
		Object.defineProperty(window, "PointerEvent", {
			configurable: true,
			value: pointer,
		});
		localStorage.clear();
	}
});
