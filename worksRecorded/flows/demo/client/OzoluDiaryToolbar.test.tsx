import { fireEvent, render, screen, within } from "@testing-library/react";
import { BookOpen, ClipboardList } from "lucide-react";
import type { DiaryToolbarProps } from "@/components/sitediary/DiaryToolbarProps";
import { ozoluDiaryLayout } from "./OzoluDiaryToolbar";
import { OzoluLayout } from "./OzoluLayout";

const { Toolbar, DayActions } = ozoluDiaryLayout;

function props(): DiaryToolbarProps {
	return {
		title: "BIS žurnāls",
		view: "list",
		onViewChange: jest.fn(),
		search: { inputRef: null, value: "", onChange: jest.fn() },
		filters: {
			open: false,
			toggle: jest.fn(),
			clear: jest.fn(),
			from: null,
			to: null,
			work: "__ALL__",
			location: "__ALL__",
			removeFrom: jest.fn(),
			removeTo: jest.fn(),
			removeWork: jest.fn(),
			removeLocation: jest.fn(),
			setBis: jest.fn(),
		},
		register: <button type="button">WhatsApp</button>,
		exports: <button type="button">Excel</button>,
		tools: <button type="button">Plāns</button>,
		refresh: <button type="button">Atjaunot ierakstus</button>,
	};
}

it("keeps journal actions mounted and separates them from day actions", () => {
	render(
		<>
			<Toolbar {...props()} />
			<DayActions label="Dienas darbības">
				<button type="button">PDF atskaite</button>
			</DayActions>
		</>,
	);
	const trigger = screen.getByRole("button", { name: "Darbības" });
	const excel = screen.getByText("Excel");
	expect(excel).not.toBeVisible();
	expect(screen.getByText("WhatsApp")).toBeVisible();
	fireEvent.click(trigger);
	expect(excel).toBeVisible();
	expect(screen.getByText("PDF atskaite")).not.toBeVisible();
	fireEvent.keyDown(document, { key: "Escape" });
	expect(trigger).toHaveFocus();
	expect(screen.getByText("Excel")).toBe(excel);
	expect(excel).not.toBeVisible();
	fireEvent.click(screen.getByRole("button", { name: "Dienas darbības" }));
	expect(screen.getByText("PDF atskaite")).toBeVisible();
	fireEvent.pointerDown(document.body);
	expect(screen.getByText("PDF atskaite")).not.toBeVisible();
});

it("preserves search and individual active filters while the panel is closed", () => {
	const p = props();
	p.filters.work = "Apdare";
	p.filters.bis = { bisStatus: "draft", review: "unassigned" };
	const { rerender } = render(<Toolbar {...p} />);
	fireEvent.change(screen.getByRole("searchbox"), {
		target: { value: "apmetums" },
	});
	expect(p.search.onChange).toHaveBeenCalled();
	fireEvent.click(screen.getByRole("button", { name: /Filtri/ }));
	expect(p.filters.toggle).toHaveBeenCalled();
	fireEvent.click(screen.getByText("Apdare"));
	expect(p.filters.removeWork).toHaveBeenCalled();
	fireEvent.click(screen.getByText("Bez rīcības"));
	expect(p.filters.setBis).toHaveBeenCalledWith({
		bisStatus: "draft",
		review: undefined,
	});
	fireEvent.click(screen.getByText("Notīrīt filtrus"));
	expect(p.filters.clear).toHaveBeenCalled();
	fireEvent.change(screen.getByLabelText("Žurnāla skats"), {
		target: { value: "gallery" },
	});
	expect(p.onViewChange).toHaveBeenCalledWith("gallery");
	rerender(<Toolbar {...p} view="gallery" />);
	expect(screen.queryByRole("searchbox")).toBeNull();
	expect(screen.queryByText("Apdare")).toBeNull();
	expect(screen.getByText("WhatsApp")).toBeVisible();
});

it("keeps the journal mounted when the sidebar collapses and navigates from the mobile drawer", () => {
	window.history.replaceState(null, "", "/demo#bis");
	render(
		<OzoluLayout
			title="Ozolu"
			tabs={[
				{ view: "bis", label: "BIS žurnāls", Icon: BookOpen },
				{ view: "diary", label: "Būvdarbu žurnāls", Icon: ClipboardList },
			]}
		>
			<input aria-label="Ieraksts" />
		</OzoluLayout>,
	);
	const input = screen.getByLabelText("Ieraksts");
	fireEvent.click(screen.getByLabelText("Sakļaut izvēlni"));
	expect(screen.getByLabelText("Ieraksts")).toBe(input);
	expect(screen.getByRole("link", { name: "BIS žurnāls" })).toHaveAttribute(
		"aria-current",
		"page",
	);
	fireEvent.click(screen.getByLabelText("Atvērt projekta izvēlni"));
	fireEvent.click(
		within(screen.getByRole("dialog")).getByRole("link", {
			name: "Būvdarbu žurnāls",
		}),
	);
	expect(window.location.hash).toBe("#diary");
	expect(screen.queryByRole("dialog")).toBeNull();
	expect(
		screen.getByRole("link", { name: "Būvdarbu žurnāls" }),
	).toHaveAttribute("aria-current", "page");
});
