import {
	buildTgemApprovalEmail,
	sendTgemApprovalEmail,
} from "./approval-email";

jest.mock("@react-email/render", () => ({
	render: async (element: unknown) =>
		jest.requireActual("react-dom/server").renderToStaticMarkup(element),
}));

describe("TGEM redacted approval emails", () => {
	const input = {
		invoiceCaseId: "e4ddf4a4-56d3-4884-a487-6bbc943ce75a",
		siteId: "site-1",
		to: "Approver@Example.com",
		from: "TGEM <noreply@updates.worksrecorded.com>",
		appUrl: "https://www.worksrecorded.com/ignored",
	};
	it("contains a short reference and an authenticated invoice link without document details", async () => {
		const email = await buildTgemApprovalEmail(input);
		expect(email.to).toBe("approver@example.com");
		expect(email.subject).toBe("TGEM — dokuments gaida Jūsu apstiprinājumu");
		expect(email.text).toContain("Atsauce: e4ddf4a4");
		expect(email.text).toContain(
			"https://www.worksrecorded.com/dashboard/invoices?project=site-1&view=approval&invoice=e4ddf4a4-56d3-4884-a487-6bbc943ce75a",
		);
		expect(email.html).toContain("&amp;view=approval");
		expect(email).not.toHaveProperty("attachments");
		expect(email.text).not.toMatch(/EUR|IBAN|supplier|canonicalUrl|token=/i);
	});
	it.each([
		"http://www.worksrecorded.com",
		"https://user:password@www.worksrecorded.com",
	])("rejects an unsafe app origin %s", async (appUrl) => {
		await expect(buildTgemApprovalEmail({ ...input, appUrl })).rejects.toThrow(
			"notification_app_url_invalid",
		);
	});

	it("sends with a stable idempotency key and a bounded request, without exposing provider errors", async () => {
		const originalFetch = global.fetch;
		const originalKey = process.env.RESEND_API_KEY;
		process.env.RESEND_API_KEY = "test-key";
		const mockFetch = jest
			.fn()
			.mockResolvedValue({ ok: true, json: async () => ({ id: "resend-1" }) });
		global.fetch = mockFetch;
		try {
			const payload = await buildTgemApprovalEmail(input);
			await expect(
				sendTgemApprovalEmail(payload, "tgem-approval-email/job-1"),
			).resolves.toBe("resend-1");
			expect(mockFetch).toHaveBeenCalledWith(
				"https://api.resend.com/emails",
				expect.objectContaining({
					headers: expect.objectContaining({
						"Idempotency-Key": "tgem-approval-email/job-1",
					}),
					body: JSON.stringify(payload),
					signal: expect.anything(),
				}),
			);
			mockFetch.mockResolvedValueOnce({ ok: false, status: 429 });
			await expect(
				sendTgemApprovalEmail(payload, "tgem-approval-email/job-1"),
			).rejects.toThrow("email_provider_http_429");
		} finally {
			global.fetch = originalFetch;
			if (originalKey === undefined) delete process.env.RESEND_API_KEY;
			else process.env.RESEND_API_KEY = originalKey;
		}
	});
});
