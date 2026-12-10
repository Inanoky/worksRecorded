import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { type ReactNode, useEffect } from "react";
import { type Action, toast } from "sonner";
import {
	addVisualSection,
	archiveVisualPlanningItem,
	getVisualPlanning,
	getVisualPlanProgress,
	restoreVisualPlanningItem,
	saveVisualDrawingScale,
	saveVisualPlanningItem,
	saveVisualPlanProgress,
} from "./actions";
import type { VisualDrawing } from "./model";
import { visualWorkGeometry } from "./planning-copy";
import { renderPlanningImages } from "./planning-image";
import type {
	VisualPlan,
	VisualPlanArea,
	VisualPlanInput,
} from "./planning-model";
import { LIMENI_TASK_REPORTING_NOTE } from "./planning-whatsapp";
import {
	readWasenderTaskReceipt,
	sendPlanningWhatsAppTask,
} from "./planning-whatsapp-send-client";
import { fetchSectionDrawing } from "./section-drawing-client";
import {
	cumulativeVisualPlanningPlans,
	VisualPlanningPanel,
	visualPlanningTimelineRange,
} from "./VisualPlanningPanel";
import { VisualPlanningWhatsApp } from "./VisualPlanningWhatsApp";
import { VisualClientCache } from "./visual-client-cache";
import { requestWasenderConnections } from "./wasender-connections-client";
import {
	readWhatsAppGroups,
	updateWhatsAppGroups,
} from "./whatsapp-groups-client";

jest.mock("./actions", () => ({
	addVisualSection: jest.fn(),
	getVisualPlanning: jest.fn(),
	getVisualPlanProgress: jest.fn(),
	saveVisualPlanProgress: jest.fn(),
	saveVisualPlanningItem: jest.fn(),
	archiveVisualPlanningItem: jest.fn(),
	restoreVisualPlanningItem: jest.fn(),
	saveVisualDrawingScale: jest.fn(),
}));
jest.mock("./planning-whatsapp-send-client", () => ({
	readWasenderTaskReceipt: jest.fn(),
	sendPlanningWhatsAppTask: jest.fn(),
}));
jest.mock("sonner", () => ({
	toast: {
		error: jest.fn(),
		info: jest.fn(),
		loading: jest.fn(),
		success: jest.fn(),
		warning: jest.fn(),
	},
}));
jest.mock("./whatsapp-groups-client", () => ({
	...jest.requireActual("./whatsapp-groups-client"),
	readWhatsAppGroups: jest.fn(),
	updateWhatsAppGroups: jest.fn(),
}));
jest.mock("./wasender-connections-client", () => ({
	...jest.requireActual("./wasender-connections-client"),
	requestWasenderConnections: jest.fn(),
}));
jest.mock("./VisualPdf", () => ({
	VisualPdf: ({
		marks,
		planning,
		controlsHost,
		onDocumentChange,
	}: {
		marks: unknown[];
		controlsHost?: HTMLElement | null;
		onDocumentChange?: (document: PDFDocumentProxy | null) => void;
		planning?: {
			planId: string | null;
			areas: VisualPlanArea[];
			backgroundAreas?: Array<
				VisualPlanArea & { planId: string; color?: string }
			>;
			areaRequest?: number;
			color?: string;
			onAreaChange?: (
				squareMetres: number | null,
				areas: VisualPlanArea[],
			) => void;
			onScaleChange?: (page: number, scale: number | null) => Promise<void>;
			onChange: (areas: VisualPlanArea[]) => void;
			onEditingChange?: (editing: boolean) => void;
			onSelectArea: (
				selection: { planId: string | null; areaId: string } | null,
			) => void;
		};
	}) => {
		useEffect(() => {
			onDocumentChange?.({} as PDFDocumentProxy);
			return () => onDocumentChange?.(null);
		}, [onDocumentChange]);
		return (
			<div data-testid="planning-pdf" data-controls-docked={!!controlsHost}>
				<span>Faktiskās zonas: {marks.length}</span>
				<span>Plāna zonas: {planning?.areas.length ?? 0}</span>
				<span>Fona plāni: {planning?.backgroundAreas?.length ?? 0}</span>
				<span>
					Fona krāsas:{" "}
					{planning?.backgroundAreas?.map((area) => area.color).join(",")}
				</span>
				<span>Plāna krāsa: {planning?.color ?? "nav"}</span>
				<span>Zonas pieprasījums: {planning?.areaRequest ?? 0}</span>
				<button
					type="button"
					disabled={!planning?.areas.length}
					onClick={() => {
						if (planning?.areas[0])
							planning.onSelectArea({
								planId: planning.planId,
								areaId: planning.areas[0].id,
							});
					}}
				>
					Izvēlēties plāna poligonu
				</button>
				<button
					type="button"
					onClick={() =>
						planning?.onChange([
							...planning.areas,
							{
								id: `area-${planning.areas.length + 1}`,
								page: 1,
								polygon: [
									{ x: 0.1, y: 0.1 },
									{ x: 0.4, y: 0.1 },
									{ x: 0.4, y: 0.4 },
								],
							},
						])
					}
				>
					Uzzīmēt testu zonu
				</button>
				<button type="button" onClick={() => planning?.onEditingChange?.(true)}>
					Sākt zonas rediģēšanu
				</button>
				<button
					type="button"
					onClick={() => planning?.onAreaChange?.(42.56, planning.areas)}
				>
					Laukuma priekšskatījums
				</button>
				<button
					type="button"
					onClick={() => void planning?.onScaleChange?.(1, 50)}
				>
					Mainīt mērogu
				</button>
				<button
					type="button"
					onClick={() => planning?.onEditingChange?.(false)}
				>
					Beigt zonas rediģēšanu
				</button>
				<button
					type="button"
					disabled={!planning?.backgroundAreas?.length}
					onClick={() => {
						const background = planning?.backgroundAreas?.[0];
						if (background)
							planning.onSelectArea({
								planId: background.planId,
								areaId: background.id,
							});
					}}
				>
					Izvēlēties fona zonu
				</button>
			</div>
		);
	},
}));
jest.mock("./planning-image", () => ({ renderPlanningImages: jest.fn() }));
jest.mock("./section-drawing-client", () => ({
	fetchSectionDrawing: jest.fn(),
}));
jest.mock("@/components/ui/select", () => ({
	Select: ({
		children,
		value,
		onValueChange,
		disabled,
	}: {
		children: ReactNode;
		value: string;
		onValueChange: (value: string) => void;
		disabled?: boolean;
	}) => (
		<select
			value={value}
			disabled={disabled}
			onChange={(event) => onValueChange(event.target.value)}
		>
			{children}
		</select>
	),
	SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
	SelectItem: ({ value, children }: { value: string; children: ReactNode }) => (
		<option value={value}>{children}</option>
	),
	SelectTrigger: () => null,
	SelectValue: () => null,
}));

const area: VisualPlanArea = {
	id: "area-1",
	page: 1,
	polygon: [
		{ x: 0.1, y: 0.1 },
		{ x: 0.4, y: 0.1 },
		{ x: 0.4, y: 0.4 },
	],
};
const plan: VisualPlan = {
	id: "11111111-1111-4111-8111-111111111111",
	version: 2,
	drawingId: "drawing",
	work: "Smilts",
	location: "1. stāvs",
	unit: "m2",
	quantity: 10,
	startDate: "2026-10-12",
	endDate: "2026-10-16",
	contactId: null,
	geometry: { version: 1, areas: [area] },
	geometryReviewRequired: false,
	archivedAt: null,
};
const indexedPlan = {
	...plan,
	whatsAppSends: [],
	progress: {
		actualIds: ["actual"],
		actualQuantity: 4,
		progressPercent: 40,
		variance: -6,
		dataIncomplete: false,
		status: "active" as const,
	},
};
const emptyIndex = {
	today: "2026-10-11",
	location: "1. stāvs",
	workOptions: [
		{ work: "Smilts", unit: "m2" },
		{ work: "XPS", unit: "m2" },
	],
	unitOptions: ["m2", "m3"],
	contacts: [],
	plans: [],
};
const drawing = {
	id: "drawing",
	name: "plan.pdf",
	createdAt: "2026-10-01",
	state: { location: "1. stāvs" },
} as VisualDrawing;
const planningContact = {
	id: "66666666-6666-4666-8666-666666666666",
	name: "Anna Bērziņa",
	phone: "37120000000",
	archivedAt: null,
};

it("updates m² quantity from the live polygon measurement and preserves a manual override", async () => {
	render(
		<VisualPlanningPanel
			siteId="22222222-2222-4222-8222-222222222222"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	await waitFor(() => expect(sidebarAddTask()).toBeEnabled());
	fireEvent.click(sidebarAddTask());
	fireEvent.click(screen.getByRole("button", { name: "Uzzīmēt testu zonu" }));
	fireEvent.click(
		screen.getByRole("button", { name: "Laukuma priekšskatījums" }),
	);
	expect(screen.getByLabelText("Plānotais apjoms")).toHaveValue(42.56);
	expect(saveVisualPlanningItem).not.toHaveBeenCalled();
	fireEvent.change(screen.getByLabelText("Plānotais apjoms"), {
		target: { value: "50" },
	});
	fireEvent.click(
		screen.getByRole("button", { name: "Laukuma priekšskatījums" }),
	);
	expect(screen.getByLabelText("Plānotais apjoms")).toHaveValue(50);
	expect(
		screen.getByRole("switch", { name: "Apjoms no zonas (m²)" }),
	).not.toBeChecked();
});

it("saves the calculated amount and remembers that it comes from geometry", async () => {
	render(
		<VisualPlanningPanel
			siteId="22222222-2222-4222-8222-222222222222"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	await waitFor(() => expect(sidebarAddTask()).toBeEnabled());
	fireEvent.click(sidebarAddTask());
	fireEvent.click(screen.getByRole("button", { name: "Uzzīmēt testu zonu" }));
	fireEvent.click(
		screen.getByRole("button", { name: "Laukuma priekšskatījums" }),
	);
	fireEvent.click(screen.getByRole("button", { name: "Saglabāt plānu" }));
	await waitFor(() =>
		expect(saveVisualPlanningItem).toHaveBeenCalledWith(
			expect.objectContaining({
				quantity: 42.56,
				geometry: expect.objectContaining({ quantitySource: "area" }),
			}),
		),
	);
});

it("plans one measured polygon for multiple works and sends each task separately", async () => {
	jest.mocked(getVisualPlanning).mockResolvedValue({
		...emptyIndex,
		contacts: [planningContact],
		workOptions: [...emptyIndex.workOptions, { work: "Betons", unit: "m3" }],
	});
	jest
		.mocked(sendPlanningWhatsAppTask)
		.mockRejectedValue(new Error("Testa sūtījums"));
	const cache = new VisualClientCache("site");
	render(
		<VisualPlanningPanel
			siteId="site"
			drawing={drawing}
			sidebarOpen
			resourceCache={cache}
			onDirtyChange={jest.fn()}
		/>,
	);
	await waitFor(() => expect(sidebarAddTask()).toBeEnabled());
	fireEvent.click(sidebarAddTask());
	fireEvent.click(screen.getByRole("button", { name: "Uzzīmēt testu zonu" }));
	fireEvent.click(
		screen.getByRole("button", { name: "Laukuma priekšskatījums" }),
	);
	fireEvent.click(screen.getByRole("button", { name: "Pievienot darbu" }));
	expect(screen.getByRole("checkbox", { name: "Betons" })).toBeDisabled();
	fireEvent.change(screen.getByRole("textbox", { name: "Meklēt darbus" }), {
		target: { value: "xp" },
	});
	fireEvent.click(screen.getByRole("checkbox", { name: "XPS" }));
	fireEvent.click(screen.getByRole("button", { name: "Gatavs" }));
	expect(screen.queryByLabelText("Plānotais apjoms")).not.toBeInTheDocument();
	expect(screen.getByText("Laukums katram darbam")).toBeInTheDocument();
	const contactSelect = screen
		.getAllByRole("combobox")
		.find((element) =>
			within(element).queryByRole("option", { name: /Anna Bērziņa/ }),
		);
	expect(contactSelect).toBeDefined();
	fireEvent.change(contactSelect as HTMLElement, {
		target: { value: planningContact.id },
	});
	fireEvent.click(screen.getByRole("button", { name: "Saglabāt plānu" }));
	const openSend = () =>
		screen.getByRole("button", { name: "Nosūtīt uzdevumu" });
	await waitFor(() => expect(openSend()).toBeEnabled());
	expect(saveVisualPlanningItem).toHaveBeenCalledTimes(1);
	const tasks = cache.peekPlanning(drawing.id)?.plans ?? [];
	expect(tasks.map(({ work, quantity }) => ({ work, quantity }))).toEqual([
		{ work: "Smilts", quantity: 42.56 },
		{ work: "XPS", quantity: 42.56 },
	]);
	expect(tasks[0].geometry.areas[0].polygon).toEqual(
		tasks[1].geometry.areas[0].polygon,
	);
	expect(tasks[0].geometry.areas[0].id).not.toEqual(
		tasks[1].geometry.areas[0].id,
	);
	expect(tasks.every((task) => !task.geometry.sharedZoneId)).toBe(true);
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent("Fona plāni: 1");

	for (const [index, task] of tasks.entries()) {
		if (index > 0)
			openPlanDetails(
				screen.getByRole("button", {
					name: new RegExp(`${task.work}.*11\\.10\\.2026`),
				}),
			);
		fireEvent.click(openSend());
		const dialog = await screen.findByRole("dialog", {
			name: "Nosūtīt uzdevumu",
		});
		const send = within(dialog).getByRole("button", { name: "Nosūtīt" });
		await waitFor(() => expect(send).toBeEnabled());
		fireEvent.click(send);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(index + 1));
		expect(sendPlanningWhatsAppTask).toHaveBeenNthCalledWith(
			index + 1,
			expect.objectContaining({
				planId: task.id,
				recipient: planningContact.phone,
				message: expect.stringContaining(`*Darbs:* ${task.work}`),
				images: [expect.objectContaining({ page: 1 })],
			}),
		);
		expect(
			jest.mocked(sendPlanningWhatsAppTask).mock.calls[index][0].message,
		).toContain("42,56 m2");
	}
});

it.each(["polygon", "zone"])(
	"copies a saved %s into a new independently measured task",
	async (scope) => {
		const source = {
			...indexedPlan,
			geometry: {
				...plan.geometry,
				areas: [area, { ...area, id: "second-area", page: 2 }],
			},
		};
		jest
			.mocked(getVisualPlanning)
			.mockResolvedValue({ ...emptyIndex, plans: [source] });
		const cache = new VisualClientCache("site");
		render(
			<VisualPlanningPanel
				siteId="site"
				drawing={drawing}
				sidebarOpen
				resourceCache={cache}
				onDirtyChange={jest.fn()}
			/>,
		);
		openPlanDetails(
			await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ }),
		);
		if (scope === "polygon")
			fireEvent.click(
				screen.getByRole("button", { name: "Izvēlēties plāna poligonu" }),
			);
		fireEvent.click(
			screen.getByRole("button", {
				name:
					scope === "polygon"
						? "Kopēt poligonu citam uzdevumam"
						: "Kopēt zonu citam uzdevumam",
			}),
		);
		expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
			`Plāna zonas: ${scope === "polygon" ? 1 : 2}`,
		);
		expect(
			screen.getByRole("button", { name: "Atvērt avota uzdevumu" }),
		).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Pievienot darbu" }));
		fireEvent.click(screen.getByRole("checkbox", { name: "XPS" }));
		fireEvent.click(screen.getByRole("button", { name: "Gatavs" }));
		fireEvent.click(
			screen.getByRole("button", { name: "Laukuma priekšskatījums" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Saglabāt plānu" }));
		await waitFor(() =>
			expect(saveVisualPlanningItem).toHaveBeenCalledTimes(1),
		);
		const saved = jest.mocked(saveVisualPlanningItem).mock
			.calls[0][0] as VisualPlanInput;
		expect(saved.work).toBe("XPS");
		expect(saved.quantity).toBe(42.56);
		expect(saved.geometry.sharedZoneId).toBeUndefined();
		expect(saved.geometry.copiedFrom).toEqual({
			planId: plan.id,
			version: 2,
			areaIds: scope === "polygon" ? [area.id] : [area.id, "second-area"],
		});
		expect(saved.geometry.areas[0].id).not.toBe(area.id);
		expect(saved.geometry.areas[0].polygon).toEqual(area.polygon);
		expect(
			cache.peekPlanning(drawing.id)?.plans.find((task) => task.id === plan.id),
		).toMatchObject({ geometry: source.geometry, quantity: 10 });
	},
);

it("applies a scale correction locally before its background save completes", async () => {
	let finish!: (value: Record<string, number>) => void;
	jest.mocked(saveVisualDrawingScale).mockImplementation(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	);
	const cache = new VisualClientCache("site");
	render(
		<VisualPlanningPanel
			siteId="site"
			drawing={drawing}
			resourceCache={cache}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	fireEvent.click(await screen.findByRole("button", { name: "Mainīt mērogu" }));
	expect(cache.peekDrawing(drawing.id)?.state.pageScales).toEqual({ 1: 50 });
	expect(saveVisualDrawingScale).toHaveBeenCalledWith("site", "drawing", {
		page: 1,
		scale: 50,
		expected: null,
	});
	await act(async () => finish({ 1: 50 }));
});
function sidebarAddTask() {
	return within(
		screen.getByRole("complementary", { name: "Darbu plānošana" }),
	).getByRole("button", { name: "Pievienot uzdevumu" });
}

async function clickToastAction(action: Action) {
	const view = render(
		<button type="button" onClick={action.onClick}>
			{action.label}
		</button>,
	);
	await act(async () => {
		fireEvent.click(within(view.container).getByRole("button"));
	});
	view.unmount();
}

beforeEach(() => {
	jest.clearAllMocks();
	jest
		.mocked(readWhatsAppGroups)
		.mockReset()
		.mockResolvedValue({ status: "disconnected", phone: null, groups: [] });
	jest
		.mocked(requestWasenderConnections)
		.mockReset()
		.mockResolvedValue({ enabled: true, connections: [] });
	jest.mocked(updateWhatsAppGroups).mockReset();
	jest.spyOn(VisualClientCache.prototype, "openPdf").mockReturnValue({
		promise: Promise.resolve({} as PDFDocumentProxy),
		release: jest.fn(),
	});
	jest.mocked(fetchSectionDrawing).mockResolvedValue({
		page: 11,
		section: "PA1.6",
		blob: new Blob(["section"], { type: "image/png" }),
	});
	jest.mocked(sendPlanningWhatsAppTask).mockResolvedValue({
		sendId: "send-1",
		status: "sent",
		items: [
			{
				ordinal: 0,
				page: 1,
				section: null,
				status: "sent",
				metaMessageId: "wamid.1",
				error: null,
			},
		],
	});
	Object.defineProperty(URL, "createObjectURL", {
		configurable: true,
		value: jest.fn(() => "blob:zone-preview"),
	});
	Object.defineProperty(URL, "revokeObjectURL", {
		configurable: true,
		value: jest.fn(),
	});
	jest
		.mocked(renderPlanningImages)
		.mockResolvedValue([
			{ page: 1, blob: new Blob(["zone"], { type: "image/png" }) },
		]);
	jest.mocked(getVisualPlanning).mockResolvedValue(emptyIndex);
	jest.mocked(saveVisualPlanningItem).mockImplementation(async (raw) => {
		const input = raw as VisualPlanInput;
		const saved = {
			...plan,
			...input,
			id: input.id ?? input.clientId ?? plan.id,
			version: input.id ? (input.version ?? 0) + 1 : 1,
			progress: indexedPlan.progress,
		};
		return {
			ok: true,
			plan: saved,
			linkedPlans: input.additionalWorks?.map(({ clientId, work, unit }) => ({
				...saved,
				id: clientId,
				work,
				unit,
				geometry: visualWorkGeometry(input, clientId),
			})),
		};
	});
	jest.mocked(archiveVisualPlanningItem).mockResolvedValue({
		ok: true,
		plan: { ...plan, version: 3, archivedAt: "2026-10-11T10:00:00Z" },
	});
	jest.mocked(restoreVisualPlanningItem).mockResolvedValue({
		ok: true,
		plan: { ...plan, version: 4 },
	});
});

afterEach(() => {
	jest.restoreAllMocks();
	jest.useRealTimers();
});

function openPlanDetails(task: HTMLElement) {
	fireEvent.click(
		within(task.closest("li") as HTMLElement).getByRole("button", {
			name: "Plāna detaļas",
		}),
	);
}

function pendingProgressSave() {
	type Result = Awaited<ReturnType<typeof saveVisualPlanProgress>>;
	let resolve!: (result: Result) => void;
	const promise = new Promise<Result>((complete) => {
		resolve = complete;
	});
	return { promise, resolve };
}

it("updates the bar before saving and keeps deadline corrections in the plan details", async () => {
	const today = "2026-10-19";
	const earlier = {
		id: "entry-a",
		date: "2026-10-14",
		percent: 55,
		version: 1,
	};
	const completed = {
		id: "entry-b",
		date: "2026-10-17",
		percent: 100,
		version: 1,
	};
	const corrected = { ...completed, date: plan.endDate, version: 2 };
	const saved = { ok: true as const, today, actualStartDate: null };
	const firstSave = pendingProgressSave();
	const cache = new VisualClientCache("site");
	jest
		.mocked(getVisualPlanning)
		.mockResolvedValue({ ...emptyIndex, today, plans: [indexedPlan] });
	jest
		.mocked(saveVisualPlanProgress)
		.mockReturnValueOnce(firstSave.promise)
		.mockResolvedValueOnce({ ...saved, entries: [completed, earlier] })
		.mockResolvedValueOnce({ ...saved, entries: [corrected, earlier] });
	jest
		.mocked(getVisualPlanProgress)
		.mockResolvedValue({ ok: true, entries: [completed, earlier] });
	const { container } = render(
		<VisualPlanningPanel
			siteId="site"
			drawing={drawing}
			sidebarOpen
			resourceCache={cache}
			onDirtyChange={jest.fn()}
		/>,
	);

	fireEvent.click(
		await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ }),
	);
	const popup = () =>
		within(screen.getByRole("dialog", { name: "Izpildes progress" }));
	const enter = (date: string, percent: string) => {
		fireEvent.change(popup().getByLabelText("Izpildes datums"), {
			target: { value: date },
		});
		fireEvent.change(popup().getByLabelText("Izpilde %"), {
			target: { value: percent },
		});
		fireEvent.click(popup().getByRole("button", { name: "Saglabāt" }));
	};
	expect(popup().getByLabelText("Izpildes datums")).toHaveValue(today);
	expect(
		popup().queryByRole("button", { name: /Plāna detaļas|Izpildes vēsture/ }),
	).not.toBeInTheDocument();
	enter(earlier.date, "55");
	expect(
		screen.queryByRole("dialog", { name: "Izpildes progress" }),
	).not.toBeInTheDocument();
	const partialTask = screen.getByRole("button", {
		name: /Smilts.*Nav pabeigts.*55%/,
	});
	expect(partialTask).toHaveAccessibleName(/Plāns 12\.10\.2026 – 16\.10\.2026/);
	expect(partialTask).toHaveAccessibleName(/Fakts No 14\.10\.2026/);
	expect(
		container.querySelector(`[data-plan-progress="${plan.id}"]`),
	).toHaveStyle({ width: "55%" });
	expect(
		container.querySelector(`[data-plan-progress="${plan.id}"]`),
	).toHaveClass("bg-emerald-600");
	expect(
		cache.peekPlanning(drawing.id)?.plans[0].progress.progressPercent,
	).toBe(40);
	expect(toast.success).not.toHaveBeenCalled();
	expect(saveVisualPlanProgress).toHaveBeenLastCalledWith({
		siteId: "site",
		planId: plan.id,
		date: earlier.date,
		percent: 55,
	});
	await act(async () => firstSave.resolve({ ...saved, entries: [earlier] }));
	expect(
		cache.peekPlanning(drawing.id)?.plans[0].progress.progressPercent,
	).toBe(55);
	expect(toast.success).toHaveBeenCalledWith("Izpilde saglabāta.", {
		description: plan.work,
	});

	fireEvent.click(partialTask);
	enter(completed.date, "100");
	await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(2));
	const completedTask = screen.getByRole("button", {
		name: /Smilts.*Kavējas.*100%/,
	});
	expect(completedTask).toHaveAccessibleName(
		/Fakts 14\.10\.2026 – 17\.10\.2026/,
	);
	openPlanDetails(completedTask);
	fireEvent.click(screen.getByRole("button", { name: "Izpildes vēsture" }));
	fireEvent.click(
		await screen.findByRole("button", {
			name: `Labot izpildi ${completed.date}`,
		}),
	);
	enter(corrected.date, "100");
	expect(
		screen.getByRole("button", { name: /Smilts.*Laikā.*100%/ }),
	).toHaveAccessibleName(/Fakts 14\.10\.2026 – 16\.10\.2026/);
	await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(3));
	expect(saveVisualPlanProgress).toHaveBeenLastCalledWith({
		siteId: "site",
		planId: plan.id,
		date: corrected.date,
		percent: 100,
		entry: { id: completed.id, version: completed.version },
	});
	expect(saveVisualPlanningItem).not.toHaveBeenCalled();
});

it("saves and clears an actual start by itself without changing completion or percentage", async () => {
	const today = "2026-10-19";
	const reportedStart = "2026-10-11";
	const save = pendingProgressSave();
	const cache = new VisualClientCache("site");
	const completedPlan = {
		...indexedPlan,
		progress: {
			...indexedPlan.progress,
			journalStartedOn: "2026-10-14",
			completedOn: plan.endDate,
			progressPercent: 100,
			status: "completed" as const,
		},
	};
	jest
		.mocked(getVisualPlanning)
		.mockResolvedValue({ ...emptyIndex, today, plans: [completedPlan] });
	jest
		.mocked(saveVisualPlanProgress)
		.mockReturnValueOnce(save.promise)
		.mockResolvedValueOnce({
			ok: true,
			today,
			entries: [],
			actualStartDate: null,
		});
	render(
		<VisualPlanningPanel
			siteId="site"
			drawing={drawing}
			sidebarOpen
			resourceCache={cache}
			onDirtyChange={jest.fn()}
		/>,
	);
	const row = await screen.findByRole("button", {
		name: /Smilts.*Laikā.*Fakts 14\.10\.2026.*100%/,
	});
	fireEvent.click(row);
	const field = screen.getByLabelText("Faktiskais sākums");
	const saveButton = screen.getByRole("button", { name: "Saglabāt" });
	fireEvent.change(field, { target: { value: "2026-10-17" } });
	expect(saveButton).toBeDisabled();
	fireEvent.change(field, { target: { value: reportedStart } });
	fireEvent.click(saveButton);
	expect(
		screen.queryByRole("dialog", { name: "Izpildes progress" }),
	).not.toBeInTheDocument();
	expect(row).toHaveAccessibleName(
		/Plāns 12\.10\.2026 – 16\.10\.2026 Fakts 11\.10\.2026 – 16\.10\.2026 100%/,
	);
	expect(saveVisualPlanProgress).toHaveBeenLastCalledWith({
		siteId: "site",
		planId: plan.id,
		actualStartDate: reportedStart,
	});
	await act(async () =>
		save.resolve({
			ok: true,
			today,
			entries: [],
			actualStartDate: reportedStart,
		}),
	);
	expect(cache.peekPlanning(drawing.id)?.plans[0].progress).toMatchObject({
		actualStartDate: reportedStart,
		completedOn: plan.endDate,
		progressPercent: 100,
	});
	fireEvent.click(row);
	expect(screen.getByLabelText("Faktiskais sākums")).toHaveValue(reportedStart);
	fireEvent.click(screen.getByRole("button", { name: "Notīrīt" }));
	fireEvent.click(screen.getByRole("button", { name: "Saglabāt" }));
	await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(2));
	expect(row).toHaveAccessibleName(/Fakts 14\.10\.2026 – 16\.10\.2026 100%/);
});

it("restores the saved percentage and reports a failed background save", async () => {
	const save = pendingProgressSave();
	jest
		.mocked(getVisualPlanning)
		.mockResolvedValue({ ...emptyIndex, plans: [indexedPlan] });
	jest.mocked(saveVisualPlanProgress).mockReturnValueOnce(save.promise);
	render(
		<VisualPlanningPanel
			siteId="site"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);

	fireEvent.click(await screen.findByRole("button", { name: /Smilts.*40%/ }));
	fireEvent.change(screen.getByLabelText("Izpilde %"), {
		target: { value: "72" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Saglabāt" }));
	expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	expect(screen.getByRole("button", { name: /Smilts.*72%/ })).toBeVisible();

	await act(async () =>
		save.resolve({ ok: false, error: "Saglabāšana neizdevās." }),
	);
	expect(screen.getByRole("button", { name: /Smilts.*40%/ })).toBeEnabled();
	expect(toast.error).toHaveBeenCalledWith("Saglabāšana neizdevās.", {
		description: plan.work,
	});
	expect(toast.success).not.toHaveBeenCalled();
});

it("adds project sections from the dropdown and saves the selected section without changing geometry", async () => {
	jest.mocked(getVisualPlanning).mockResolvedValue({
		...emptyIndex,
		sections: ["A"],
		plans: [indexedPlan],
	});
	jest.mocked(addVisualSection).mockResolvedValue(["A", "Kāpņu telpa"]);
	render(
		<VisualPlanningPanel
			siteId="site"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	openPlanDetails(
		await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ }),
	);
	const select = screen
		.getByRole("option", { name: "Pārvaldīt opcijas" })
		.closest("select");
	if (!select) throw new Error("Section select missing");
	fireEvent.change(select, { target: { value: "manage" } });
	const dialog = screen.getByRole("dialog", { name: "Pārvaldīt sekcijas" });
	fireEvent.change(within(dialog).getByLabelText("Jauna sekcija"), {
		target: { value: "Kāpņu telpa" },
	});
	fireEvent.click(
		within(dialog).getByRole("button", { name: "Pievienot sekciju" }),
	);
	await waitFor(() =>
		expect(addVisualSection).toHaveBeenCalledWith("site", "Kāpņu telpa"),
	);
	await within(dialog).findByText("Kāpņu telpa");
	fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
	fireEvent.change(select, { target: { value: "section:Kāpņu telpa" } });
	expect(
		screen.queryByRole("button", { name: "Saglabāt izmaiņas" }),
	).not.toBeInTheDocument();
	await waitFor(() =>
		expect(saveVisualPlanningItem).toHaveBeenCalledWith(
			expect.objectContaining({
				id: plan.id,
				work: plan.work,
				quantity: plan.quantity,
				geometry: { ...plan.geometry, section: "Kāpņu telpa" },
			}),
		),
	);
});

it("closes before the direct send finishes and offers a retry from the error toast", async () => {
	const sendTask = jest.mocked(sendPlanningWhatsAppTask);
	let rejectSend!: (error: Error) => void;
	sendTask.mockReturnValueOnce(
		new Promise((_, reject) => {
			rejectSend = reject;
		}),
	);
	render(
		<VisualPlanningWhatsApp
			siteId="site"
			cache={new VisualClientCache("site")}
			plan={plan}
			imageKey="test-image-key"
			contact={{ name: "Anna", phone: "37120000000" }}
			disabled={false}
			createImages={async () => [
				{ page: 1, blob: new Blob(["zone"], { type: "image/png" }) },
			]}
		/>,
	);
	fireEvent.click(screen.getByRole("button", { name: "Nosūtīt uzdevumu" }));
	const send = await screen.findByRole("button", {
		name: "Nosūtīt",
	});
	fireEvent.click(send);
	expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	expect(toast.success).not.toHaveBeenCalled();
	fireEvent.click(screen.getByRole("button", { name: "Nosūtīt uzdevumu" }));
	fireEvent.click(screen.getByRole("button", { name: "Nosūtīt" }));
	expect(sendTask).toHaveBeenCalledTimes(1);
	await act(async () => rejectSend(new Error("Meta failed")));
	expect(toast.error).toHaveBeenCalledWith(
		"Neizdevās nosūtīt WhatsApp darba uzdevumu.",
		expect.objectContaining({
			description: expect.stringContaining("Meta failed"),
		}),
	);
	const retry = jest.mocked(toast.error).mock.calls[0][1]?.action as Action;
	await clickToastAction(retry);
	expect(toast.success).toHaveBeenCalledWith(
		"Darba uzdevums nosūtīts WhatsApp.",
		expect.anything(),
	);
	expect(sendTask).toHaveBeenCalledTimes(2);
	expect(sendTask.mock.calls[1][0].clientRequestId).toBe(
		sendTask.mock.calls[0][0].clientRequestId,
	);
});

it("builds empty and single-day planning timeline ranges", () => {
	expect(visualPlanningTimelineRange([])).toEqual({
		firstDay: null,
		lastDay: null,
	});
	const single = { startDate: "2026-10-12", endDate: "2026-10-12" };
	const expectedDay = Date.parse("2026-10-12T00:00:00Z") / 86_400_000;
	expect(visualPlanningTimelineRange([single])).toEqual({
		firstDay: expectedDay,
		lastDay: expectedDay,
	});
	expect(cumulativeVisualPlanningPlans([single], expectedDay - 1)).toEqual([]);
	expect(cumulativeVisualPlanningPlans([single], expectedDay)).toEqual([
		single,
	]);
});

it("docks drawing controls above the map and both planning panels", async () => {
	const { container } = render(
		<VisualPlanningPanel
			siteId="site"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	await waitFor(() =>
		expect(screen.getByTestId("planning-pdf")).toHaveAttribute(
			"data-controls-docked",
			"true",
		),
	);
	const host = container.querySelector("[data-planning-controls]");
	const map = screen.getByTestId("planning-pdf").parentElement;
	expect(host?.nextElementSibling).toBe(map);
	expect(host).not.toHaveClass("absolute");
	expect(map).toContainElement(
		screen.getByRole("complementary", { name: "Darbu plānošana" }),
	);
	await waitFor(() => expect(sidebarAddTask()).toBeEnabled());
	fireEvent.click(sidebarAddTask());
	expect(map).toContainElement(
		screen.getByRole("complementary", { name: "Plāna detaļas" }),
	);
	expect(screen.getByTestId("planning-pdf")).toHaveAttribute(
		"data-controls-docked",
		"true",
	);
});

it("disables the planning slider for a single-day range", async () => {
	const singleDayPlan = {
		...indexedPlan,
		startDate: "2026-10-12",
		endDate: "2026-10-12",
	};
	jest.mocked(getVisualPlanning).mockResolvedValue({
		...emptyIndex,
		plans: [singleDayPlan],
	});
	render(
		<VisualPlanningPanel
			siteId="22222222-2222-4222-8222-222222222222"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);

	const slider = await screen.findByRole("slider", {
		name: "Plānošanas datums",
	});
	expect(slider).toBeDisabled();
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent("Fona plāni: 1");
});

it("reuses cached planning data and pauses stale refresh while the draft is dirty", async () => {
	let now = 1_000;
	const cache = new VisualClientCache(
		"22222222-2222-4222-8222-222222222222",
		() => now,
	);
	cache.rememberPlanning("drawing", {
		...emptyIndex,
		plans: [indexedPlan],
	});
	const view = render(
		<VisualPlanningPanel
			resourceCache={cache}
			siteId="22222222-2222-4222-8222-222222222222"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ });
	expect(screen.queryByText("4 / 10 m2 · 40%")).not.toBeInTheDocument();
	expect(getVisualPlanning).not.toHaveBeenCalled();
	openPlanDetails(screen.getByRole("button", { name: /Smilts.*12\.10\.2026/ }));
	fireEvent.change(screen.getByLabelText("Plānotais apjoms"), {
		target: { value: "12" },
	});
	now += 60_000;
	await act(async () => {
		window.dispatchEvent(new Event("focus"));
		await Promise.resolve();
	});
	expect(getVisualPlanning).not.toHaveBeenCalled();
	view.unmount();
	cache.clear();
});

it("opens saved areas in the right drawer and guards closing invalid changes", async () => {
	const laterPlan = {
		...indexedPlan,
		id: "55555555-5555-4555-8555-555555555555",
		work: "XPS",
		startDate: "2026-10-15",
		endDate: "2026-10-17",
	};
	jest.mocked(getVisualPlanning).mockResolvedValue({
		...emptyIndex,
		plans: [indexedPlan, laterPlan],
	});
	render(
		<VisualPlanningPanel
			siteId="22222222-2222-4222-8222-222222222222"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ });
	expect(screen.queryByText("4 / 10 m2 · 40%")).not.toBeInTheDocument();
	const list = screen.getByRole("complementary", { name: "Darbu plānošana" });
	expect(
		within(list).queryByLabelText("Plānotais apjoms"),
	).not.toBeInTheDocument();
	expect(screen.queryByText(/Zonas var pārvietot/)).not.toBeInTheDocument();
	fireEvent.click(screen.getByRole("button", { name: "Izvēlēties fona zonu" }));
	const drawer = screen.getByRole("complementary", { name: "Plāna detaļas" });
	expect(drawer).toHaveAttribute("data-state", "open");
	expect(
		within(drawer).getByRole("button", { name: "Aizvērt plāna detaļas" }),
	).toHaveFocus();
	expect(within(drawer).getByLabelText("Plānotais apjoms")).toHaveValue(10);
	fireEvent.change(within(drawer).getByLabelText("Plānotais apjoms"), {
		target: { value: "0" },
	});
	openPlanDetails(screen.getByRole("button", { name: /XPS.*15\.10\.2026/ }));
	expect(screen.getByRole("alertdialog")).toHaveTextContent(
		"Pašreizējā plāna nesaglabātās izmaiņas tiks atmestas.",
	);
	fireEvent.click(screen.getByRole("button", { name: "Turpināt pašreizējo" }));
	fireEvent.click(
		within(drawer).getByRole("button", { name: "Aizvērt plāna detaļas" }),
	);
	expect(screen.getByRole("alertdialog")).toHaveTextContent(
		"Pašreizējā plāna nesaglabātās izmaiņas tiks atmestas.",
	);
	fireEvent.click(screen.getByRole("button", { name: "Turpināt pašreizējo" }));
	fireEvent.keyDown(within(drawer).getByLabelText("Plānotais apjoms"), {
		key: "Escape",
	});
	expect(screen.getByRole("alertdialog")).toBeInTheDocument();
	fireEvent.click(screen.getByRole("button", { name: "Atmest un turpināt" }));
	expect(
		document.querySelector('aside[aria-label="Plāna detaļas"]'),
	).toHaveAttribute("data-state", "closed");
});

it("truncates long work names in headers and shows the full selected work", async () => {
	const longWork =
		"Grīdas siltumizolācijas un hidroizolācijas sagatavošanas darbi";
	const longPlan = { ...indexedPlan, work: longWork };
	jest.mocked(getVisualPlanning).mockResolvedValue({
		...emptyIndex,
		workOptions: [...emptyIndex.workOptions, { work: longWork, unit: "m2" }],
		plans: [longPlan],
	});
	const { container } = render(
		<VisualPlanningPanel
			siteId="22222222-2222-4222-8222-222222222222"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);

	const savedName = await screen.findByText(longWork);
	expect(savedName).toHaveAttribute("data-plan-work-name", "saved");
	expect(savedName).toHaveClass("min-w-0", "flex-1", "truncate");
	openPlanDetails(savedName.closest("button") as HTMLButtonElement);

	const detailName = container.querySelector('[data-plan-work-name="detail"]');
	expect(detailName).toHaveTextContent(longWork);
	expect(detailName).toHaveClass("min-w-0", "flex-1", "truncate");
	expect(
		within(screen.getByRole("list", { name: "Izvēlētie darbi" })).getByText(
			longWork,
		),
	).toHaveClass("break-words");
	expect(screen.getByLabelText("Plānotais apjoms")).toHaveValue(10);
});

it("guards the planning drawer while a zone geometry edit is active", async () => {
	const onDirtyChange = jest.fn();
	jest.mocked(getVisualPlanning).mockResolvedValue({
		...emptyIndex,
		plans: [indexedPlan],
	});
	render(
		<VisualPlanningPanel
			siteId="22222222-2222-4222-8222-222222222222"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={onDirtyChange}
		/>,
	);
	openPlanDetails(
		await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ }),
	);
	const drawer = screen.getByRole("complementary", { name: "Plāna detaļas" });
	fireEvent.click(
		screen.getByRole("button", { name: "Sākt zonas rediģēšanu" }),
	);
	expect(onDirtyChange).toHaveBeenLastCalledWith(true);
	expect(sidebarAddTask()).toBeDisabled();
	expect(
		within(drawer).queryByRole("button", { name: "Pievienot zonu" }),
	).not.toBeInTheDocument();
	fireEvent.click(
		within(drawer).getByRole("button", { name: "Aizvērt plāna detaļas" }),
	);
	expect(screen.getByRole("alertdialog")).toHaveTextContent(
		"Pašreizējā plāna nesaglabātās izmaiņas tiks atmestas.",
	);
	fireEvent.click(screen.getByRole("button", { name: "Turpināt pašreizējo" }));
	fireEvent.click(
		screen.getByRole("button", { name: "Beigt zonas rediģēšanu" }),
	);
	expect(onDirtyChange).toHaveBeenLastCalledWith(false);
	expect(sidebarAddTask()).toBeEnabled();
	expect(
		within(drawer).getByRole("button", { name: "Pievienot zonu" }),
	).toBeEnabled();
});

it("creates a visual plan from project work, dates, quantity, and drawn areas", async () => {
	const onDirtyChange = jest.fn();
	render(
		<VisualPlanningPanel
			siteId="22222222-2222-4222-8222-222222222222"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={onDirtyChange}
		/>,
	);
	await screen.findByText("Šai lokācijai vēl nav saglabātu plānu.", {
		exact: false,
	});
	expect(screen.queryByRole("slider")).not.toBeInTheDocument();
	await waitFor(() => expect(sidebarAddTask()).toBeEnabled());
	fireEvent.click(sidebarAddTask());
	await screen.findByLabelText("Plānotais apjoms");
	expect(
		screen.queryByRole("button", { name: "Pievienot jaunu" }),
	).not.toBeInTheDocument();
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Zonas pieprasījums: 1",
	);
	expect(
		screen.getByText("Šai lokācijai vēl nav saglabātu plānu.", {
			exact: false,
		}),
	).toBeInTheDocument();
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Faktiskās zonas: 0",
	);
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Plāna krāsa: #16a34a",
	);
	fireEvent.click(
		within(
			screen.getByRole("complementary", { name: "Plāna detaļas" }),
		).getByRole("button", { name: "Pievienot zonu" }),
	);
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Zonas pieprasījums: 2",
	);
	fireEvent.change(screen.getByLabelText("Plānotais apjoms"), {
		target: { value: "25" },
	});
	fireEvent.click(
		within(
			screen.getByRole("complementary", { name: "Plāna detaļas" }),
		).getByRole("button", { name: "Pievienot zonu" }),
	);
	expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
	expect(screen.getByLabelText("Plānotais apjoms")).toHaveValue(25);
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Zonas pieprasījums: 3",
	);
	fireEvent.change(screen.getByLabelText("Izpildes termiņš"), {
		target: { value: "2026-10-18" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Uzzīmēt testu zonu" }));
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Plāna zonas: 1",
	);
	fireEvent.click(screen.getByRole("button", { name: "Saglabāt plānu" }));
	await waitFor(() =>
		expect(saveVisualPlanningItem).toHaveBeenCalledWith({
			clientId: expect.any(String),
			mutationId: expect.any(String),
			siteId: "22222222-2222-4222-8222-222222222222",
			drawingId: "drawing",
			work: "Smilts",
			location: "1. stāvs",
			unit: "m2",
			quantity: 25,
			startDate: "2026-10-11",
			endDate: "2026-10-18",
			contactId: null,
			geometry: { version: 1, areas: [area] },
		}),
	);
	expect(await screen.findByText("Plāns saglabāts.")).toBeInTheDocument();
	expect(onDirtyChange).toHaveBeenLastCalledWith(false);
});

it("adds a zone from task details without replacing the saved task or dirty fields", async () => {
	jest
		.mocked(getVisualPlanning)
		.mockResolvedValue({ ...emptyIndex, plans: [indexedPlan] });
	render(
		<VisualPlanningPanel
			siteId="22222222-2222-4222-8222-222222222222"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	openPlanDetails(
		await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ }),
	);
	const drawer = screen.getByRole("complementary", { name: "Plāna detaļas" });
	fireEvent.change(screen.getByLabelText("Plānotais apjoms"), {
		target: { value: "99" },
	});
	fireEvent.change(screen.getByLabelText("Izpildes termiņš"), {
		target: { value: "2026-10-18" },
	});
	fireEvent.click(
		within(drawer).getByRole("button", { name: "Pievienot zonu" }),
	);
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Zonas pieprasījums: 1",
	);
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Plāna zonas: 1",
	);
	expect(screen.getByLabelText("Plānotais apjoms")).toHaveValue(99);
	expect(screen.getByLabelText("Izpildes termiņš")).toHaveValue("2026-10-18");
	expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
	expect(
		screen.queryByRole("button", { name: "Saglabāt izmaiņas" }),
	).not.toBeInTheDocument();
	await waitFor(() =>
		expect(saveVisualPlanningItem).toHaveBeenCalledWith(
			expect.objectContaining({
				id: plan.id,
				quantity: 99,
				geometry: plan.geometry,
			}),
		),
	);
});

it("creates a separate task from the sidebar while preserving the selected task", async () => {
	const siteId = "22222222-2222-4222-8222-222222222222";
	const cache = new VisualClientCache(siteId);
	cache.rememberPlanning(drawing.id, { ...emptyIndex, plans: [indexedPlan] });
	render(
		<VisualPlanningPanel
			siteId={siteId}
			drawing={drawing}
			sidebarOpen
			resourceCache={cache}
			onDirtyChange={jest.fn()}
		/>,
	);
	openPlanDetails(screen.getByRole("button", { name: /Smilts.*12\.10\.2026/ }));
	fireEvent.click(sidebarAddTask());
	expect(screen.getByText("Jauns uzdevums")).toBeInTheDocument();
	expect(screen.getByLabelText("Plānotais apjoms")).toHaveValue(null);
	expect(screen.getByLabelText("Sākuma datums")).toHaveValue(emptyIndex.today);
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Plāna zonas: 0",
	);
	fireEvent.change(screen.getByLabelText("Plānotais apjoms"), {
		target: { value: "25" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Uzzīmēt testu zonu" }));
	fireEvent.click(screen.getByRole("button", { name: "Saglabāt plānu" }));
	await waitFor(() => expect(saveVisualPlanningItem).toHaveBeenCalledTimes(1));
	const input = jest.mocked(saveVisualPlanningItem).mock.calls[0][0];
	expect(input).not.toHaveProperty("id");
	expect(input).toEqual(
		expect.objectContaining({ clientId: expect.any(String), quantity: 25 }),
	);
	expect(
		cache.peekPlanning(drawing.id)?.plans.find((item) => item.id === plan.id),
	).toEqual(indexedPlan);
});

it("confirms before discarding an unfinished task when adding another task", async () => {
	render(
		<VisualPlanningPanel
			siteId="site"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	await waitFor(() => expect(sidebarAddTask()).toBeEnabled());
	fireEvent.click(sidebarAddTask());
	fireEvent.change(screen.getByLabelText("Plānotais apjoms"), {
		target: { value: "25" },
	});
	fireEvent.click(sidebarAddTask());
	expect(screen.getByRole("alertdialog")).toBeInTheDocument();
	fireEvent.click(screen.getByRole("button", { name: "Turpināt pašreizējo" }));
	expect(screen.getByLabelText("Plānotais apjoms")).toHaveValue(25);
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Zonas pieprasījums: 1",
	);
	fireEvent.click(sidebarAddTask());
	fireEvent.click(screen.getByRole("button", { name: "Atmest un sākt jaunu" }));
	expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
	expect(screen.getByLabelText("Plānotais apjoms")).toHaveValue(null);
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Zonas pieprasījums: 2",
	);
	expect(saveVisualPlanningItem).not.toHaveBeenCalled();
});

it("allows a new task when the selected task has reached its polygon limit", async () => {
	jest.mocked(getVisualPlanning).mockResolvedValue({
		...emptyIndex,
		plans: [
			{
				...indexedPlan,
				geometry: {
					version: 1,
					areas: Array.from({ length: 256 }, (_, i) => ({
						...area,
						id: `area-${i}`,
					})),
				},
			},
		],
	});
	render(
		<VisualPlanningPanel
			siteId="site"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	openPlanDetails(
		await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ }),
	);
	expect(sidebarAddTask()).toBeEnabled();
	expect(
		within(
			screen.getByRole("complementary", { name: "Plāna detaļas" }),
		).getByRole("button", { name: "Pievienot zonu" }),
	).toBeDisabled();
	fireEvent.click(sidebarAddTask());
	expect(screen.getByText("Jauns uzdevums")).toBeInTheDocument();
	expect(screen.getByLabelText("Plānotais apjoms")).toHaveValue(null);
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Plāna zonas: 0",
	);
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Zonas pieprasījums: 1",
	);
	expect(
		within(
			screen.getByRole("complementary", { name: "Plāna detaļas" }),
		).getByRole("button", { name: "Pievienot zonu" }),
	).toBeEnabled();
	expect(saveVisualPlanningItem).not.toHaveBeenCalled();
});

it("assigns a saved project contact to a planned job", async () => {
	jest.mocked(getVisualPlanning).mockResolvedValue({
		...emptyIndex,
		contacts: [planningContact],
	});
	render(
		<VisualPlanningPanel
			siteId="22222222-2222-4222-8222-222222222222"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);

	await waitFor(() => expect(sidebarAddTask()).toBeEnabled());
	fireEvent.click(sidebarAddTask());
	const contactOption = await screen.findByRole("option", {
		name: "Anna Bērziņa · +37120000000",
	});
	const contactSelect = contactOption.closest("select");
	expect(contactSelect).not.toBeNull();
	fireEvent.change(contactSelect as HTMLSelectElement, {
		target: { value: planningContact.id },
	});
	fireEvent.change(screen.getByLabelText("Plānotais apjoms"), {
		target: { value: "25" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Uzzīmēt testu zonu" }));
	fireEvent.click(screen.getByRole("button", { name: "Saglabāt plānu" }));

	await waitFor(() =>
		expect(saveVisualPlanningItem).toHaveBeenCalledWith(
			expect.objectContaining({ contactId: planningContact.id }),
		),
	);
});

it("starts preparing a new polygon in the background before the plan or dialog is saved", async () => {
	render(
		<VisualPlanningPanel
			siteId="site"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	await waitFor(() => expect(sidebarAddTask()).toBeEnabled());
	fireEvent.click(sidebarAddTask());
	fireEvent.click(screen.getByRole("button", { name: "Uzzīmēt testu zonu" }));
	await waitFor(() => expect(renderPlanningImages).toHaveBeenCalledTimes(1));
	expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	expect(saveVisualPlanningItem).not.toHaveBeenCalled();
	expect(renderPlanningImages).toHaveBeenCalledWith(
		expect.anything(),
		expect.objectContaining({
			geometry: expect.objectContaining({
				areas: expect.arrayContaining([
					expect.objectContaining({ id: "area-1" }),
				]),
			}),
		}),
		expect.any(String),
		expect.any(AbortSignal),
	);
});

it("prepares images before opening and sends to the assigned contact without asking for a number", async () => {
	jest.mocked(getVisualPlanning).mockResolvedValue({
		...emptyIndex,
		contacts: [planningContact],
		plans: [{ ...indexedPlan, contactId: planningContact.id }],
	});
	render(
		<VisualPlanningPanel
			siteId="site"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	openPlanDetails(
		await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ }),
	);
	await waitFor(() => expect(renderPlanningImages).toHaveBeenCalledTimes(1));
	fireEvent.click(screen.getByRole("button", { name: "Nosūtīt uzdevumu" }));
	const dialog = screen.getByRole("dialog", { name: "Nosūtīt uzdevumu" });
	expect(
		within(dialog).queryByRole("textbox", { name: /numurs/ }),
	).not.toBeInTheDocument();
	expect(within(dialog).getByText(planningContact.name)).toBeInTheDocument();
	expect(
		within(dialog).getByRole("img", { name: "Uzdevuma zona · PDF lapa 1" }),
	).toHaveAttribute("src", "blob:zone-preview");
	const message = within(dialog).getByLabelText("Ziņa");
	expect((message as HTMLTextAreaElement).value).toContain("*Darbs:* Smilts");
	expect(within(dialog).getByText(LIMENI_TASK_REPORTING_NOTE)).toBeVisible();
	expect(within(dialog).getByRole("button", { name: "Nosūtīt" })).toBeEnabled();
	fireEvent.click(within(dialog).getByRole("button", { name: "Atcelt" }));
	fireEvent.click(screen.getByRole("button", { name: "Nosūtīt uzdevumu" }));
	expect(renderPlanningImages).toHaveBeenCalledTimes(1);
	expect(
		screen.getByRole("img", { name: "Uzdevuma zona · PDF lapa 1" }),
	).toBeInTheDocument();
	fireEvent.change(screen.getByLabelText("Ziņa"), {
		target: { value: "Lūdzu,\n\tpārbaudīt     XPS & grīdu #1" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Nosūtīt" }));
	await waitFor(() =>
		expect(sendPlanningWhatsAppTask).toHaveBeenCalledWith(
			expect.objectContaining({
				siteId: "site",
				planId: plan.id,
				recipient: planningContact.phone,
				message: `Lūdzu,\npārbaudīt XPS & grīdu #1\n\n${LIMENI_TASK_REPORTING_NOTE}`,
				images: [expect.objectContaining({ page: 1 })],
			}),
		),
	);
});

it("remembers a successful site contact and lets the sender clear it", async () => {
	jest.mocked(getVisualPlanning).mockResolvedValue({
		...emptyIndex,
		contacts: [planningContact],
		plans: [{ ...indexedPlan, contactId: planningContact.id }],
	});
	const send = jest.mocked(sendPlanningWhatsAppTask);
	let sentCount = 0;
	send.mockImplementation(async ({ siteContact }) => {
		const id = String(++sentCount);
		return {
			sendId: id,
			status: "sent",
			siteContact: {
				value: siteContact,
				sendId: id,
				createdAt: `2026-12-10T12:00:0${id}Z`,
			},
			items: [],
		};
	});
	render(
		<VisualPlanningPanel
			siteId="site"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	openPlanDetails(
		await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ }),
	);
	const openDialog = () => {
		fireEvent.click(screen.getByRole("button", { name: "Nosūtīt uzdevumu" }));
		return within(screen.getByRole("dialog", { name: "Nosūtīt uzdevumu" }));
	};
	const edit = (value: string) =>
		fireEvent.change(screen.getByLabelText("Objekta kontaktpersona"), {
			target: { value },
		});
	let dialog = openDialog();
	expect(dialog.getByLabelText("Objekta kontaktpersona")).toHaveValue("");
	await waitFor(() =>
		expect(dialog.getByRole("button", { name: "Nosūtīt" })).toBeEnabled(),
	);
	edit("Jānis Bērziņš, +371 20 000 003");
	expect(dialog.getByText("Objekta kontaktpersona:")).toBeVisible();
	await act(async () =>
		fireEvent.click(dialog.getByRole("button", { name: "Nosūtīt" })),
	);
	dialog = openDialog();
	expect(dialog.getByLabelText("Objekta kontaktpersona")).toHaveValue(
		"Jānis Bērziņš, +371 20 000 003",
	);
	edit("Neizmantots kontakts");
	fireEvent.click(dialog.getByRole("button", { name: "Atcelt" }));
	dialog = openDialog();
	expect(dialog.getByLabelText("Objekta kontaktpersona")).toHaveValue(
		"Jānis Bērziņš, +371 20 000 003",
	);
	edit("");
	expect(dialog.queryByText("Objekta kontaktpersona:")).not.toBeInTheDocument();
	await act(async () =>
		fireEvent.click(dialog.getByRole("button", { name: "Nosūtīt" })),
	);
	expect(send).toHaveBeenLastCalledWith(
		expect.objectContaining({ siteContact: "" }),
	);
	expect(openDialog().getByLabelText("Objekta kontaktpersona")).toHaveValue("");
});

it("opens saved WhatsApp groups from cache while checking the connection in the background", async () => {
	const groups = jest.mocked(readWhatsAppGroups);
	groups.mockResolvedValue({
		status: "connected",
		phone: "37120000000",
		groups: [{ id: "120000000000000001@g.us", name: "Testa grupa" }],
	});
	jest.mocked(getVisualPlanning).mockResolvedValue({
		...emptyIndex,
		plans: [indexedPlan],
	});
	const cache = new VisualClientCache("site");
	render(
		<VisualPlanningPanel
			siteId="site"
			drawing={drawing}
			sidebarOpen
			resourceCache={cache}
			onDirtyChange={jest.fn()}
		/>,
	);
	await waitFor(() =>
		expect(cache.peekWhatsAppGroups()?.groups).toHaveLength(1),
	);
	expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	openPlanDetails(
		await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ }),
	);
	for (let attempt = 0; attempt < 2; attempt++) {
		fireEvent.click(screen.getByRole("button", { name: "Nosūtīt uzdevumu" }));
		fireEvent.click(screen.getByRole("button", { name: "WhatsApp grupa" }));
		expect(
			screen.getByRole("button", { name: "Izvēlēties grupu" }),
		).toBeEnabled();
		expect(
			screen.queryByText("Ielādē projekta grupas…"),
		).not.toBeInTheDocument();
		await waitFor(() => expect(groups).toHaveBeenCalledTimes(attempt + 2));
		fireEvent.click(screen.getByRole("button", { name: "Kontaktpersona" }));
		fireEvent.click(screen.getByRole("button", { name: "Atcelt" }));
	}
});

it.each(["reconnect", "first connection", "link a different number"])(
	"pairs WhatsApp inside the task dialog for %s",
	async (scenario) => {
		jest.useFakeTimers();
		const reconnect = scenario === "reconnect";
		const differentNumber = scenario === "link a different number";
		const number = { id: "phone-connection", phone: "+37120000000" };
		const group = { id: "120000000000000001@g.us", name: "Testa grupa" };
		const connected = {
			status: "connected" as const,
			phone: "37120000000",
			connectionId: number.id,
			groups: reconnect ? [group] : [],
		};
		let scanned = false;
		const disconnected = {
			status:
				reconnect || differentNumber
					? ("reconnect" as const)
					: ("disconnected" as const),
			phone: null,
			groups: [],
			connectionId: reconnect
				? number.id
				: differentNumber
					? "old-connection"
					: undefined,
		};
		jest
			.mocked(readWhatsAppGroups)
			.mockImplementation(async (_site, options) =>
				scanned && (!differentNumber || options?.manage)
					? {
							...connected,
							...(options?.manage ? { availableGroups: [group] } : {}),
						}
					: disconnected,
			);
		const requests = jest.mocked(requestWasenderConnections);
		requests.mockResolvedValueOnce({
			connection: { ...number, status: "pairing" },
		});
		requests.mockResolvedValueOnce({ ...number, status: "connected" });
		jest
			.mocked(updateWhatsAppGroups)
			.mockResolvedValueOnce({ ...connected, groups: [group] });
		const cache = new VisualClientCache("site");
		if (reconnect) cache.setWhatsAppGroups(connected);
		render(
			<VisualPlanningWhatsApp
				siteId="site"
				cache={cache}
				plan={plan}
				imageKey="test-image-key"
				disabled={false}
				createImages={async () => [
					{ page: 1, blob: new Blob(["zone"], { type: "image/png" }) },
				]}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Nosūtīt uzdevumu" }));
		fireEvent.change(screen.getByRole("textbox", { name: "Ziņa" }), {
			target: { value: "Pārbaudīt zonu" },
		});
		fireEvent.click(screen.getByRole("button", { name: "WhatsApp grupa" }));
		fireEvent.change(
			await screen.findByRole("textbox", { name: "Tālruņa numurs" }),
			{ target: { value: number.phone } },
		);
		expect(requests).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Turpināt" }));
		const qr = await screen.findByRole("img", {
			name: "WhatsApp savienošanas QR kods",
		});
		expect(
			screen.queryByRole("img", { name: /Uzdevuma zona/ }),
		).not.toBeInTheDocument();
		expect(qr).toHaveAttribute(
			"src",
			expect.stringContaining(`whatsapp-connections?qr=${number.id}`),
		);
		expect(screen.getByRole("button", { name: "Nosūtīt" })).toBeDisabled();
		expect(requests).toHaveBeenCalledWith(
			"/api/sites/site/visual/whatsapp-connections",
			expect.objectContaining({
				method: "POST",
				body: JSON.stringify({ action: "add", phone: number.phone }),
			}),
		);

		scanned = true;
		await act(async () => jest.advanceTimersByTimeAsync(4500));
		if (reconnect) {
			fireEvent.click(
				await screen.findByRole("button", { name: "Izvēlēties grupu" }),
			);
			fireEvent.click(screen.getByRole("button", { name: group.name }));
		} else {
			fireEvent.click(
				await screen.findByRole("checkbox", { name: group.name }),
			);
			expect(readWhatsAppGroups).toHaveBeenCalledWith(
				"site",
				expect.objectContaining({ manage: true, connectionId: number.id }),
			);
			fireEvent.click(screen.getByRole("button", { name: "Saglabāt grupas" }));
			await waitFor(() =>
				expect(updateWhatsAppGroups).toHaveBeenCalledWith("site", {
					action: "save-groups",
					connectionId: number.id,
					groupIds: [group.id],
				}),
			);
		}
		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(
			screen.queryByRole("img", { name: "WhatsApp savienošanas QR kods" }),
		).not.toBeInTheDocument();
		expect(await screen.findByRole("textbox", { name: "Ziņa" })).toHaveValue(
			"Pārbaudīt zonu",
		);
		expect(screen.getByRole("img", { name: /Uzdevuma zona/ })).toBeVisible();
		await waitFor(() =>
			expect(screen.getByRole("button", { name: "Nosūtīt" })).toBeEnabled(),
		);
	},
);

it("opens phone entry without waiting for WhatsApp and cancels a QR check immediately", async () => {
	jest.useFakeTimers();
	jest.mocked(readWhatsAppGroups).mockReturnValue(new Promise(() => {}));
	const number = { id: "phone-connection", phone: "+37120000000" };
	const connection = { ...number, status: "pairing" as const };
	let finishCheck!: (value: typeof number & { status: "connected" }) => void;
	const pendingCheck = new Promise<typeof number & { status: "connected" }>(
		(resolve) => {
			finishCheck = resolve;
		},
	);
	const requests = jest.mocked(requestWasenderConnections);
	requests
		.mockResolvedValueOnce({ connection })
		.mockReturnValueOnce(pendingCheck)
		.mockResolvedValueOnce({ connection });
	render(
		<VisualPlanningWhatsApp
			siteId="site"
			cache={new VisualClientCache("site")}
			plan={plan}
			imageKey="test-image-key"
			disabled={false}
			createImages={async () => []}
		/>,
	);
	fireEvent.click(screen.getByRole("button", { name: "Nosūtīt uzdevumu" }));
	fireEvent.click(screen.getByRole("button", { name: "WhatsApp grupa" }));
	const phone = screen.getByRole("textbox", { name: "Tālruņa numurs" });
	expect(phone).toBeEnabled();
	const qrName = "WhatsApp savienošanas QR kods";
	expect(screen.queryByRole("img", { name: qrName })).not.toBeInTheDocument();
	fireEvent.change(phone, { target: { value: number.phone } });
	await act(async () => {
		fireEvent.click(screen.getByRole("button", { name: "Turpināt" }));
	});
	const firstQr = screen.getByRole("img", { name: qrName }).getAttribute("src");
	await act(async () => jest.advanceTimersByTimeAsync(4500));
	const statusSignal = requests.mock.calls[1][1].signal;
	fireEvent.click(screen.getByRole("button", { name: "Atcelt savienošanu" }));
	expect(statusSignal?.aborted).toBe(true);
	expect(screen.queryByRole("img", { name: qrName })).not.toBeInTheDocument();
	expect(screen.getByRole("textbox", { name: "Tālruņa numurs" })).toHaveValue(
		number.phone,
	);
	await act(async () => finishCheck({ ...number, status: "connected" }));
	expect(requests).toHaveBeenCalledTimes(2);
	await act(async () => {
		fireEvent.click(screen.getByRole("button", { name: "Turpināt" }));
	});
	expect(
		screen.getByRole("img", { name: qrName }).getAttribute("src"),
	).not.toBe(firstQr);
});

it("checks group receipts after leaving the task and retries only through the original send", async () => {
	jest.mocked(readWhatsAppGroups).mockResolvedValue({
		status: "connected",
		phone: "37120000000",
		groups: [{ id: "120000000000000001@g.us", name: "Testa grupa" }],
	});
	const send = jest.mocked(sendPlanningWhatsAppTask);
	const processing = {
		sendId: "send-1",
		status: "processing" as const,
		items: [
			{
				ordinal: 0,
				page: 1,
				section: null,
				status: "queued",
				metaMessageId: null,
				error: null,
			},
			{
				ordinal: 1,
				page: 11,
				section: "PA1.6",
				status: "failed",
				metaMessageId: null,
				error: "WaSenderAPI sūtīšanas limits ir sasniegts.",
			},
		],
	};
	send.mockResolvedValueOnce(processing);
	const receipt = jest.mocked(readWasenderTaskReceipt);
	receipt.mockResolvedValueOnce({
		...processing,
		status: "partial",
		items: [{ ...processing.items[0], status: "sent" }, processing.items[1]],
	});
	const { unmount } = render(
		<VisualPlanningWhatsApp
			siteId="site"
			cache={new VisualClientCache("site")}
			plan={plan}
			imageKey="test-image-key"
			disabled={false}
			createImages={async () => [
				{ page: 1, blob: new Blob(["zone"], { type: "image/png" }) },
				{
					page: 11,
					section: "PA1.6",
					blob: new Blob(["detail"], { type: "image/png" }),
				},
			]}
		/>,
	);
	fireEvent.click(screen.getByRole("button", { name: "Nosūtīt uzdevumu" }));
	fireEvent.click(screen.getByRole("button", { name: "WhatsApp grupa" }));
	fireEvent.click(
		await screen.findByRole("button", { name: "Izvēlēties grupu" }),
	);
	fireEvent.click(screen.getByRole("button", { name: "Testa grupa" }));
	jest.useFakeTimers();
	fireEvent.click(screen.getByRole("button", { name: "Nosūtīt" }));
	expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	await act(async () => {});
	expect(toast.success).not.toHaveBeenCalled();
	unmount();
	await act(async () => jest.advanceTimersByTimeAsync(5000));
	expect(receipt).toHaveBeenCalledWith("site", "send-1", expect.anything());
	expect(toast.warning).toHaveBeenCalledWith(
		"WhatsApp darba uzdevums nosūtīts daļēji.",
		expect.objectContaining({
			description: expect.stringContaining("Nosūtīti 1 no 2 attēliem."),
		}),
	);
	const retry = jest.mocked(toast.warning).mock.calls[0][1]?.action as Action;
	await clickToastAction(retry);
	expect(send).toHaveBeenCalledTimes(2);
	expect(send.mock.calls[1][0].clientRequestId).toBe(
		send.mock.calls[0][0].clientRequestId,
	);
	expect(toast.success).toHaveBeenCalledWith(
		"Darba uzdevums nosūtīts WhatsApp.",
		expect.anything(),
	);
});

it("shows WhatsApp delivery history on the connected planning task", async () => {
	jest.mocked(getVisualPlanning).mockResolvedValue({
		...emptyIndex,
		plans: [
			{
				...indexedPlan,
				whatsAppSends: [
					{
						id: "send-1",
						planVersion: 2,
						recipient: "37120000000",
						message: "Pārbaudīt darbu",
						status: "sent",
						createdAt: "2026-10-20T09:00:00.000Z",
						completedAt: "2026-10-20T09:00:02.000Z",
						items: [
							{
								ordinal: 0,
								page: 1,
								section: null,
								status: "read",
								metaMessageId: "wamid.1",
								sentAt: "2026-10-20T09:00:02.000Z",
								deliveredAt: "2026-10-20T09:00:04.000Z",
								readAt: "2026-10-20T09:01:00.000Z",
								failedAt: null,
								failureReason: null,
							},
						],
					},
				],
			},
		],
	});
	render(
		<VisualPlanningPanel
			siteId="site"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	openPlanDetails(
		await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ }),
	);
	const summary = screen.getByText("WhatsApp sūtījumi").closest("summary");
	expect(summary).not.toBeNull();
	expect(summary?.parentElement).not.toHaveAttribute("open");
	fireEvent.click(summary as HTMLElement);
	expect(summary?.parentElement).toHaveAttribute("open");
	const history = screen.getByRole("region", {
		name: "WhatsApp sūtījumu vēsture",
	});
	expect(history).toHaveTextContent("+37120000000");
	expect(history).toHaveTextContent("Izlasīts");
	expect(history).toHaveTextContent("1/1 izlasīti · versija 2");
	expect(history).toHaveTextContent("Pārbaudīt darbu");
	expect(history).toHaveTextContent("PDF lapa 1 · Izlasīts");
});

it("prepares only the selected project section drawing with the saved task's zones", async () => {
	jest.mocked(getVisualPlanning).mockResolvedValue({
		...emptyIndex,
		sections: ["PA1.6", "PA1.7"],
		sectionDrawingCodes: ["PA1.6", "PA1.7"],
		plans: [
			{
				...indexedPlan,
				geometry: { ...indexedPlan.geometry, section: "PA1.6" },
			},
		],
	});
	render(
		<VisualPlanningPanel
			siteId="site"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	openPlanDetails(
		await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ }),
	);
	fireEvent.click(screen.getByRole("button", { name: "Nosūtīt uzdevumu" }));
	expect(
		await screen.findByRole("img", { name: "Sekcijas rasējums · PA1.6" }),
	).toBeInTheDocument();
	expect(screen.queryByRole("img", { name: /PA1.7/ })).not.toBeInTheDocument();
	expect(fetchSectionDrawing).toHaveBeenCalledTimes(1);
	expect(fetchSectionDrawing).toHaveBeenCalledWith(
		"site",
		"PA1.6",
		expect.any(AbortSignal),
	);
});

it("requires assigning a contact and blocks sending unsaved changes", async () => {
	jest
		.mocked(getVisualPlanning)
		.mockResolvedValue({ ...emptyIndex, plans: [indexedPlan] });
	render(
		<VisualPlanningPanel
			siteId="site"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	openPlanDetails(
		await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ }),
	);
	fireEvent.click(screen.getByRole("button", { name: "Nosūtīt uzdevumu" }));
	expect(await screen.findByRole("alert")).toHaveTextContent(
		"Izvēlieties uzdevumam kontaktu ar WhatsApp numuru.",
	);
	expect(screen.getByRole("button", { name: "Nosūtīt" })).toBeDisabled();
	expect(
		screen.queryByRole("textbox", { name: /numurs/ }),
	).not.toBeInTheDocument();
	fireEvent.click(screen.getByRole("button", { name: "Atcelt" }));
	fireEvent.change(screen.getByLabelText("Plānotais apjoms"), {
		target: { value: "25" },
	});
	expect(
		screen.getByRole("button", { name: "Nosūtīt uzdevumu" }),
	).toBeDisabled();
	expect(
		screen.queryByText("Pirms nosūtīšanas saglabājiet plānu."),
	).not.toBeInTheDocument();
	await waitFor(() =>
		expect(saveVisualPlanningItem).toHaveBeenCalledWith(
			expect.objectContaining({ id: plan.id, quantity: 25 }),
		),
	);
});

it("shows full history and filters the PDF cumulatively with the bottom slider", async () => {
	const pastPlan = {
		...indexedPlan,
		id: "33333333-3333-4333-8333-333333333333",
		startDate: "2026-10-01",
		endDate: "2026-10-05",
	};
	const laterPlan = {
		...indexedPlan,
		id: "44444444-4444-4444-8444-444444444444",
		work: "XPS",
		startDate: "2026-10-20",
		endDate: "2026-10-22",
	};
	jest.mocked(getVisualPlanning).mockResolvedValue({
		...emptyIndex,
		plans: [pastPlan, indexedPlan, laterPlan],
	});
	render(
		<VisualPlanningPanel
			siteId="22222222-2222-4222-8222-222222222222"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);

	await screen.findByRole("button", { name: /XPS.*20\.10\.2026/ });
	expect(screen.queryByText("4 / 10 m2 · 40%")).not.toBeInTheDocument();
	expect(
		screen.getByRole("button", { name: /XPS.*20\.10\.2026/ }),
	).toBeInTheDocument();
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Faktiskās zonas: 0",
	);
	const slider = screen.getByRole("slider", { name: "Plānošanas datums" });
	const day = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;
	expect(slider).toHaveAttribute("min", String(day("2026-10-01")));
	expect(slider).toHaveAttribute("max", String(day("2026-10-22")));
	expect(slider).toHaveValue(String(day("2026-10-22")));
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent("Fona plāni: 3");
	fireEvent.change(slider, { target: { value: day("2026-10-12") } });
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent("Fona plāni: 2");
	expect(
		screen.getByRole("button", { name: /XPS.*20\.10\.2026/ }),
	).toBeInTheDocument();
	fireEvent.click(screen.getByRole("button", { name: "Nākamā diena" }));
	expect(slider).toHaveValue(String(day("2026-10-13")));
	openPlanDetails(screen.getByRole("button", { name: /XPS.*20\.10\.2026/ }));
	expect(slider).toHaveValue(String(day("2026-10-20")));
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Plāna zonas: 1",
	);
	expect(screen.queryByText("Nedēļa")).not.toBeInTheDocument();
	expect(screen.queryByText("Mēnesis")).not.toBeInTheDocument();
	fireEvent.click(sidebarAddTask());
	expect(screen.getByLabelText("Sākuma datums")).toHaveValue("2026-10-11");
});

it("shows plans chronologically with progress bars", async () => {
	const laterPlan = {
		...indexedPlan,
		id: "55555555-5555-4555-8555-555555555555",
		work: "XPS",
		startDate: "2026-10-15",
		endDate: "2026-10-17",
		progress: { ...indexedPlan.progress, progressPercent: 50 },
	};
	jest.mocked(getVisualPlanning).mockResolvedValue({
		...emptyIndex,
		plans: [
			laterPlan,
			{
				...indexedPlan,
				progress: { ...indexedPlan.progress, progressPercent: 25 },
			},
		],
	});
	const { container } = render(
		<VisualPlanningPanel
			siteId="22222222-2222-4222-8222-222222222222"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	await screen.findByText("Darbu secība");
	const rows = await screen.findAllByRole("button", {
		name: /(?:Smilts|XPS).*2026/,
	});
	expect(rows[0]).toHaveTextContent("01");
	expect(rows[0]).toHaveTextContent("Smilts");
	expect(rows[0]).toHaveAccessibleName(/Fakts —/);
	expect(rows[1]).toHaveTextContent("02");
	expect(rows[1]).toHaveTextContent("XPS");
	expect(
		container.querySelector(`[data-plan-progress="${laterPlan.id}"]`),
	).toHaveStyle({ width: "50%" });
	expect(
		container.querySelector(`[data-plan-progress="${laterPlan.id}"]`),
	).toHaveClass("bg-yellow-500");
	expect(
		container.querySelector(`[data-plan-progress="${plan.id}"]`),
	).toHaveClass("bg-red-600");
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Fona krāsas: #16a34a,#eab308",
	);
	openPlanDetails(rows[1]);
	expect(
		screen.getByRole("complementary", { name: "Plāna detaļas" }),
	).toHaveAttribute("data-state", "open");
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Plāna krāsa: #eab308",
	);
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Fona krāsas: #16a34a",
	);
});

it("automatically saves finished polygon edits and m² without saving intermediate geometry or refetching", async () => {
	jest.mocked(getVisualPlanning).mockResolvedValue({
		...emptyIndex,
		plans: [
			{
				...indexedPlan,
				geometry: { ...plan.geometry, quantitySource: "area" },
			},
		],
	});
	const cache = new VisualClientCache("site");
	render(
		<VisualPlanningPanel
			siteId="site"
			drawing={drawing}
			resourceCache={cache}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	openPlanDetails(
		await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ }),
	);
	fireEvent.click(
		screen.getByRole("button", { name: "Sākt zonas rediģēšanu" }),
	);
	fireEvent.click(screen.getByRole("button", { name: "Uzzīmēt testu zonu" }));
	fireEvent.click(
		screen.getByRole("button", { name: "Laukuma priekšskatījums" }),
	);
	expect(saveVisualPlanningItem).not.toHaveBeenCalled();
	fireEvent.click(
		screen.getByRole("button", { name: "Beigt zonas rediģēšanu" }),
	);
	expect(cache.peekPlanning(drawing.id)?.plans[0]).toMatchObject({
		quantity: 42.56,
		geometry: { areas: expect.any(Array) },
	});
	expect(cache.peekPlanning(drawing.id)?.plans[0].geometry.areas).toHaveLength(
		2,
	);
	expect(
		screen.queryByRole("button", { name: "Saglabāt izmaiņas" }),
	).not.toBeInTheDocument();
	await waitFor(() => expect(saveVisualPlanningItem).toHaveBeenCalledTimes(1));
	expect(saveVisualPlanningItem).toHaveBeenCalledWith(
		expect.objectContaining({
			id: plan.id,
			version: 2,
			quantity: 42.56,
			geometry: expect.objectContaining({
				quantitySource: "area",
				areas: expect.arrayContaining([area]),
			}),
		}),
	);
	expect(getVisualPlanning).toHaveBeenCalledTimes(1);
});

it("does not write an unchanged field value", async () => {
	jest
		.mocked(getVisualPlanning)
		.mockResolvedValue({ ...emptyIndex, plans: [indexedPlan] });
	render(
		<VisualPlanningPanel
			siteId="site"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	openPlanDetails(
		await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ }),
	);
	fireEvent.change(screen.getByLabelText("Plānotais apjoms"), {
		target: { value: "10.0" },
	});
	expect(saveVisualPlanningItem).not.toHaveBeenCalled();
	expect(
		screen.queryByText(/serverī vēl nav apstiprināts/),
	).not.toBeInTheDocument();
});

it("shows cumulative actual progress and saves edits with optimistic versioning", async () => {
	jest
		.mocked(getVisualPlanning)
		.mockResolvedValueOnce({ ...emptyIndex, plans: [indexedPlan] })
		.mockResolvedValue({
			...emptyIndex,
			plans: [{ ...indexedPlan, quantity: 12, version: 3 }],
		});
	jest.mocked(saveVisualPlanningItem).mockResolvedValue({
		ok: true,
		plan: {
			...plan,
			quantity: 12,
			version: 3,
			progress: {
				...indexedPlan.progress,
				progressPercent: 100 / 3,
				variance: -8,
			},
		},
	});
	render(
		<VisualPlanningPanel
			siteId="22222222-2222-4222-8222-222222222222"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ });
	expect(screen.queryByText("4 / 10 m2 · 40%")).not.toBeInTheDocument();
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Plāna zonas: 0",
	);
	openPlanDetails(screen.getByRole("button", { name: /Smilts.*12\.10\.2026/ }));
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent(
		"Plāna zonas: 1",
	);
	fireEvent.change(screen.getByLabelText("Plānotais apjoms"), {
		target: { value: "12" },
	});
	expect(
		screen.queryByRole("button", { name: "Saglabāt izmaiņas" }),
	).not.toBeInTheDocument();
	await waitFor(() =>
		expect(saveVisualPlanningItem).toHaveBeenCalledWith(
			expect.objectContaining({
				id: plan.id,
				version: 2,
				quantity: 12,
			}),
		),
	);
});

it("archives and restores plans while keeping them available in the archive list", async () => {
	jest
		.mocked(getVisualPlanning)
		.mockResolvedValue({ ...emptyIndex, plans: [indexedPlan] });
	const view = render(
		<VisualPlanningPanel
			siteId="22222222-2222-4222-8222-222222222222"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ });
	openPlanDetails(screen.getByRole("button", { name: /Smilts.*12\.10\.2026/ }));
	fireEvent.click(screen.getByRole("button", { name: "Arhivēt" }));
	await waitFor(() =>
		expect(archiveVisualPlanningItem).toHaveBeenCalledWith({
			siteId: "22222222-2222-4222-8222-222222222222",
			id: plan.id,
			version: 2,
		}),
	);
	await waitFor(() =>
		expect(screen.getByRole("switch", { name: "Arhīvs" })).toBeEnabled(),
	);
	expect(screen.queryByRole("slider")).not.toBeInTheDocument();
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent("Fona plāni: 0");
	fireEvent.click(screen.getByRole("switch", { name: "Arhīvs" }));
	expect(
		screen.getByRole("slider", { name: "Plānošanas datums" }),
	).toBeInTheDocument();
	expect(screen.getByTestId("planning-pdf")).toHaveTextContent("Fona plāni: 1");
	openPlanDetails(screen.getByRole("button", { name: /Smilts.*Arhivēts/ }));
	fireEvent.click(screen.getByRole("button", { name: "Atjaunot plānu" }));
	await waitFor(() =>
		expect(restoreVisualPlanningItem).toHaveBeenCalledWith({
			siteId: "22222222-2222-4222-8222-222222222222",
			id: plan.id,
			version: 3,
		}),
	);
	view.unmount();
	expect(getVisualPlanning).toHaveBeenCalledTimes(1);
});

it("links an overlapping date range to the existing plan", async () => {
	jest.mocked(getVisualPlanning).mockResolvedValue({
		...emptyIndex,
		plans: [indexedPlan],
	});
	jest.mocked(saveVisualPlanningItem).mockResolvedValue({
		ok: false,
		code: "overlap",
		error: "Šis darbs jau ir ieplānots periodā, kas pārklājas.",
		conflict: plan,
	});
	render(
		<VisualPlanningPanel
			siteId="22222222-2222-4222-8222-222222222222"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={jest.fn()}
		/>,
	);
	await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ });
	openPlanDetails(screen.getByRole("button", { name: /Smilts.*12\.10\.2026/ }));
	fireEvent.change(screen.getByLabelText("Plānotais apjoms"), {
		target: { value: "11" },
	});
	expect(
		screen.queryByRole("button", { name: "Saglabāt izmaiņas" }),
	).not.toBeInTheDocument();
	expect(
		await screen.findByText(
			"Šis darbs jau ir ieplānots periodā, kas pārklājas.",
		),
	).toBeInTheDocument();
	fireEvent.click(screen.getByRole("button", { name: "Atvērt esošo plānu" }));
	expect(screen.getByLabelText("Plānotais apjoms")).toHaveValue(10);
});

it("saves locally immediately, keeps newer edits when the acknowledgement arrives, and never refetches after saving", async () => {
	jest
		.mocked(getVisualPlanning)
		.mockResolvedValue({ ...emptyIndex, plans: [indexedPlan] });
	let finish!: (
		value: Awaited<ReturnType<typeof saveVisualPlanningItem>>,
	) => void;
	jest.mocked(saveVisualPlanningItem).mockImplementationOnce(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	);
	const onDirtyChange = jest.fn();
	render(
		<VisualPlanningPanel
			siteId="22222222-2222-4222-8222-222222222222"
			drawing={drawing}
			sidebarOpen
			onDirtyChange={onDirtyChange}
		/>,
	);
	openPlanDetails(
		await screen.findByRole("button", { name: /Smilts.*12\.10\.2026/ }),
	);
	fireEvent.change(screen.getByLabelText("Plānotais apjoms"), {
		target: { value: "12" },
	});
	expect(
		screen.queryByRole("button", { name: "Saglabāt izmaiņas" }),
	).not.toBeInTheDocument();
	expect(onDirtyChange).toHaveBeenLastCalledWith(false);
	expect(
		screen.getByText(/serverī vēl nav apstiprināts: 1/),
	).toBeInTheDocument();
	expect(
		screen.getByRole("button", { name: "Nosūtīt uzdevumu" }),
	).toBeDisabled();
	expect(screen.getByLabelText("Plānotais apjoms")).toBeEnabled();
	await waitFor(() => expect(saveVisualPlanningItem).toHaveBeenCalledTimes(1));
	fireEvent.change(screen.getByLabelText("Plānotais apjoms"), {
		target: { value: "99" },
	});
	await waitFor(() => expect(saveVisualPlanningItem).toHaveBeenCalledTimes(1));
	await act(async () =>
		finish({ ok: true, plan: { ...indexedPlan, quantity: 12, version: 3 } }),
	);
	expect(screen.getByLabelText("Plānotais apjoms")).toHaveValue(99);
	expect(
		screen.queryByRole("button", { name: "Saglabāt izmaiņas" }),
	).not.toBeInTheDocument();
	await waitFor(() => expect(saveVisualPlanningItem).toHaveBeenCalledTimes(2));
	expect(saveVisualPlanningItem).toHaveBeenLastCalledWith(
		expect.objectContaining({ quantity: 99, version: 3 }),
	);
	expect(getVisualPlanning).toHaveBeenCalledTimes(1);
});

it("keeps a pending local save when changing floors and displays the cached task on return", async () => {
	const cache = new VisualClientCache("22222222-2222-4222-8222-222222222222");
	cache.rememberPlanning(drawing.id, { ...emptyIndex, plans: [indexedPlan] });
	const other = {
		...drawing,
		id: "other",
		state: { ...drawing.state, location: "2. stāvs" },
	};
	cache.rememberPlanning(other.id, { ...emptyIndex, location: "2. stāvs" });
	let finish!: (
		value: Awaited<ReturnType<typeof saveVisualPlanningItem>>,
	) => void;
	jest.mocked(saveVisualPlanningItem).mockImplementationOnce(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	);
	const props = {
		siteId: "22222222-2222-4222-8222-222222222222",
		sidebarOpen: true,
		onDirtyChange: jest.fn(),
		resourceCache: cache,
	};
	const view = render(
		<VisualPlanningPanel key={drawing.id} {...props} drawing={drawing} />,
	);
	openPlanDetails(screen.getByRole("button", { name: /Smilts.*12\.10\.2026/ }));
	fireEvent.change(screen.getByLabelText("Plānotais apjoms"), {
		target: { value: "12" },
	});
	expect(
		screen.queryByRole("button", { name: "Saglabāt izmaiņas" }),
	).not.toBeInTheDocument();
	view.rerender(
		<VisualPlanningPanel key={other.id} {...props} drawing={other} />,
	);
	expect(
		screen.getByText(/serverī vēl nav apstiprināts: 1/),
	).toBeInTheDocument();
	view.rerender(
		<VisualPlanningPanel key={drawing.id} {...props} drawing={drawing} />,
	);
	openPlanDetails(screen.getByRole("button", { name: /Smilts.*12\.10\.2026/ }));
	expect(screen.getByLabelText("Plānotais apjoms")).toHaveValue(12);
	expect(getVisualPlanning).not.toHaveBeenCalled();
	await waitFor(() => expect(saveVisualPlanningItem).toHaveBeenCalledTimes(1));
	await act(async () =>
		finish({ ok: true, plan: { ...indexedPlan, quantity: 12, version: 3 } }),
	);
	expect(
		screen.queryByText(/serverī vēl nav apstiprināts/),
	).not.toBeInTheDocument();
});
