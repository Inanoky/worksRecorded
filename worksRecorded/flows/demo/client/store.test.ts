/** @jest-environment node */
import { DEMO_SITE_ID } from "../constants";
import warehouseSample from "./warehouse-sample.json";

const values = new Map<string, string>();
let invoke: typeof import("./actions").invokeLocalAction;
let store: typeof import("./store");
beforeEach(async () => {
	jest.resetModules();
	values.clear();
	Object.assign(globalThis, {
		window: {
			location: new URL("http://localhost/demo"),
			addEventListener: jest.fn(),
		},
		localStorage: {
			getItem: (key: string) => values.get(key) ?? null,
			setItem: (key: string, value: string) => values.set(key, value),
			removeItem: (key: string) => values.delete(key),
		},
	});
	store = await import("./store");
	invoke = (await import("./actions")).invokeLocalAction;
});

it("adds window work to the original budget just once and preserves imported budgets", async () => {
	const { total } = await import("./offer");
	const { windowTotal } = await import("../windows");
	const current = () => store.getData().snapshot.forma2.data;
	const windows = () =>
		current().resultRows.filter(
			(r: { categoryCode: string }) => r.categoryCode === "5",
		);
	const amount = (rows: { plannedTotalCost: number }[]) =>
		rows.reduce((s, r) => s + Math.round(r.plannedTotalCost * 100), 0);
	expect(current().document.positionCount).toBe(25);
	expect(amount(current().resultRows)).toBe(total);
	expect(amount(windows())).toBe(windowTotal);
	expect(windows()).toHaveLength(9);
	expect(windows()[0]).toMatchObject({
		code: "5.1",
		categoryName: "Logu montāža",
		actualTotalCost: 0,
	});
	store.saveLocal((draft) => {
		draft.snapshot.forma2.data.clientCosts.positions[0].name = "Saglabāts";
	});
	store.restoreData();
	expect(windows()).toHaveLength(9);
	expect(current().resultRows[0].name).toBe("Saglabāts");
	store.saveLocal((draft) => {
		const b = draft.snapshot.forma2.data;
		b.document.id = "custom";
		b.clientCosts.positions = b.clientCosts.positions.slice(0, 1);
	});
	jest.resetModules();
	store = await import("./store");
	store.restoreData();
	expect(current().document.id).toBe("custom");
	expect(windows()).toHaveLength(0);
});

it("shares the fictional records between both original diary configurations", () => {
	const bis = store.getDiarySnapshot(true);
	const diary = store.getDiarySnapshot(false);
	expect(bis.diary).toBe(diary.diary);
	expect(bis.config.otherSettings.fimaCollaboration).toBe(true);
	expect(diary.config.otherSettings.fimaCollaboration).toBe(false);
	expect(diary.config.otherSettings.inlineDiaryPhotos).toBe(false);
	expect(diary.config.Works.DisplayName).toBe("Darbi");
	expect(diary.config.Location.DisplayName).toBe("Lokācija");
	const recordHours = store
		.getData()
		.snapshot.diary.rows.reduce(
			(total: number, row: Record<string, unknown>) =>
				total + Number(row.WorkersInvolved) * Number(row.TimeInvolved),
			0,
		);
	expect(recordHours).toBeGreaterThan(0);
	expect(
		store.getTimeRows().reduce((sum, row) => sum + row.timeWorked, 0),
	).toBe(recordHours);
	const dailyCounts = new Map<string, number>();
	for (const row of diary.diary.rows) {
		const day = row.Date.toISOString().slice(0, 10);
		dailyCounts.set(day, (dailyCounts.get(day) ?? 0) + 1);
	}
	expect(dailyCounts.size).toBe(13);
	expect([...dailyCounts.values()].every((count) => count >= 10)).toBe(true);
});

it("persists record edits locally and recalculates matching Forma 2 costs", async () => {
	const row = store.getData().snapshot.diary.rows[0];
	const previous = store
		.getData()
		.snapshot.forma2.data.resultRows.find(
			(position: any) => position.name === row.Works,
		).actualWorkCost;
	await invoke("", "saveDefaultConstructionDiaryEdits", [
		{
			siteId: DEMO_SITE_ID,
			updates: [{ id: row.id, fields: { TimeInvolved: "5" } }],
			creates: [],
		},
	]);
	expect(store.getData().snapshot.diary.rows[0].TimeInvolved).toBe("5");
	expect(
		store
			.getData()
			.snapshot.forma2.data.resultRows.find(
				(position: any) => position.name === row.Works,
			).actualWorkCost,
	).toBe(previous + 50);
	const persisted = JSON.parse([...values.values()][0]);
	expect(persisted.snapshot.diary.rows[0].TimeInvolved).toBe("5");
});

it("copies photo ownership independently and removes only the deleted record attachment", async () => {
	const row = store.getData().snapshot.diary.rows[0];
	const original = store
		.getData()
		.photos.find((photo) => photo.diaryRecordId === row.id)!;
	const copy = await invoke("", "copySiteDiaryRecordToDate", [
		row.id,
		"2026-11-10",
	]);
	const copied = store
		.getData()
		.photos.find((photo) => photo.diaryRecordId === copy.id)!;
	expect(copied.id).not.toBe(original.id);
	await invoke("", "deletePhotoById", [copied.id]);
	expect(
		store.getData().snapshot.diary.rows.find((item: any) => item.id === copy.id)
			.Photos,
	).toEqual([]);
	expect(
		store.getData().snapshot.diary.rows.find((item: any) => item.id === row.id)
			.Photos,
	).toEqual(row.Photos);
});

it("saves polygon geometry through the original validator without any network", async () => {
	const item = store.getData().snapshot.drawings[0];
	const mark = item.drawing.state.marks[0];
	const polygon = mark.polygon.map((point: any) => ({
		...point,
		x: point.x + 0.001,
	}));
	const result = await invoke("", "saveVisualPolygonPatch", [
		DEMO_SITE_ID,
		item.drawing.id,
		{
			markId: mark.id,
			mutationId: crypto.randomUUID(),
			expectedPolygon: mark.polygon,
			polygon,
		},
	]);
	expect(result.ok).toBe(true);
	expect(
		store
			.getData()
			.snapshot.drawings[0].drawing.state.marks.find(
				(item: any) => item.id === mark.id,
			).polygon,
	).toEqual(polygon);
});

it("saves and archives the existing planning task locally", async () => {
	const item = store.getData().snapshot.drawings[0];
	const source = item.planning.plans[0];
	const input = {
		siteId: DEMO_SITE_ID,
		id: source.id,
		version: source.version,
		drawingId: item.drawing.id,
		work: source.work,
		location: source.location,
		unit: source.unit,
		quantity: 77,
		startDate: source.startDate,
		endDate: source.endDate,
		contactId: null,
		geometry: source.geometry,
	};
	const result = await invoke("", "saveVisualPlanningItem", [input]);
	expect(result.plan.quantity).toBe(77);
	const archived = await invoke("", "archiveVisualPlanningItem", [
		{ siteId: DEMO_SITE_ID, id: source.id },
	]);
	expect(archived.plan.archivedAt).toBeTruthy();
});

it("answers project reads locally and rejects external service calls without fetching", async () => {
	const fetch = jest.fn();
	Object.assign(globalThis, { fetch });
	const response = await store.localFetch(`/api/sites/${DEMO_SITE_ID}/visual`);
	const index = await response.json();
	expect(index.drawings).toHaveLength(3);
	expect(index.locations[0]).toBe("4. stāvs");
	expect(index.drawings[0]).toMatchObject({
		location: "4. stāvs",
		name: "BK-04 · 4. stāva pārseguma plāns.pdf",
	});
	const drawingId = index.drawings[0].id;
	const drawing = await (
		await store.localFetch(`/api/sites/${DEMO_SITE_ID}/visual/${drawingId}`)
	).json();
	expect(drawing.state).toMatchObject({ pageScales: { "1": 100 }, marks: [] });
	await expect(
		invoke("", "sendSiteDiaryRecordToBis", ["record"]),
	).rejects.toThrow("Ieraksts nav atrasts.");
	const remote = await store.localFetch("/api/sites/another-project/visual");
	expect(remote.status).toBe(501);
	expect(fetch).not.toHaveBeenCalled();
});

it("adds the fourth-floor drawing to saved demo data without resetting edits", () => {
	store.saveLocal((draft) => {
		const drawingId = draft.snapshot.index.drawings.shift().id;
		draft.snapshot.index.locations.shift();
		draft.snapshot.drawings.pop();
		draft.documents = draft.documents.filter((item) => item.id !== drawingId);
		draft.snapshot.diary.rows[0].Comments = "Saglabāta piezīme";
	});
	store.restoreData();
	const restored = store.getData();
	expect(restored.snapshot.diary.rows[0].Comments).toBe("Saglabāta piezīme");
	expect(restored.snapshot.index.drawings[0].location).toBe("4. stāvs");
	expect(restored.snapshot.drawings).toHaveLength(3);
});

it("keeps a sent BIS record linked only to the selected case and round", async () => {
	const { demoBisAvailable } = await import("./bis");
	const scope = "production:301:401";
	const row = store.getDiarySnapshot(false).diary.rows[0];
	const fetch = jest
		.fn()
		.mockResolvedValueOnce(Response.json({ enabled: true, scope }))
		.mockResolvedValueOnce(
			Response.json({
				bisId: "750",
				response: { data: { attributes: { status: "draft" } } },
			}),
		);
	Object.assign(globalThis, { fetch });
	await demoBisAvailable(new AbortController().signal);
	await invoke("", "sendSiteDiaryRecordToBis", [
		row.id,
		{ amount: 12, measurement: "12" },
	]);
	expect(fetch.mock.calls[1][1].headers["x-ozolu-bis-scope"]).toBe(scope);
	expect(store.getDiarySnapshot(false, scope).diary.rows[0]).toMatchObject({
		BISId: "750",
		bisStatus: "draft",
	});
	expect(
		store.getDiarySnapshot(false, "production:301:402").diary.rows[0].BISId,
	).toBeNull();
	expect(store.getDiarySnapshot(true).diary.rows[0].BISId).toBeNull();
	expect(await invoke("", "getSiteDiaryRecordBisUrl", [row.id])).toBe(
		"https://bis.gov.lv/bisp/lv/portal/logbooks/performed_works/750/edit",
	);
});

it("returns both pages of gallery photos in the format the gallery expects", async () => {
	const endpoint = `/api/sites/${DEMO_SITE_ID}/photos`;
	const first = await (await store.localFetch(`${endpoint}?page=1`)).json();
	const second = await (await store.localFetch(`${endpoint}?page=2`)).json();
	const photos = [...first.photos, ...second.photos];

	expect(first.photos).toHaveLength(30);
	expect(second.photos.length).toBeGreaterThan(0);
	expect(first.totalCount).toBe(store.getData().photos.length);
	expect(second.totalCount).toBe(first.totalCount);
	expect(new Set(photos.map((photo) => photo.id)).size).toBe(first.totalCount);
	const dates = photos.map((photo) => photo.Date);
	expect(dates).toEqual([...dates].sort().reverse());
});

it("loads the same dated photos into the day dialog as the gallery", async () => {
	const range = {
		siteId: DEMO_SITE_ID,
		startISO: "2026-11-20T00:00:00Z",
		endISO: "2026-11-21T00:00:00Z",
	};
	const day = await invoke("", "getPhotosByDate", [range]);
	const gallery = await (
		await store.localFetch(`/api/sites/${DEMO_SITE_ID}/photos`)
	).json();
	expect(day.photos).toHaveLength(4);
	expect(day.audioRecords).toHaveLength(10);
	expect(day.audioRecords[0]).toMatchObject({
		createdBy: "Jānis Ozols",
		originalAudioUrl: expect.stringMatching(/^\/demo\/voice\/[0-9a-f-]+\.mp3$/),
	});
	expect(day.photos.map((photo: { id: string }) => photo.id).sort()).toEqual(
		gallery.photos
			.filter((photo: { Date: string }) => photo.Date.startsWith("2026-11-20"))
			.map((photo: { id: string }) => photo.id)
			.sort(),
	);
	expect(
		await invoke("", "getPhotosByDate", [{ ...range, siteId: "other" }]),
	).toEqual({ photos: [], audioRecords: [] });
});

it("uses the same work position and labor cost in the diary and Forma 2", async () => {
	const { createDefaultConstructionRecordCostCalculator } = await import(
		"@/flows/default-construction/lib/site-diary-productivity-settings"
	);
	const check = () => {
		const { config, diary } = store.getDiarySnapshot(false);
		const calculateCost = createDefaultConstructionRecordCostCalculator(config);
		const codes = store.getWorkPositionCodes(store.getData());
		const { sources, allocations, positions } =
			store.getData().snapshot.forma2.data.clientCosts;
		for (const row of diary.rows) {
			expect(calculateCost(row).actualCost).toBeCloseTo(
				sources.find((source: { id: string }) => source.id === row.id)
					.actualCost,
			);
			const allocation = allocations.find(
				(entry: { sourceId: string }) => entry.sourceId === row.id,
			);
			expect(codes.get(row.id)).toBe(
				positions.find(
					(position: { id: string }) => position.id === allocation.positionId,
				).code,
			);
		}
	};
	check();
	const id = store.getDiarySnapshot(false).diary.rows[0].id;
	store.saveLocal((draft) => {
		draft.snapshot.diary.rows.find(
			(row: { id: string }) => row.id === id,
		).TimeInvolved = 2.5;
	});
	check();
});

it("uses the same material record in the warehouse and Forma 2", async () => {
	const { warehouseRows, warehouseTableActions } = await import("./warehouse");
	const material = warehouseRows().find(
		(row) => row.forma2PositionId && row.cost !== null,
	);
	if (!material?.forma2PositionId || material.cost === null)
		throw new Error("Missing warehouse sample");
	const getPosition = () =>
		store
			.getData()
			.snapshot.forma2.data.resultRows.find(
				(position: { id: string }) => position.id === material.forma2PositionId,
			);
	const previous = getPosition().actualMaterialCost;
	await warehouseTableActions.updateMaterialDetails(
		material.id,
		{
			cost: material.cost + 10,
		},
		undefined,
	);
	expect(getPosition().actualMaterialCost).toBe(previous + 10);
	const deliveryDate = new Date("2026-11-20T12:00:00.000Z");
	await warehouseTableActions.updateMaterialDate(material.id, deliveryDate);
	expect(warehouseRows().find((row) => row.id === material.id)).toMatchObject({
		materialDate: deliveryDate,
		invoiceDate: material.invoiceDate,
	});
	await invoke("", "saveDefaultConstructionForma2Allocations", [
		{
			siteId: DEMO_SITE_ID,
			allocations: [
				{
					sourceType: "material",
					sourceId: material.id,
					positionId: null,
					method: "manual",
				},
			],
		},
	]);
	expect(
		warehouseRows().find((row) => row.id === material.id)?.forma2PositionId,
	).toBeNull();
	expect(getPosition().actualMaterialCost).toBe(previous - material.cost);
});

it("keeps warehouse BIS configuration and receipt status with the selected scope", async () => {
	const { warehouseRows, warehouseBisTableActions } = await import(
		"./warehouse"
	);
	const row = warehouseRows()[0];
	const scope = "production:301:401";
	const actions = warehouseBisTableActions(scope);
	const fetch = jest
		.fn()
		.mockResolvedValueOnce(
			Response.json({ data: { id: "880", attributes: { status: "draft" } } }),
		);
	Object.assign(globalThis, { fetch });
	await actions.updateMaterialConfiguration(row.id, {
		categoryId: "10",
		categoryName: "Betons",
		measurementUnitId: "12",
		measurementUnit: "m3",
	});
	await actions.sendToBis(
		DEMO_SITE_ID,
		row.id,
		2,
		"10",
		row.sourcePhoto ?? undefined,
		"Betons",
		new Date("2026-11-20T10:00:00Z"),
	);
	expect(fetch).toHaveBeenCalledWith(
		"/api/demo/bis/warehouse",
		expect.objectContaining({
			headers: expect.objectContaining({ "x-ozolu-bis-scope": scope }),
		}),
	);
	expect(warehouseRows(store.getData(), scope)[0]).toMatchObject({
		BISId: "880",
		bisStatus: "draft",
		categoryId: "10",
	});
	expect(warehouseRows(store.getData(), "production:301:402")[0]).toMatchObject(
		{ BISId: null, categoryId: null },
	);
});

it("imports the provided sample once and keeps its invoice group together", async () => {
	const { warehouseRows } = await import("./warehouse");
	const { groupWarehouseInvoiceRows } = await import(
		"@/lib/bis/warehouse-invoice-client"
	);
	const endpoint = "/api/warehouse/invoices/import";
	const runImport = async (receipt: string) =>
		(
			await store.localFetch(endpoint, {
				method: "POST",
				body: JSON.stringify({ receipt }),
			})
		).json();
	const before = warehouseRows().length;
	expect(await runImport("another-document")).toMatchObject({ ok: false });
	expect(await runImport(warehouseSample.sha256)).toEqual({
		ok: true,
		count: 3,
		duplicate: false,
	});
	expect(await runImport(warehouseSample.sha256)).toEqual({
		ok: true,
		count: 3,
		duplicate: true,
	});
	const rows = warehouseRows();
	expect(rows).toHaveLength(before + 3);
	expect(
		groupWarehouseInvoiceRows(rows).find(
			(invoice) => invoice.invoiceNumber === warehouseSample.invoiceNumber,
		),
	).toMatchObject({ itemCount: 3, totalCost: 170.6 });
});

it("links local acts to the project diary and persists reviews and comparison acts without BIS", async () => {
	const get = async () =>
		(await invoke("fima-acts", "getFimaActsForSite", [
			DEMO_SITE_ID,
		])) as import("@/lib/fima/act-register").FimaActsData;
	const { rows, choices } = await get();
	expect(rows).toHaveLength(3);
	expect(
		rows.every(
			(r) =>
				r.local &&
				r.records.length &&
				r.records.every(
					(rec) =>
						typeof rec.Date === "string" &&
						store
							.getData()
							.snapshot.diary.rows.some((d: { id: string }) => d.id === rec.id),
				),
		),
	).toBe(true);
	const ref = {
		siteId: DEMO_SITE_ID,
		collection: rows[0].collection,
		id: rows[0].id,
	};
	const save = (change: object) =>
		invoke("fima-acts", "saveFimaActSettings", [{ ...ref, ...change }]);
	const comment = {
		kind: "comment",
		text: "Pārbaudīt apjomus",
		requestId: "comment",
		expectedRevision: 0,
	};
	await save(comment);
	await save(comment);
	await expect(save({ ...comment, requestId: "other" })).rejects.toThrow(
		"mainīts",
	);
	await save({
		kind: "examples",
		examples: [choices[1]],
		requestId: "samples",
		expectedRevision: 1,
	});
	await save({
		kind: "status",
		status: "approved",
		requestId: "approve",
		expectedRevision: 2,
	});
	expect((await get()).rows[0].examples).toHaveLength(1);
	jest.resetModules();
	const reloaded = await import("./store");
	reloaded.restoreData();
	const row = (await import("./acts")).ozoluActs(reloaded.getData()).rows[0];
	expect(row.setting.history.map((item) => item.kind)).toEqual([
		"comment",
		"examples",
		"status",
	]);
	expect(row.setting.status).toEqual("approved");
	expect(row.examples[0].id).toBe(choices[1].id);
});
