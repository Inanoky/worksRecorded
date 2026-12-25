/** @jest-environment node */
import "fake-indexeddb/auto";
import { contractFiles } from "./contract-files";
import { money, total } from "./offer";

test("the folder persists the documents, keeps duplicates separate and seeds samples only once", async () => {
	const initial = await contractFiles();
	expect(initial).toHaveLength(2);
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
