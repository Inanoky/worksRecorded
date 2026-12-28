/** @jest-environment node */
import "fake-indexeddb/auto";
import { contractFiles, documentLibrary, revisions } from "./contract-files";
import { drawingVersions, windowRevisions } from "./drawing-versions";
import { money, total } from "./offer";
import { salesArchive, salesUploads } from "./sales-archive";

test("drawing revisions are append-only and saved independently of other sheets and the document library", async () => {
	const id = "AR-05";
	const file = {
		date: "2026-11-09",
		name: "Rasējums.pdf",
		blob: new Blob(["%PDF-1.6"]),
	};
	await expect(
		drawingVersions(id, {
			expected: 0,
			revision: { ...file, blob: new Blob(["invalid"]) },
		}),
	).rejects.toThrow("PDF");
	await drawingVersions(id, { expected: 0, revision: file });
	await expect(
		drawingVersions(id, { expected: 0, revision: file }),
	).rejects.toThrow("citā cilnē");
	await drawingVersions(id, { expected: 1, revision: windowRevisions[0] });
	const saved = await drawingVersions(id);
	expect(saved).toHaveLength(2);
	expect(saved[1]).toEqual(windowRevisions[0]);
	expect("blob" in saved[0] && (await saved[0].blob.text())).toBe("%PDF-1.6");
	expect(await drawingVersions("AR-01")).toEqual([]);
});

test("the folder persists the documents, keeps duplicates separate and seeds samples only once", async () => {
	const initial = await contractFiles();
	expect(initial).toHaveLength(2);
	for (const doc of initial)
		expect(await doc.blob.text()).not.toMatch(/paraug|demo|testa/i);
	expect(
		await initial.find((file) => file.id === "contract")?.blob.text(),
	).toContain(money(total));
	const first = new File(["one"], "pielikums.pdf");
	const second = new File(["two"], "pielikums.pdf");
	await contractFiles({ add: [first, second] });
	const files = await contractFiles();
	const uploaded = files.filter((f) => f.name === first.name);
	expect(uploaded).toHaveLength(2);
	expect(
		(await Promise.all(uploaded.map((f) => f.blob.text()))).sort(),
	).toEqual(["one", "two"]);
	const remaining = await contractFiles({ remove: uploaded[0].id });
	expect(remaining).toHaveLength(3);
	expect(remaining.some((f) => f.id === uploaded[1].id)).toBe(true);
	for (const file of remaining) await contractFiles({ remove: file.id });
	expect(await contractFiles()).toEqual([]);
});

test("each revision owns its signed files and restore creates a new revision", async () => {
	const [first] = await contractFiles({ add: [new File(["one"], "a.txt")] });
	const id = first.id;
	await contractFiles({ id, version: 1, next: new File(["two"], "b.txt") });
	await expect(
		contractFiles({ id, version: 1, next: new File(["stale"], "c.txt") }),
	).rejects.toThrow("mainījies");
	await expect(
		contractFiles({ id, version: 1, signed: new File(["bad"], "a.exe") }),
	).rejects.toThrow("EDOC");
	await contractFiles({
		id,
		version: 1,
		signed: new File(["signed"], "a.edoc"),
	});
	await contractFiles({ id, version: 2, restore: 1 });
	const stored = (await contractFiles()).find((d) => d.id === id);
	if (!stored) throw Error("Missing contract");
	const [one, two, three] = revisions(stored);
	expect(await one.signed?.[0].blob.text()).toBe("signed");
	expect(await two.blob.text()).toBe("two");
	expect(await three.blob.text()).toBe("one");
	expect(three.restoredFrom).toBe(1);
	expect(two.signed).toBeUndefined();
	expect(three.signed).toBeUndefined();
});

test("stored EML, MSG and request documents retain their bytes independently from contracts", async () => {
	const mail = salesUploads(
		[
			new File(["Subject: Offer"], "original.eml"),
			new File(["outlook"], "reply.MSG"),
		],
		true,
	);
	const docs = salesUploads([new File(["spec"], "apjomi.xlsx")], false);
	expect(() => salesUploads([new File(["not mail"], "a.txt")], true)).toThrow(
		"EML",
	);
	expect(() => salesUploads([new File([], "empty.pdf")], false)).toThrow(
		"saturu",
	);
	await salesArchive({ add: [...mail, ...docs] });
	const stored = await salesArchive();
	expect(stored).toHaveLength(3);
	const file = stored.find((item) => item.id === mail[0].id)?.files[0];
	if (!file || !("blob" in file)) throw Error("missing original email");
	expect(await file.blob.text()).toEqual("Subject: Offer");
	await salesArchive({ remove: mail[0].id });
	expect(await salesArchive()).toHaveLength(2);
	expect(
		(await contractFiles()).some((item) => item.name === "apjomi.xlsx"),
	).toBe(false);
});

test("folders survive reloads, prevent destructive deletion and keep file history on moves", async () => {
	const root = (await documentLibrary({ createFolder: "Līgumi" })).find(
		(f) => f.name === "Līgumi",
	);
	if (!root) throw Error("Missing folder");
	const nested = (
		await documentLibrary({
			createFolder: "Aktuālās versijas",
			folderId: root.id,
		})
	).find((f) => f.folderId === root.id);
	if (!nested) throw Error("Missing child");
	await expect(documentLibrary({ createFolder: "  līgumi  " })).rejects.toThrow(
		"pastāv",
	);
	await expect(documentLibrary({ remove: root.id })).rejects.toThrow(
		"iztukšojiet",
	);
	const file = (
		await contractFiles({
			add: [new File(["first"], "A.pdf")],
			folderId: nested.id,
		})
	).find((f) => f.folderId === nested.id);
	if (!file) throw Error("File not in folder");
	await contractFiles({
		id: file.id,
		version: 1,
		next: new File(["new"], "B.pdf"),
	});
	await contractFiles({
		id: file.id,
		version: 2,
		signed: new File(["signed"], "B.edoc"),
	});
	await contractFiles({ id: file.id, version: 2, restore: 1 });
	expect((await contractFiles()).find((f) => f.id === file.id)?.folderId).toBe(
		nested.id,
	);
	await expect(documentLibrary({ remove: nested.id })).rejects.toThrow(
		"iztukšojiet",
	);
	await documentLibrary({ move: file.id });
	const moved = (await contractFiles()).find((f) => f.id === file.id);
	expect(moved?.folderId).toBeUndefined();
	expect(await moved?.history?.[1].signed?.[0].blob.text()).toBe("signed");
	await documentLibrary({ remove: nested.id });
	await expect(
		documentLibrary({ move: file.id, folderId: nested.id }),
	).rejects.toThrow("nav atrasta");
	await documentLibrary({ remove: root.id });
});
