import { fireEvent, render, screen, within } from "@testing-library/react";
import { DEMO_SITE_ID } from "../constants";
import { initialApprovals } from "./approvals";
import fixture from "./fixture.json";
import { OzoluEstimate } from "./OzoluEstimate";
import { OzoluGallery } from "./OzoluGallery";
import { completedValue, OzoluOverview } from "./OzoluOverview";
import { OzoluTeam } from "./OzoluTeam";
import { money, proposal, total } from "./offer";
import { assignManager, removeMember, saveSales, warrantyEnd } from "./project";
import { tasksOf } from "./schedule";

const data = { ...fixture, approvals: initialApprovals() };
afterEach(() => localStorage.clear());
function fill(label: string, value: string) {
	fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

test("the overview previews scheduled work, expands to every active task and opens the full Gantt", () => {
	const { rerender } = render(<OzoluOverview data={data} />);
	const preview = within(
		screen.getByRole("figure", { name: "Ganta diagramma" }),
	);
	const tasks = tasksOf(data);
	expect(preview.getAllByRole("listitem")).toHaveLength(5);
	fireEvent.click(preview.getByRole("button", { name: /Rādīt visus darbus/ }));
	expect(preview.getAllByRole("listitem")).toHaveLength(tasks.length);
	expect(preview.queryByLabelText(/^Pārvietot/)).toBeNull();
	const project = {
		...data,
		snapshot: {
			...data.snapshot,
			drawings: [
				{
					planning: {
						plans: [
							{ ...tasks[0], startDate: "2026-12-30", endDate: "2026-12-31" },
							{ ...tasks[1], archivedAt: "2026-12-29" },
						],
					},
				},
			],
		},
	};
	rerender(<OzoluOverview data={project} />);
	expect(preview.getAllByRole("listitem")).toHaveLength(1);
	expect(preview.getByText("30.12.2026. – 31.12.2026.")).toBeInTheDocument();
	expect(preview.getByText("30.12")).toBeVisible();
	expect(preview.getByText("31.12")).toBeVisible();
	fireEvent.click(screen.getByRole("button", { name: "Plānošana" }));
	expect(window.location.hash).toBe("#visual?tab=gantt");
	window.history.replaceState(null, "", "/demo");
});

test("the project manager can be selected only after review and is shared by sales, team and overview", () => {
	const team = render(<OzoluTeam active />);
	fireEvent.click(screen.getByText("Pievienot dalībnieku"));
	const dialog = within(screen.getByRole("dialog"));
	fireEvent.change(dialog.getByRole("combobox", { name: /Dalībnieks/ }), {
		target: { value: "ozolu-supervisor" },
	});
	fireEvent.change(dialog.getByRole("combobox", { name: /Loma projektā/ }), {
		target: { value: "Būvuzraugs" },
	});
	fill("E-pasts", "andris@example.com");
	fireEvent.click(dialog.getByText("Pievienot"));
	expect(screen.getByText("Andris Eglītis")).toBeInTheDocument();
	expect(screen.getAllByText(/Būvuzraugs/).length).toBeGreaterThan(0);
	team.unmount();
	const sales = render(<OzoluEstimate />);
	fireEvent.click(screen.getByText("Iesniegt"));
	const form = within(screen.getByRole("dialog"));
	const select = form.getByLabelText("Projekta vadītājs");
	expect(select).toBeDisabled();
	const checks = form.getAllByRole("checkbox");
	expect(checks).toHaveLength(5);
	for (const box of checks.slice(0, -1)) fireEvent.click(box);
	expect(select).toBeDisabled();
	fireEvent.click(checks[4]);
	expect(select).toBeEnabled();
	expect(form.getByText("Piešķirt vadītāju")).toBeDisabled();
	fireEvent.change(select, { target: { value: "ozolu-supervisor" } });
	fireEvent.click(form.getByText("Piešķirt vadītāju"));
	expect(screen.getByText("Andris Eglītis", { selector: "p" })).toBeVisible();
	sales.unmount();
	const overview = render(<OzoluOverview data={data} />);
	expect(screen.getByText(proposal.phone)).toHaveAttribute(
		"href",
		"tel:+37120000026",
	);
	expect(screen.getByText("Andris Eglītis")).toBeVisible();
	expect(screen.getByText("andris@example.com")).toHaveAttribute(
		"href",
		"mailto:andris@example.com",
	);
	overview.unmount();
	render(<OzoluTeam active />);
	expect(screen.getByLabelText("Noņemt · Andris Eglītis")).toBeDisabled();
	expect(() => removeMember("ozolu-supervisor")).toThrow("Vispirms");
});

test("sales edits carry over from legacy storage and amendments require renewed review", () => {
	const key = `worksrecorded:${DEMO_SITE_ID}:sales:v1`;
	localStorage.setItem(key, JSON.stringify({ contact: "Aija Liepa" }));
	const reviewed = { ...proposal, contact: "Aija Liepa" };
	const id = fixture.workers[0].id;
	expect(() => assignManager(id, [true], reviewed)).toThrow("sarakstu");
	assignManager(id, [true, true, true, true, true], reviewed);
	const page = render(
		<>
			<OzoluEstimate />
			<OzoluOverview data={data} />
		</>,
	);
	expect(screen.getAllByText("Aija Liepa")).toHaveLength(2);
	fireEvent.click(screen.getByText("Labot"));
	expect(screen.getByText("Mainīt vadītāju")).toBeDisabled();
	fill("Kontaktpersona", "Līga Teste");
	fill("Tālrunis", "+371 20 000 002");
	fill("Apmaksas nosacījumi", "Apmaksa 7 dienās");
	fill("Garantija (mēneši)", "36");
	fireEvent.click(screen.getByText("Saglabāt"));
	expect(screen.getByText("Iesniegt atkārtoti")).toBeVisible();
	expect(screen.getAllByText("Līga Teste")).toHaveLength(2);
	expect(screen.getByRole("link", { name: "+371 20 000 002" })).toHaveAttribute(
		"href",
		"tel:+37120000002",
	);
	expect(screen.getAllByText("Apmaksa 7 dienās")).toHaveLength(2);
	expect(screen.getByText(/36 mēn. garantija līdz 30.11.2029/)).toBeVisible();
	page.unmount();
	expect(() =>
		assignManager(id, [true, true, true, true, true], reviewed),
	).toThrow("mainījušies");
	expect(() => saveSales({ ...proposal, deadline: "2026-10-10" })).toThrow(
		"termiņus",
	);
	expect(
		warrantyEnd({ ...proposal, deadline: "2028-02-29", warrantyMonths: "12" }),
	).toBe("2029-02-28");
});

test("overview values work at contract rates with a per-line cap and separates customer receipts", () => {
	const work = {
		kind: "work",
		actualQuantity: 4,
		plannedQuantity: 10,
		plannedTotalCost: 200,
	} as const;
	expect(
		completedValue([
			work,
			{ ...work, actualQuantity: 16 },
			{ ...work, actualQuantity: null },
			{ ...work, kind: "material" },
		]),
	).toBe(28000);
	render(<OzoluOverview data={data} />);
	const text = document.body.textContent?.replace(/\s/g, "");
	for (const sum of [total, 951133, 810000, 588000, 222000, 141133]) {
		expect(text).toContain(money(sum).replace(/\s/g, ""));
	}
	expect(screen.getByText("Līguma izpilde · 43%")).toBeVisible();
});
test("gallery shows all photos, filters across the entire diary and navigates the selected set", () => {
	render(<OzoluGallery data={data} active />);
	expect(screen.getAllByRole("img")).toHaveLength(fixture.photos.length);
	const date = fixture.photos[0].Date.slice(0, 10);
	fill("Fotoattēla datums", date);
	const set = fixture.photos.filter((p) => p.Date.startsWith(date));
	expect(screen.getAllByRole("img")).toHaveLength(set.length);
	fireEvent.click(screen.getAllByRole("img")[0]);
	const viewer = within(screen.getByRole("dialog"));
	const url = viewer.getByRole("img").getAttribute("src");
	fireEvent.click(viewer.getByLabelText("Nākamais fotoattēls"));
	expect(viewer.getByRole("img").getAttribute("src")).not.toBe(url);
	fireEvent.keyDown(screen.getByRole("dialog"), { key: "ArrowLeft" });
	expect(viewer.getByRole("link")).toHaveAttribute("href", url);
	fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
	fill("Atrašanās vieta", set[0].Location);
	expect(screen.getAllByRole("img")).toHaveLength(
		set.filter((p) => p.Location === set[0].Location).length,
	);
	fill("Meklēt fotoattēlus", "zzz-nothing");
	expect(screen.getByText("Fotoattēli nav atrasti.")).toBeVisible();
	fireEvent.click(screen.getByText("Notīrīt filtrus"));
	expect(screen.getAllByRole("img")).toHaveLength(fixture.photos.length);
});
