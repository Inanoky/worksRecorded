import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { getNavLinks } from "@/components/dashboard/NavLinks";
import { createWorkspaceStore } from "@/components/projects/workspace-store";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { LIMENI_ORGANIZATION_ID } from "../lib/diary-photos";
import {
	changeFor,
	collisions,
	type GanttData,
	type GanttTask,
	periods,
	reschedule,
	visibleSites,
} from "../planner/master";
import { MasterGantt } from "./MasterGantt";

function make(id: string, siteId: string, start: string): GanttTask {
	return {
		id,
		siteId,
		version: 1,
		drawingId: "pdf",
		startDate: start,
		endDate: start,
		quantity: 52.4,
		unit: "m2",
		work: id,
		category: id,
		location: "5. stāvs",
		archivedAt: null,
		crew: "Komanda A",
		resourceId: "team",
		contact: null,
		predecessors: [],
		progress: {
			status: "scheduled",
			dataIncomplete: false,
			progressPercent: 0,
			actualIds: [],
			actualQuantity: 0,
			variance: null,
		},
	};
}
const a = make("XPS", "a", "2026-12-27");
const b = { ...make("Estrich", "a", "2026-12-29"), predecessors: [a.id] };
const c = make("Smilts", "b", "2026-12-27");
const d = make("Plēve", "c", "2026-11-10");
d.progress = {
	...d.progress,
	status: "completed",
	completedOn: "2026-11-10",
	progressPercent: 100,
};
const data: GanttData = {
	today: "2026-12-26",
	tasks: [a, b, c, d],
	sites: [
		{ id: "a", name: "Šmerļa" },
		{ id: "b", name: "Raudas" },
		{ id: "c", name: "Pabeigts" },
		{ id: "z", name: "Tukšs" },
	],
};
const move = changeFor(data.tasks, "a", {
	...a,
	startDate: "2026-12-29",
	endDate: "2026-12-30",
});

test("Grafiks appears only for Limeni construction and is registered as a retained root", () => {
	const nav = (org: string, flow: Parameters<typeof getNavLinks>[1]) =>
		getNavLinks("lv", { organizationId: org, ...flow }).find(
			(n) => n.name === "Grafiks",
		);
	const flow = { flowModuleKey: FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION };
	expect(nav(LIMENI_ORGANIZATION_ID, flow)?.href).toBe("/dashboard/grafiks");
	expect(
		nav(LIMENI_ORGANIZATION_ID, { flowModuleKey: FLOW_MODULE_KEYS.FIMA }),
	).toBeUndefined();
	expect(nav("other", flow)).toBeUndefined();
	const store = createWorkspaceStore("user", LIMENI_ORGANIZATION_ID);
	store.registerRoot("/dashboard/grafiks", "grafiks");
	expect(store.getRoots()[0].preload).toBe(true);
});

test("old completed and empty sites are optional, only simultaneous assignments in different projects conflict", () => {
	expect(visibleSites(data, false, [], []).map((s) => s.id)).toEqual([
		"a",
		"b",
	]);
	expect(visibleSites(data, true, [], [])).toHaveLength(4);
	expect(visibleSites(data, false, ["z"], [])).toHaveLength(3);
	expect(visibleSites(data, false, [], ["c"])).toEqual([data.sites[2]]);
	expect([...collisions(data.tasks).keys()].sort()).toEqual(
		[a.id, c.id].sort(),
	);
	expect(collisions([a, { ...c, resourceId: null }]).size).toBe(0);
	expect(periods([a, b])).toHaveLength(2);
	expect(periods([a, c])).toHaveLength(1);
});

test("edits move dependent tasks only, prevent cross-project links, conflicts, cycles and locked tasks", () => {
	const result = reschedule(data, move);
	expect(result.tasks[1].startDate).toBe("2026-12-31");
	expect(result.tasks[2]).toBe(c);
	expect(b.startDate).toBe("2026-12-29");
	expect(() => reschedule(result, move)).toThrow("mainījies");
	expect(() =>
		reschedule(data, { ...move, edit: { ...move.edit, predecessors: [b.id] } }),
	).toThrow("ciklu");
	expect(() =>
		reschedule(data, { ...move, edit: { ...move.edit, predecessors: [c.id] } }),
	).toThrow("nav atrasts");
	expect(() =>
		reschedule({ ...data, tasks: [a, { ...b, progress: d.progress }] }, move),
	).toThrow("Pabeigta");
	expect(() =>
		reschedule(
			{ ...data, tasks: [a, { ...b, work: a.work, predecessors: [] }] },
			move,
		),
	).toThrow("jau ieplānots");
});

beforeEach(() => {
	window.ResizeObserver = jest
		.fn()
		.mockImplementation(() => ({ observe: jest.fn(), disconnect: jest.fn() }));
	HTMLDialogElement.prototype.showModal = function () {
		this.open = true;
	};
	HTMLDialogElement.prototype.close = function () {
		this.open = false;
	};
	window.PointerEvent = MouseEvent as typeof PointerEvent;
});
test("expand options, search by unaccented project, change view, manually complete and open exact drawing", () => {
	const save = jest.fn();
	render(
		<MasterGantt
			active
			data={data}
			scope="test"
			onSave={save}
			onRefresh={() => {}}
		/>,
	);
	expect(screen.queryByTitle("Tukšs")).toBeNull();
	fireEvent.click(screen.getByText("Rādīt visus projektus (4)"));
	expect(screen.getByTitle("Tukšs")).toBeInTheDocument();
	fireEvent.click(screen.getByText("Projekti"));
	fireEvent.change(screen.getByLabelText("Projekti"), {
		target: { value: "smerla" },
	});
	fireEvent.click(screen.getByRole("checkbox", { name: "Šmerļa" }));
	expect(screen.queryByTitle("Tukšs")).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "Pabeigt · XPS" }));
	expect(save).toHaveBeenLastCalledWith(
		expect.objectContaining({ percent: 100, date: data.today, planId: a.id }),
	);
	fireEvent.click(screen.getByText("Pēc brigādēm"));
	expect(screen.getByTitle("Komanda A")).toBeInTheDocument();
	fireEvent.click(screen.getByText("Pēc projektiem"));
	const bar = screen.getByLabelText("Pārvietot · XPS · 5. stāvs");
	fireEvent.keyDown(bar, { key: "Enter" });
	const modal = within(screen.getByRole("dialog"));
	expect(modal.getByText("Atvērt rasējumu")).toHaveAttribute(
		"href",
		"/dashboard/sites/a/izpildshemas#drawing=pdf&plan=XPS",
	);
	fireEvent.change(modal.getByLabelText("Beigas"), {
		target: { value: "2026-12-30" },
	});
	fireEvent.click(modal.getByText("Saglabāt"));
	expect(save).toHaveBeenLastCalledWith(
		expect.objectContaining({
			edit: expect.objectContaining({ endDate: "2026-12-30" }),
		}),
	);
});
test("dragging uses calendar days, edge keyboard changes resize, and zoom does not edit tasks", () => {
	const save = jest.fn();
	render(
		<MasterGantt
			active
			data={data}
			scope="test"
			onSave={save}
			onRefresh={() => {}}
		/>,
	);
	const scale = screen.getByLabelText("Grafika mērogs");
	expect(scale).toHaveValue("1");
	const barWidth = () =>
		screen.getByLabelText("Pārvietot · XPS · 5. stāvs").parentElement?.style
			.width;
	expect(barWidth()).toBe("30px");
	fireEvent.click(screen.getByLabelText("Pietuvināt grafiku"));
	expect(barWidth()).toBe("42px");
	fireEvent.click(screen.getByLabelText("Attālināt grafiku"));
	fireEvent.change(scale, { target: { value: "7" } });
	expect(barWidth()).toBe("14px");
	fireEvent.change(scale, { target: { value: "30" } });
	expect(screen.getByTitle("2026-12-01")).toBeInTheDocument();
	fireEvent.change(scale, { target: { value: "1" } });
	expect(save).not.toHaveBeenCalled();
	const bar = screen.getByLabelText("Pārvietot · XPS · 5. stāvs");
	bar.setPointerCapture = jest.fn();
	fireEvent.pointerDown(bar, { button: 0, clientX: 12 });
	fireEvent.pointerMove(bar, { clientX: 50 });
	fireEvent.pointerUp(bar, { clientX: 50 });
	expect(save.mock.calls[0][0].edit).toMatchObject({
		startDate: "2026-12-28",
		endDate: "2026-12-28",
	});
	fireEvent.keyDown(screen.getByLabelText("Mainīt sākumu · XPS · 5. stāvs"), {
		key: "ArrowLeft",
	});
	expect(save.mock.calls[1][0].edit).toMatchObject({
		startDate: "2026-12-26",
		endDate: "2026-12-27",
	});
});

test("the chart card keeps the filters usable even when no tasks match", () => {
	render(
		<MasterGantt
			active
			data={data}
			scope="filter-card"
			onSave={jest.fn()}
			onRefresh={jest.fn()}
		/>,
	);
	const card = screen.getByRole("region", { name: "Darbu grafiks · 3" });
	const chart = within(card);
	expect(chart.getByLabelText("Grafika mērogs")).toBeVisible();
	for (const name of ["Projekti", "Darbi", "Brigāde / persona", "Statuss"]) {
		expect(chart.getByText(name)).toBeVisible();
	}
	expect(screen.queryByText(/Velciet joslu/)).toBeNull();
	fireEvent.click(chart.getByText("Darbi"));
	fireEvent.click(chart.getByRole("checkbox", { name: "Plēve" }));
	expect(chart.getByText(/Atlasē nav uzdevumu/)).toBeVisible();
	expect(chart.queryByRole("slider")).toBeNull();
	fireEvent.click(
		chart.getByText("Gatavs", { selector: "details[open] button" }),
	);
	fireEvent.click(
		chart.getByText("Notīrīt", { selector: ".gg-filters > button" }),
	);
	expect(chart.getByText("Darbu grafiks · 3")).toBeVisible();
	expect(chart.getByRole("slider")).toBeInTheDocument();
});

test("the timeline scrollbar follows panning, dates, scale and viewport width without changing tasks", () => {
	let resize = () => {};
	window.ResizeObserver = jest
		.fn()
		.mockImplementation((callback: () => void) => {
			resize = callback;
			return { observe: jest.fn(), disconnect: jest.fn() };
		});
	const save = jest.fn();
	render(
		<MasterGantt
			active
			data={data}
			scope="scroll"
			onSave={save}
			onRefresh={jest.fn()}
		/>,
	);
	const bar = screen.getByRole<HTMLInputElement>("slider", {
		name: "Ritināt grafiku horizontāli",
	});
	const viewport = document.getElementById(
		bar.getAttribute("aria-controls") ?? "",
	);
	if (!viewport?.firstElementChild?.firstElementChild)
		throw new Error("Timeline not mounted");
	let width = 448;
	Object.defineProperty(viewport, "clientWidth", { get: () => width });
	Object.defineProperty(
		viewport.firstElementChild.firstElementChild,
		"offsetWidth",
		{ value: 288 },
	);
	act(() => resize());
	expect(bar).toBeEnabled();
	expect(bar.max).toBe("192");
	expect(bar.valueAsNumber).toBe(viewport.scrollLeft);
	fireEvent.change(bar, { target: { value: "96" } });
	expect(viewport.scrollLeft).toBe(96);
	expect(bar).toHaveAttribute("aria-valuetext", "27.12. – 31.12.");
	fireEvent.keyDown(bar, { key: "ArrowRight" });
	expect(viewport.scrollLeft).toBe(128);
	viewport.scrollLeft = 32;
	fireEvent.scroll(viewport);
	expect(bar.valueAsNumber).toBe(32);
	fireEvent.click(screen.getByRole("button", { name: "Uz priekšu" }));
	expect(bar.valueAsNumber).toBe(144);
	fireEvent.click(screen.getByRole("button", { name: "Šodien" }));
	expect(bar.valueAsNumber).toBe(0);
	fireEvent.click(screen.getByLabelText("Pietuvināt grafiku"));
	expect(bar.max).toBe("324");
	expect(bar.valueAsNumber).toBe(viewport.scrollLeft);
	width = 1058;
	act(() => resize());
	expect(bar).toBeDisabled();
	expect(save).not.toHaveBeenCalled();
});

test("section headings keep their totals and the chart preserves dependency links across collapses", () => {
	const save = jest.fn();
	const { container } = render(
		<MasterGantt
			active
			data={data}
			scope="groups"
			onSave={save}
			onRefresh={() => {}}
		/>,
	);
	expect(screen.getByText("Darbu grafiks · 3")).toBeVisible();
	expect(screen.getByText("Saites")).toBeVisible();
	expect(container.querySelectorAll("path[marker-end]")).toHaveLength(1);
	fireEvent.click(screen.getByTitle("Šmerļa"));
	expect(screen.queryByLabelText("Pārvietot · XPS · 5. stāvs")).toBeNull();
	expect(container.querySelectorAll("path[marker-end]")).toHaveLength(0);
	expect(screen.getByText("Darbu grafiks · 3")).toBeVisible();
	fireEvent.click(screen.getByText("Izvērst visus"));
	expect(container.querySelectorAll("path[marker-end]")).toHaveLength(1);
	fireEvent.click(screen.getByText("Rādīt visus projektus (4)"));
	expect(screen.getByText("Plēve", { selector: "span.block" })).toBeVisible();
	expect(screen.queryByLabelText("Pārvietot · Plēve · 5. stāvs")).toBeNull();
	expect(screen.queryByLabelText("Pabeigt · Plēve")).toBeNull();
	expect(save).not.toHaveBeenCalled();
});
