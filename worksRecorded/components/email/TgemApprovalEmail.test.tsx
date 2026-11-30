import { renderToStaticMarkup } from "react-dom/server";
import { TgemApprovalEmail } from "./TgemApprovalEmail";

describe("TGEM approval email design", () => {
	it("renders a Latvian TGEM email with one clear document action and no document data", () => {
		const html = renderToStaticMarkup(
			TgemApprovalEmail({
				reference: "abcd1234",
				documentUrl:
					"https://www.worksrecorded.com/dashboard/invoices?invoice=case-1&view=approval",
			}),
		);
		expect(html).toContain('lang="lv"');
		expect(html).toContain("Jūsu apstiprinājums ir nepieciešams");
		expect(html).toContain("TGEM");
		expect(html).toContain("abcd1234");
		expect(html).toContain("Atvērt dokumentu");
		expect(html).toContain("invoice=case-1&amp;view=approval");
		expect(html).toContain('role="presentation"');
		expect(html).not.toContain("<img");
		expect(html).not.toMatch(/EUR|IBAN|supplierName|canonicalUrl/);
	});
});
