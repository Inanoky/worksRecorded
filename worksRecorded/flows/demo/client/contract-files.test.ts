/** @jest-environment node */
import "fake-indexeddb/auto";
import { contractFiles, revisions } from "./contract-files";
import { money, total } from "./offer";
import { salesArchive, salesUploads } from "./sales-archive";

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
