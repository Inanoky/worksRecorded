import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { clientWeek, emptyClientWeeklyContent } from "./client-weekly-report";
import { SbStommeReports } from "./SbStommeReports";

const week = clientWeek("2026-12-14");
const english = {
	...emptyClientWeeklyContent(),
	days: ["Installed 3 columns", "", "", "", "", "", ""],
};
const data = {
	projectName: "Barkaby",
	week,
	draft: { revision: 1, english, swedish: null, photoKeys: [] },
	generated: english,
	canSave: true,
	photos: ["one", "two", "three"].map((key) => ({
		key,
		url: `https://files.ufs.sh/f/${key}`,
		date: week.start,
		label: key,
		sources:
			key === "one"
				? [
						{
							kind: "work",
							reference: "WR-000101",
							positionCode: "1.1",
							date: week.start,
							label: "Install columns",
						},
					]
				: [],
	})),
};
const mockFetch = jest.fn();
const originalFetch = global.fetch;

jest.mock("next/image", () => ({
	__esModule: true,
	default: ({ alt }: { alt: string }) => <span>{alt}</span>,
}));

function json(value: unknown) {
	return { ok: true, json: async () => value };
}

beforeEach(() => {
	global.fetch = mockFetch;
	mockFetch.mockReset();
	Object.defineProperty(URL, "createObjectURL", {
		configurable: true,
		value: jest.fn(() => "blob:weekly-report"),
	});
	Object.defineProperty(URL, "revokeObjectURL", {
		configurable: true,
		value: jest.fn(),
	});
});

afterEach(() => {
	global.fetch = originalFetch;
});

it("keeps the existing Excel builder and opens a separate client draft with editable Swedish translation, photo selection and PDF preview", async () => {
	mockFetch.mockResolvedValueOnce(json(data));
	render(
		<SbStommeReports
			siteId="project"
			projectName="Barkaby"
			initialMonth="2026-12"
			initialWeek={week.start}
			people={[]}
		/>,
	);
	expect(screen.getByRole("button", { name: "Eksportēt Excel" })).toBeVisible();
	expect(mockFetch).not.toHaveBeenCalled();
	fireEvent.mouseDown(screen.getByRole("tab", { name: "Klienta PDF" }));
	expect(
		await screen.findByDisplayValue("Installed 3 columns"),
	).toBeInTheDocument();
	expect(
		screen.getByText("2026. gada 51. nedēļa · 2026-12-14 – 2026-12-20"),
	).toBeVisible();
	expect(screen.getByText("Darbs · 1.1 · WR-000101")).toBeVisible();
	fireEvent.change(screen.getByLabelText("Neatbilstības"), {
		target: { value: "Cracked surface" },
	});
	fireEvent.click(screen.getByRole("radio", { name: "Zviedru" }));
	mockFetch.mockResolvedValueOnce(
		json({
			content: {
				...english,
				days: ["Monterat 3 pelare", "", "", "", "", "", ""],
				deviations: "Sprucken yta",
			},
			sourceFingerprint: "a".repeat(64),
		}),
	);
	fireEvent.click(screen.getByRole("button", { name: "Tulkot zviedriski" }));
	expect(
		await screen.findByDisplayValue("Monterat 3 pelare"),
	).toBeInTheDocument();
	fireEvent.change(screen.getByLabelText("Neatbilstības"), {
		target: { value: "Åtgärda sprucken yta" },
	});
	fireEvent.mouseDown(screen.getByRole("tab", { name: "Iekšējās Excel" }));
	fireEvent.mouseDown(screen.getByRole("tab", { name: "Klienta PDF" }));
	expect(screen.getByLabelText("Neatbilstības")).toHaveValue(
		"Åtgärda sprucken yta",
	);
	expect(mockFetch).toHaveBeenCalledTimes(2);
	fireEvent.click(screen.getByRole("button", { name: "Izvēlēties foto one" }));
	fireEvent.click(screen.getByRole("button", { name: "Izvēlēties foto two" }));
	expect(
		screen.getByRole("button", { name: "Izvēlēties foto three" }),
	).toBeDisabled();
	mockFetch.mockResolvedValueOnce(json({ revision: 2 }));
	fireEvent.click(screen.getByRole("button", { name: "Saglabāt melnrakstu" }));
	await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(3));
	expect(
		await screen.findByText("Nedēļas melnraksts saglabāts."),
	).toBeInTheDocument();
	const save = JSON.parse(mockFetch.mock.calls[2][1].body);
	expect(save.english.deviations).toBe("Cracked surface");
	expect(save.swedish.content.deviations).toBe("Åtgärda sprucken yta");
	expect(save.photoKeys).toEqual(["one", "two"]);
	mockFetch.mockResolvedValueOnce({
		ok: true,
		blob: async () => new Blob(),
		headers: { get: () => null },
	});
	fireEvent.click(screen.getByRole("button", { name: "Sagatavot PDF" }));
	expect(await screen.findByTitle("PDF priekšskatījums")).toBeInTheDocument();
	expect(
		screen.getByRole("link", { name: "Lejupielādēt PDF" }),
	).toHaveAttribute(
		"download",
		"barkaby-veckorapport-2026-W51-2026-12-14_2026-12-20-sv.pdf",
	);
	const exportData = JSON.parse(mockFetch.mock.calls[3][1].body);
	expect(exportData).toMatchObject({
		language: "sv",
		photoKeys: ["one", "two"],
		content: { deviations: "Åtgärda sprucken yta" },
	});
});

it("prepares a fresh mixed-language diary source and lets the manager correct an overflowing PDF", async () => {
	const fromDiary = {
		...english,
		days: ["Iemontētas 3 kolonnas", "", "", "", "", "", ""],
	};
	const swedish = {
		...english,
		days: ["Monterat 3 pelare", "", "", "", "", "", ""],
	};
	mockFetch
		.mockResolvedValueOnce(
			json({
				...data,
				draft: { ...data.draft, revision: 0, english: fromDiary },
				generated: fromDiary,
			}),
		)
		.mockResolvedValueOnce(
			json({ content: english, sourceFingerprint: "a".repeat(64) }),
		)
		.mockResolvedValueOnce(
			json({ content: swedish, sourceFingerprint: "b".repeat(64) }),
		)
		.mockResolvedValueOnce({
			ok: false,
			json: async () => ({
				error:
					"Saturs neietilpst vienā A4 lapā. Saīsiniet tekstu vai noņemiet foto.",
			}),
		});
	render(
		<SbStommeReports
			siteId="project"
			projectName="Barkaby"
			initialMonth="2026-12"
			initialWeek={week.start}
			people={[]}
		/>,
	);
	fireEvent.mouseDown(screen.getByRole("tab", { name: "Klienta PDF" }));
	expect(
		await screen.findByDisplayValue("Iemontētas 3 kolonnas"),
	).toBeInTheDocument();
	fireEvent.click(screen.getByRole("radio", { name: "Zviedru" }));
	fireEvent.click(screen.getByRole("button", { name: "Sagatavot PDF" }));
	expect(await screen.findByRole("alert")).toHaveTextContent(
		"Saturs neietilpst vienā A4 lapā.",
	);
	expect(JSON.parse(mockFetch.mock.calls[1][1].body)).toMatchObject({
		language: "en",
		content: fromDiary,
	});
	expect(JSON.parse(mockFetch.mock.calls[2][1].body)).toMatchObject({
		language: "sv",
		content: english,
	});
	expect(JSON.parse(mockFetch.mock.calls[3][1].body)).toMatchObject({
		language: "sv",
		content: swedish,
	});
	expect(screen.getByDisplayValue("Monterat 3 pelare")).toBeEnabled();
	expect(screen.getByRole("button", { name: "Sagatavot PDF" })).toBeEnabled();
	expect(
		screen.queryByRole("link", { name: "Lejupielādēt PDF" }),
	).not.toBeInTheDocument();
});
