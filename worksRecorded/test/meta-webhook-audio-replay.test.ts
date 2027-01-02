import { createHmac } from "node:crypto";
import { DEIVIDS_ORGANIZATION_ID } from "@/lib/client-flows/constants";
import siteManagerAudioFixture from "./fixtures/meta-webhook/audio-message.site-manager.json";

const graphBaseUrl = "https://graph.facebook.com/v18.0";

class TestResponse {
  status: number;
  headers: Record<string, string>;
  private body: unknown;
  ok: boolean;
  statusText: string;

  constructor(body: unknown, init?: ResponseInit) {
    this.body = body;
    this.status = init?.status ?? 200;
    this.ok = this.status >= 200 && this.status < 300;
    this.statusText = this.ok ? "OK" : "Error";
    this.headers = {};
  }

  async json() {
    return typeof this.body === "string" ? JSON.parse(this.body) : this.body;
  }

  async text() {
    return typeof this.body === "string" ? this.body : JSON.stringify(this.body);
  }
}

if (typeof Response === "undefined") {
  (globalThis as any).Response = TestResponse;
}
if (typeof Request === "undefined") {
  (globalThis as any).Request = class TestRequest {};
}

function jsonResponse(body: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(body), {
    status: init?.status ?? 200,
    headers: { "Content-Type": "application/json" },
  });
}

function installRouteMocks(args?: {
  mediaInfo?: { url?: string; mime_type?: string } | null;
  claimError?: Error;
  routeError?: Error;
  ztcRole?: "worker" | "quality";
  recoveryError?: Error;
  mediaError?: Error;
  dedicatedNumber?: boolean;
  tgem?: boolean;
  pilot?: "worker" | "foreman" | "unassigned" | "removed";
  pilotHomeOutside?: boolean;
}) {
  const handleSiteManagerRoute = args?.routeError
    ? jest.fn().mockRejectedValue(args.routeError)
    : jest.fn().mockResolvedValue(undefined);
  const handleWorkerRoute = jest.fn().mockResolvedValue(undefined);
  const registeredWorker = args?.pilot === "worker" || args?.pilot === "unassigned";

  const claimedMessageIds = new Set<string>();
  const prisma = {
    site: {
      findUnique: jest.fn().mockResolvedValue({ organizationId: DEIVIDS_ORGANIZATION_ID }),
      findMany: jest.fn().mockResolvedValue([{ id: "site-1", name: "MyOrg testa projekts" }]),
    },
    flowAssignment: { findUnique: jest.fn().mockResolvedValue({
      organizationId: DEIVIDS_ORGANIZATION_ID,
      enabled: true, flowModuleKey: "sbstomme-construction", defaultConstructionProfile: "auto:site-1",
    }) },
    sbStommeProjectMember: {
      findFirst: jest.fn().mockResolvedValue(args?.pilot !== "foreman" ? null : {
        role: args?.pilot, approvedAt: new Date(), approvedByUserId: "manager",
      }),
      findMany: jest.fn().mockResolvedValue(args?.pilot === "worker" ? [
        { siteId: "site-1", site: { name: "MyOrg testa projekts" }, worker: { whatsappLanguage: "lv" } },
      ] : []),
    },
    sitediaryrecords: { findFirst: jest.fn() },
    sbStommeDeviation: { findFirst: jest.fn() },
    sbStommeInspection: { findFirst: jest.fn() },
    whatsAppBusinessNumber: {
      findFirst: jest.fn().mockResolvedValue(args?.dedicatedNumber ? {
        id: "limeni-number",
        organizationId: "limeni-org",
        businessPhoneNumberId: "business-phone-test-001",
        inboundMode: "archive_text_only",
        active: true,
      } : null),
    },
    whatsAppTaskSendItem: {
      findUnique: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue({}),
    },
    metaInboundMessage: {
      create: jest.fn(async ({ data }: any) => {
        if (args?.claimError) throw args.claimError;
        if (claimedMessageIds.has(data.messageId)) {
          throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
        }
        claimedMessageIds.add(data.messageId);
        return data;
      }),
      update: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn(async ({ where }: any) => {
        claimedMessageIds.delete(where.messageId);
        return { count: 1 };
      }),
    },
    whatsappTextLock: {
      create: jest.fn().mockResolvedValue({ id: "lock-1" }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    workers: {
      findFirst: jest.fn().mockResolvedValue(registeredWorker ? { whatsappLanguage: "lv" } : null),
    },
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn().mockResolvedValue(1),
    ztcInboundMediaBatch: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: args?.recoveryError
        ? jest.fn().mockRejectedValue(args.recoveryError)
        : jest.fn().mockResolvedValue({}),
    },
  };

  const resolvedIdentity = {
    identity: { id: "identity-1" },
    user: {
      id: "user-1",
      phone: "37120000001",
      lastSelectedSiteIdforWhatsapp: "site-1",
      organizationId: args?.pilot ? DEIVIDS_ORGANIZATION_ID : "org",
    },
    worker: args?.pilot && args.pilot !== "foreman" ? {
      id: "worker", organizationId: DEIVIDS_ORGANIZATION_ID,
      siteId: args.pilot === "unassigned" ? null : args.pilotHomeOutside ? "other-site" : "site-1", phone: "37120000001",
    } : args?.ztcRole ? {
      id: "ztc-worker-1", organizationId: "ztc-org", siteId: "ztc-site",
      phone: "37120000001", name: "Test", surname: "Worker", role: args.ztcRole,
    } : null,
    webhookIdentity: {
      phone: "37120000001",
      waId: "37120000001",
      bsuid: null,
      parentBsuid: null,
      username: "test_site_manager",
      businessPhoneNumberId: "business-phone-test-001",
      wabaId: "waba-test-001",
    },
    identityKey: "37120000001",
    replyTarget: "37120000001",
    fromForHandlers: "whatsapp:+37120000001",
  };

  jest.doMock("@/lib/utils/db", () => ({ prisma }));
  jest.doMock("@/flows/default-construction/backend", () => ({
    handleSiteManagerRoute,
  }));
  const handleTgemInvoiceWhatsappRoute = jest.fn().mockResolvedValue(undefined);
  jest.doMock("@/flows/tgem-invoice-approval/backend", () => ({ handleTgemInvoiceWhatsappRoute }));
  jest.doMock("@/flows/default-production/backend", () => ({
    handleWorkerRoute,
  }));
  jest.doMock("@/lib/utils/whatsapp-helpers/meta/identity", () => ({
    extractMetaWebhookIdentity: jest.fn((identityArgs) => ({
      phone: identityArgs.message?.from ?? null,
      waId: identityArgs.message?.from ?? null,
      bsuid: null,
      parentBsuid: null,
      username: "test_site_manager",
      businessPhoneNumberId: identityArgs.businessPhoneNumberId,
      wabaId: identityArgs.value?.metadata?.waba_id ?? null,
    })),
    resolveMetaWhatsAppIdentity: jest.fn().mockResolvedValue(resolvedIdentity),
    applyMetaUserIdUpdate: jest.fn(),
  }));
  const sendMetaGraphMessage = jest.fn().mockResolvedValue(undefined);
  jest.doMock("@/lib/utils/whatsapp-helpers/meta/sender", () => ({
    sendMetaContactRequest: jest.fn(),
    sendMetaGraphMessage,
    buildMetaRecipientPayload: jest.fn((to: string) => ({ to })),
    normalizeMetaPhone: jest.fn((value: string | null | undefined) =>
      value ? String(value).replace(/\D/g, "") : null,
    ),
  }));
  jest.doMock("@/app/api/webhook/meta/webhook/helperes", () => ({
    getSession: jest.fn().mockResolvedValue(null),
    startSession: jest.fn(),
    updateSession: jest.fn(),
    deleteSession: jest.fn(),
  }));
  const handleZtcWorkerRoute = args?.routeError
    ? jest.fn().mockRejectedValue(args.routeError) : jest.fn().mockResolvedValue(undefined);
  const handleZtcQualityRoute = args?.routeError
    ? jest.fn().mockRejectedValue(args.routeError) : jest.fn().mockResolvedValue(undefined);
  jest.doMock("@/flows/ztc-production/backend", () => ({
    handleZtcWorkerRoute,
    handleZtcQualityRoute,
    isZtcQualityWorkerRole: jest.fn().mockReturnValue(args?.ztcRole === "quality"),
    ZTC_ORGANIZATION_ID: "ztc-org",
  }));
  jest.doMock("@/lib/production-flow/runtime-server", () => ({
    resolveAdvancedProductionWorkflowContextForWorker: jest.fn().mockResolvedValue(
      args?.ztcRole ? { organizationId: "ztc-org", siteId: "ztc-site" } : null,
    ),
  }));
  jest.doMock("@/lib/flows/resolve-flow-module-server", () => ({
    resolveFlowModuleKeyForRuntime: jest.fn().mockResolvedValue(
      args?.pilot ? "sbstomme-construction" : args?.tgem ? "tgem-invoice-approval" : args?.ztcRole ? "ztc-production" : "default-construction",
    ),
  }));
  jest.doMock("@/lib/flows/worker-runtime-server", () => ({
    resolveWorkerFlowRuntime: jest.fn().mockResolvedValue(args?.pilot ? {
      flowModuleKey: "sbstomme-construction",
      productionConfig: null,
    } : args?.ztcRole ? {
      flowModuleKey: "ztc-production",
      productionConfig: {
        flowModuleKey: "ztc-production",
        strategies: { whatsappWorker: "ztc-worker-v1", whatsappQuality: "ztc-quality-v1" },
      },
    } : null),
  }));

  const mediaInfo = args?.mediaInfo === undefined
    ? { url: "https://meta.test/audio.ogg", mime_type: "audio/ogg" }
    : args.mediaInfo;

  const fetchMock = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();

    if (url === `${graphBaseUrl}/meta-audio-media-site-manager-001`) {
      if (args?.mediaError) throw args.mediaError;
      return mediaInfo ? jsonResponse(mediaInfo) : jsonResponse({}, { status: 200 });
    }

    if (url.includes("/messages") && init?.method === "POST") {
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ ok: true });
  });
  global.fetch = fetchMock as any;

  return {
    fetchMock,
    handleSiteManagerRoute,
    handleWorkerRoute,
    handleTgemInvoiceWhatsappRoute,
    prisma,
    sendMetaGraphMessage,
    handleZtcWorkerRoute,
    handleZtcQualityRoute,
  };
}

describe("Meta webhook audio replay", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    process.env = {
      ...originalEnv,
      META_ACCESS_TOKEN: "test-token",
      WEBHOOK_VERIFY_TOKEN: "test-verify",
      OPENAI_API_KEY: "test-openai",
      SBSTOMME_WHATSAPP_DEVIATION_FLOW_ID: "",
      SBSTOMME_WHATSAPP_INSPECTION_FLOW_ID: "",
    };
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  it("acknowledges Darbinieks completion without logging the token or sending a second menu", async () => {
    const secret = "test-darbinieks";
    process.env.META_APP_SECRET = secret;
    const mocks = installRouteMocks({ pilot: "worker" });
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");
    const log = jest.spyOn(console, "log").mockImplementation(() => {});
    const fixture = JSON.parse(JSON.stringify(siteManagerAudioFixture));
    const token = "sbstomme-darbinieks.private-session";
    fixture.entry[0].changes[0].value.messages = [{
      id: "wamid.sbstomme.darbinieks",
      from: "37120000001",
      type: "interactive",
      interactive: {
        type: "nfm_reply",
        nfm_reply: { name: "flow", response_json: JSON.stringify({ flow_token: token }) },
      },
    }];
    const raw = Buffer.from(JSON.stringify(fixture));
    const signature = createHmac("sha256", secret).update(raw).digest("hex");
    const request = {
      headers: new Headers({ "x-hub-signature-256": `sha256=${signature}` }),
      arrayBuffer: async () => raw,
    } as unknown as Request;
    expect((await POST(request)).status).toBe(200);
    expect((await POST(request)).status).toBe(200);
    expect(JSON.stringify(log.mock.calls)).not.toContain(token);
    expect(mocks.sendMetaGraphMessage).not.toHaveBeenCalled();
    expect(mocks.handleWorkerRoute).not.toHaveBeenCalled();
    expect(mocks.handleSiteManagerRoute).not.toHaveBeenCalled();
  });

  it.each(["qa", "other", "unsigned"] as const)("routes signed text to the selected DEPROM project before booking or chat (%s)", async (mode) => {
    const secret = "test-qa-secret";
    process.env.META_APP_SECRET = secret;
    process.env.META_PHONE_NUMBER_ID = "business-phone-test-001";
    const mocks = installRouteMocks();
    const handleSelectedQaText = jest.fn().mockResolvedValue(mode === "qa");
    jest.doMock("@/flows/deprom-qa/invite", () => ({ handleSelectedQaText }));
    try {
      const { POST } = await import("@/app/api/webhook/meta/webhook/route");
      const fixture = JSON.parse(JSON.stringify(siteManagerAudioFixture));
      const texts = mode === "qa" ? ["Hi", "1", "book", "L08-P034"] : ["Hi"];
      fixture.entry[0].changes[0].value.messages = texts.map((body, index) => ({
        id: "wamid.deprom.text." + index, from: "37120000001", type: "text", text: { body },
      }));
      const raw = Buffer.from(JSON.stringify(fixture));
      const digest = createHmac("sha256", mode === "unsigned" ? "wrong" : secret).update(raw).digest("hex");
      const request = {
        headers: new Headers({ "x-hub-signature-256": "sha256=" + digest }),
        arrayBuffer: async () => raw,
      } as unknown as Request;
      expect((await POST(request)).status).toBe(200);
      expect((await POST(request)).status).toBe(200);
      expect(handleSelectedQaText).toHaveBeenCalledTimes(mode === "unsigned" ? 0 : texts.length);
      expect(mocks.handleSiteManagerRoute).toHaveBeenCalledTimes(mode === "qa" ? 0 : 1);
      expect(mocks.sendMetaGraphMessage).not.toHaveBeenCalled();
      expect(mocks.handleWorkerRoute).not.toHaveBeenCalled();
    } finally {
      jest.dontMock("@/flows/deprom-qa/invite");
    }
  });

  it.each(["worker", "foreman", "unassigned", "removed"] as const)("isolates SB Stomme %s audio from diary agents and suppresses duplicate deliveries", async (pilot) => {
    const mocks = installRouteMocks({ pilot });
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");
    const request = { json: async () => siteManagerAudioFixture } as Request;
    expect((await POST(request)).status).toBe(200);
    expect((await POST(request)).status).toBe(200);
    expect(mocks.handleSiteManagerRoute).not.toHaveBeenCalled();
    expect(mocks.handleWorkerRoute).not.toHaveBeenCalled();
    expect(mocks.handleZtcWorkerRoute).not.toHaveBeenCalled();
    expect(mocks.handleTgemInvoiceWhatsappRoute).not.toHaveBeenCalled();
    const membership = mocks.prisma.sbStommeProjectMember;
    expect(membership.findFirst).toHaveBeenCalledTimes(pilot === "foreman" ? 1 : 0);
    expect(membership.findMany).not.toHaveBeenCalled();
    expect(mocks.prisma.site.findMany).toHaveBeenCalledTimes(pilot === "worker" || pilot === "unassigned" ? 1 : 0);
    expect(mocks.sendMetaGraphMessage).toHaveBeenCalledTimes(1);
    expect(mocks.sendMetaGraphMessage.mock.calls[0][0].body.text.body).toContain(
      pilot === "removed" ? "nav pieejama" : pilot === "foreman" ? "Darbu vadītājs" : "Darbinieks",
    );
  });

  it.each(["worker", "unassigned", "removed"] as const)(
    "replies to each signed SB Stomme message without a command (%s)",
    async (pilot) => {
      const secret = "test-meta-app-secret";
      process.env.META_APP_SECRET = secret;
      const mocks = installRouteMocks({ pilot });
      const { POST } = await import("@/app/api/webhook/meta/webhook/route");
      const fixture = JSON.parse(JSON.stringify(siteManagerAudioFixture));
      const value = fixture.entry[0].changes[0].value;
      value.messages.unshift(
        ...["hello", "Šodien paveicu darbu"].map((body, index) => ({
          id: `wamid.sbstomme.free-text-${index}`,
          from: "37120000001",
          type: "text",
          text: { body },
        })),
      );
      const raw = Buffer.from(JSON.stringify(fixture));
      const signature = createHmac("sha256", secret).update(raw).digest("hex");
      const request = {
        headers: new Headers({ "x-hub-signature-256": `sha256=${signature}` }),
        arrayBuffer: async () => raw,
      } as unknown as Request;

      expect((await POST(request)).status).toBe(200);
      expect((await POST(request)).status).toBe(200);
      expect(mocks.sendMetaGraphMessage).toHaveBeenCalledTimes(3);
      for (const [{ body }] of mocks.sendMetaGraphMessage.mock.calls) {
        if (pilot !== "removed") {
          expect(body.interactive).toEqual({
            type: "button",
            body: { text: "Piekļuve apstiprināta. Ko vēlies darīt?" },
            action: {
              buttons: [
                {
                  type: "reply",
                  reply: { id: "sbstomme:new", title: "Iesniegt darbu" },
                },
                {
                  type: "reply",
                  reply: { id: "sbstomme:list", title: "Mani ieraksti" },
                },
              ],
            },
          });
        } else {
          expect(body.interactive).toBeUndefined();
          expect(body.text.body).toContain("Piekļuve projektam vairs nav pieejama.");
        }
      }
      expect(mocks.handleWorkerRoute).not.toHaveBeenCalled();
      expect(mocks.handleSiteManagerRoute).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["worker", true, true, false],
    ["worker", true, true, true],
    ["worker", false, false, false],
    ["unassigned", true, true, false],
    ["removed", true, false, false],
  ] as const)("issues a distinct SB Stomme form only for signed launches in an assigned organization (%s / signed %s / expected %s / outside home %s)", async (pilot, signed, expected, pilotHomeOutside) => {
    const flowId = "3818887108273843";
    process.env.META_APP_SECRET = "test-meta-app-secret";
    process.env.SBSTOMME_WHATSAPP_FLOW_ID = flowId;
    process.env.SBSTOMME_WHATSAPP_FLOW_MODE = "draft";
    process.env.PRIVATE_KEY = "test-key-not-used-by-launch";
    const mocks = installRouteMocks({ pilot, pilotHomeOutside });
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");
    const fixture = JSON.parse(JSON.stringify(siteManagerAudioFixture));
    fixture.entry[0].changes[0].value.messages = [
      { id: "wamid.sbstomme.form.launch", from: "37120000001", type: "text", text: { body: " Darbs " } },
    ];
    const raw = Buffer.from(JSON.stringify(fixture));
    const signature = createHmac("sha256", signed ? "test-meta-app-secret" : "incorrect-secret")
      .update(raw).digest("hex");
    const request = {
      headers: new Headers({ "x-hub-signature-256": `sha256=${signature}` }),
      arrayBuffer: async () => raw,
    } as unknown as Request;
    expect((await POST(request)).status).toBe(200);
    expect((await POST(request)).status).toBe(200);
    expect(mocks.sendMetaGraphMessage).toHaveBeenCalledTimes(1);
    const interactive = mocks.sendMetaGraphMessage.mock.calls[0][0].body.interactive;
    expect(interactive?.type).toBe(expected ? "flow" : undefined);
    if (expected) {
      expect(interactive?.action.parameters).toMatchObject({
        flow_id: flowId,
        mode: "draft",
        flow_action: "data_exchange",
      });
    }
    expect(mocks.handleWorkerRoute).not.toHaveBeenCalled();
    expect(mocks.handleSiteManagerRoute).not.toHaveBeenCalled();
  });

  it.each([
    ["worker", true, "button_reply", "button"],
    ["worker", true, "list_reply", "button"],
    ["worker", true, "nfm_reply", "button"],
    ["worker", false, "button_reply", undefined],
    ["unassigned", true, "button_reply", "button"],
    ["removed", true, "button_reply", undefined],
    [undefined, true, "button_reply", undefined],
  ] as const)("routes signed SB Stomme menu replies only in the pilot (%s / %s / %s)", async (pilot, signed, replyType, expected) => {
    const secret = "test-meta-app-secret";
    process.env.META_APP_SECRET = secret;
    const mocks = installRouteMocks({ pilot });
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");
    const fixture = JSON.parse(JSON.stringify(siteManagerAudioFixture));
    let reply: Record<string, unknown> = { id: "sbstomme:menu" };
    if (replyType === "nfm_reply") {
      const { getWorkFormConfig, issueWorkFormToken, readWorkFormToken } =
        await import("@/flows/sbstomme-construction/work-form-token");
      process.env.SBSTOMME_WHATSAPP_FLOW_ID = "test-flow";
      process.env.PRIVATE_KEY = "unused-test-key";
      const config = getWorkFormConfig();
      if (!config) throw new Error("Missing test Flow config");
      const flowToken = issueWorkFormToken({
        organizationId: DEIVIDS_ORGANIZATION_ID,
        siteId: "site-1",
        workerId: "worker",
      }, config);
      mocks.prisma.sitediaryrecords.findFirst.mockResolvedValue({
        id: readWorkFormToken(flowToken, config)?.nonce,
        diaryNumber: 8123,
      });
      reply = { name: "flow", response_json: JSON.stringify({ flow_token: flowToken, diary_number: "8123" }) };
    }
    fixture.entry[0].changes[0].value.messages = [
      {
        id: "wamid.sbstomme.main-menu",
        from: "37120000001",
        type: "interactive",
        interactive: { type: replyType, [replyType]: reply },
      },
    ];
    const raw = Buffer.from(JSON.stringify(fixture));
    const signature = createHmac("sha256", signed ? secret : "incorrect-secret")
      .update(raw).digest("hex");
    const request = {
      headers: new Headers({ "x-hub-signature-256": `sha256=${signature}` }),
      arrayBuffer: async () => raw,
    } as unknown as Request;
    expect((await POST(request)).status).toBe(200);
    expect((await POST(request)).status).toBe(200);
    expect(mocks.sendMetaGraphMessage).toHaveBeenCalledTimes(pilot && signed ? 1 : 0);
    const interactive =
      mocks.sendMetaGraphMessage.mock.calls[0]?.[0].body.interactive;
    expect(interactive?.type).toBe(expected);
    if (replyType === "nfm_reply" && expected) {
      expect(interactive).toMatchObject({
        body: { text: "Paldies, darbs ir iesniegts." },
        action: {
          buttons: [
            { reply: { id: "sbstomme:new", title: "Iesniegt darbu" } },
            { reply: { id: "sbstomme:list", title: "Mani ieraksti" } },
          ],
        },
      });
    }
    expect(mocks.handleSiteManagerRoute).not.toHaveBeenCalled();
    expect(mocks.handleWorkerRoute).not.toHaveBeenCalled();
  });

  it.each([
    ["deviation", "worker", "saved", true],
    ["inspection", "worker", "saved", true],
    ["inspection", "foreman", "saved", true],
    ["inspection", "foreman", "unmatched", false],
    ["deviation", "worker", "unsaved", false],
    ["inspection", "worker", "unsigned", false],
    ["deviation", "worker", "cancelled", false],
    ["inspection", "worker", "other-owner", false],
  ] as const)("routes %s completion for %s (%s) with a single verified follow-up", async (report, pilot, state, expected) => {
    const secret = "test-meta-app-secret";
    process.env.META_APP_SECRET = secret;
    process.env.SBSTOMME_WHATSAPP_DEVIATION_FLOW_ID = "test-deviation";
    process.env.SBSTOMME_WHATSAPP_INSPECTION_FLOW_ID = "test-inspection";
    process.env.PRIVATE_KEY = "unused-test-key";
    const mocks = installRouteMocks({ pilot });
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");
    const principalId = state === "other-owner" ? "another-worker" : pilot === "foreman" ? "user-1" : "worker";
    const organizationId = DEIVIDS_ORGANIZATION_ID;
    const siteId = "site-1";
    let flowToken: string;
    let projectToken: string;
    let nonce: string;
    if (report === "deviation") {
      const { getDeviationFormConfig } = await import("@/flows/sbstomme-construction/deviation-form-config");
      const { issueWorkFormToken, verifyWorkFormToken, selectWorkFormProject } = await import("@/flows/sbstomme-construction/work-form-token");
      const config = getDeviationFormConfig();
      if (!config) throw new Error("Missing test deviation config");
      flowToken = issueWorkFormToken({ organizationId, workerId: principalId, siteId: null, language: "lv" }, config);
      const root = verifyWorkFormToken(flowToken, config);
      if (!root || root.siteId !== null) throw new Error("Missing root session");
      nonce = root.nonce;
      projectToken = selectWorkFormProject(root, { id: siteId }, config).projectToken;
    } else {
      const { getInspectionFormConfig, issueInspectionSession, verifyInspectionSession, signInspectionSession } = await import("@/flows/sbstomme-construction/inspection-session");
      const config = getInspectionFormConfig();
      if (!config) throw new Error("Missing test inspection config");
      flowToken = issueInspectionSession({ organizationId, principal: { kind: pilot === "foreman" ? "user" : "worker", id: principalId }, siteId: pilot === "foreman" ? siteId : null, language: "lv" }, config);
      const root = verifyInspectionSession(flowToken, config);
      if (!root) throw new Error("Missing root session");
      nonce = root.nonce;
      projectToken = signInspectionSession({ ...root, siteId }, config);
    }
    const table = report === "deviation" ? mocks.prisma.sbStommeDeviation : mocks.prisma.sbStommeInspection;
    table.findFirst.mockResolvedValue(state === "unsaved" ? null : { number: 7 });
    const fixture = JSON.parse(JSON.stringify(siteManagerAudioFixture));
    fixture.entry[0].changes[0].value.messages = [{
      id: "wamid.sbstomme.report-completion",
      from: "37120000001",
      type: "interactive",
      interactive: {
        type: "nfm_reply",
        nfm_reply: {
          name: "flow",
          response_json: JSON.stringify(state === "cancelled" ? { flow_token: flowToken } : {
            flow_token: flowToken,
            project_token: projectToken,
            report_number: state === "unmatched" ? "8" : "7",
          }),
        },
      },
    }];
    const raw = Buffer.from(JSON.stringify(fixture));
    const signature = createHmac("sha256", state === "unsigned" ? "incorrect-secret" : secret).update(raw).digest("hex");
    const request = {
      headers: new Headers({ "x-hub-signature-256": `sha256=${signature}` }),
      arrayBuffer: async () => raw,
    } as unknown as Request;
    expect((await POST(request)).status).toBe(200);
    expect((await POST(request)).status).toBe(200);
    expect(mocks.sendMetaGraphMessage).toHaveBeenCalledTimes(expected ? 1 : 0);
    expect(mocks.handleSiteManagerRoute).not.toHaveBeenCalled();
    expect(mocks.handleWorkerRoute).not.toHaveBeenCalled();
    if (expected) {
      expect(table.findFirst).toHaveBeenCalledTimes(1);
      expect(table.findFirst).toHaveBeenCalledWith({
        where: {
          id: nonce, number: 7, organizationId, siteId,
          ...(report === "deviation"
            ? { workerId: principalId }
            : { submittedById: principalId, submittedByKind: pilot === "foreman" ? "user" : "worker" }),
        },
        select: { number: true },
      });
      expect(mocks.sendMetaGraphMessage.mock.calls[0][0].body.interactive).toMatchObject({
        type: pilot === "foreman" ? "button" : "list",
        body: { text: report === "deviation"
          ? "Paldies, neatbilstības ziņojums ir iesniegts. N-0007"
          : "Paldies, pieņemšanas kontrole ir iesniegta. PK-0007" },
      });
    }
  });

  it("routes TGEM reply buttons with their draft revision without a sender lock", async () => {
    const mocks = installRouteMocks({ tgem: true });
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");
    const fixture = JSON.parse(JSON.stringify(siteManagerAudioFixture));
    const buttonId = "tgem:00000000-0000-4000-8000-000000000001:4:together";
    fixture.entry[0].changes[0].value.messages = [{ id: "wamid.tgem.button", from: "37120000001", timestamp: "1795060000", type: "interactive", interactive: { type: "button_reply", button_reply: { id: buttonId, title: "Viena pakete" } } }];
    expect((await POST({ json: async () => fixture } as Request)).status).toBe(200);
    expect(mocks.handleTgemInvoiceWhatsappRoute).toHaveBeenCalledTimes(1);
    expect(mocks.handleTgemInvoiceWhatsappRoute.mock.calls[0][0].formData.get("TgemDraftButtonId")).toBe(buttonId);
    expect(mocks.prisma.whatsappTextLock.create).not.toHaveBeenCalled();
    expect(mocks.handleSiteManagerRoute).not.toHaveBeenCalled();
  });

  it("ignores TGEM buttons outside the TGEM flow", async () => {
    const mocks = installRouteMocks();
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");
    const fixture = JSON.parse(JSON.stringify(siteManagerAudioFixture));
    fixture.entry[0].changes[0].value.messages = [{ id: "wamid.other.button", from: "37120000001", type: "interactive", interactive: { type: "button_reply", button_reply: { id: "tgem:00000000-0000-4000-8000-000000000001:4:submit", title: "Iesniegt" } } }];
    await POST({ json: async () => fixture } as Request);
    expect(mocks.handleTgemInvoiceWhatsappRoute).not.toHaveBeenCalled();
    expect(mocks.handleSiteManagerRoute).not.toHaveBeenCalled();
  });

  it("routes every TGEM file in a multi-message webhook separately into the draft handler", async () => {
    const mocks = installRouteMocks({ tgem: true, mediaInfo: { url: "https://meta.test/invoice.pdf", mime_type: "application/pdf" } });
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");
    const fixture = JSON.parse(JSON.stringify(siteManagerAudioFixture));
    fixture.entry[0].changes[0].value.messages = [0, 1, 2].map((index) => ({ id: `wamid.tgem.file-${index}`, from: "37120000001", type: "document", document: { id: "meta-audio-media-site-manager-001", mime_type: "application/pdf", filename: `document-${index}.pdf` } }));
    await POST({ json: async () => fixture } as Request);
    expect(mocks.handleTgemInvoiceWhatsappRoute).toHaveBeenCalledTimes(3);
    expect(mocks.handleTgemInvoiceWhatsappRoute.mock.calls.map(([args]) => args.formData.get("MessageId"))).toEqual(["wamid.tgem.file-0", "wamid.tgem.file-1", "wamid.tgem.file-2"]);
    expect(mocks.prisma.whatsappTextLock.create).not.toHaveBeenCalled();
  });

  it("replays a site-manager audio webhook into audio FormData", async () => {
    const mocks = installRouteMocks();
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");

    const res = await POST({
      json: async () => siteManagerAudioFixture,
    } as Request);

    expect(res.status).toBe(200);
    expect(mocks.fetchMock).toHaveBeenCalledWith(
      `${graphBaseUrl}/meta-audio-media-site-manager-001`,
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          Authorization: "Bearer test-token",
        }),
      }),
    );

    expect(mocks.handleWorkerRoute).not.toHaveBeenCalled();
    expect(mocks.handleSiteManagerRoute).toHaveBeenCalledTimes(1);

    const call = mocks.handleSiteManagerRoute.mock.calls[0][0];
    const formData = call.formData as FormData;
    expect(call.from).toBe("whatsapp:+37120000001");
    expect(call.user.id).toBe("user-1");
    expect(formData.get("NumMedia")).toBe("1");
    expect(formData.get("MessageId")).toBe("wamid.site-manager-audio-001");
    expect(formData.get("MediaUrl0")).toBe("https://meta.test/audio.ogg");
    expect(formData.get("MediaContentType0")).toBe("audio/ogg");
    expect(formData.get("MediaProvider0")).toBe("meta");
  });

  it("keeps the request arrival time across preprocessing and multiple messages", async () => {
    const mocks = installRouteMocks();
    const { getWhatsappSourceContext } = await import("@/server/ai-flows/agents/whatsapp-agent/whatsappSourceContext");
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");
    const fixture = JSON.parse(JSON.stringify(siteManagerAudioFixture));
    const messages = fixture.entry[0].changes[0].value.messages;
    messages.push({ ...messages[0], id: "wamid.second-in-same-request" });
    const startedAt = Date.now();
    let now = startedAt;
    const clock = jest.spyOn(Date, "now").mockImplementation(() => now);
    const contexts: Array<{ webhookStartedAtMs?: number; messageId?: string | null }> = [];
    mocks.handleSiteManagerRoute.mockImplementation(async () => {
      contexts.push({ ...getWhatsappSourceContext() });
      now += 80_000;
    });
    try {
      await POST({ json: async () => { now += 30_000; return fixture; } } as Request);
      expect(contexts).toEqual([
        expect.objectContaining({ webhookStartedAtMs: startedAt, messageId: "wamid.site-manager-audio-001" }),
        expect.objectContaining({ webhookStartedAtMs: startedAt, messageId: "wamid.second-in-same-request" }),
      ]);
      expect(getWhatsappSourceContext().webhookStartedAtMs).toBeUndefined();
    } finally {
      clock.mockRestore();
    }
  });

  it("replays a WhatsApp PDF document with its filename into media FormData", async () => {
    const mocks = installRouteMocks({
      mediaInfo: {
        url: "https://meta.test/invoice.pdf",
        mime_type: "application/pdf",
      },
    });
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");
    const documentFixture = JSON.parse(JSON.stringify(siteManagerAudioFixture));
    const message = documentFixture.entry[0].changes[0].value.messages[0];
    message.type = "document";
    message.document = {
      id: "meta-audio-media-site-manager-001",
      filename: "supplier-invoice.pdf",
      mime_type: "application/pdf",
      caption: "Rēķins",
    };
    delete message.audio;

    const res = await POST({
      json: async () => documentFixture,
    } as Request);

    expect(res.status).toBe(200);
    expect(mocks.handleSiteManagerRoute).toHaveBeenCalledTimes(1);
    const formData = mocks.handleSiteManagerRoute.mock.calls[0][0].formData as FormData;
    expect(formData.get("Body")).toBe("Rēķins");
    expect(formData.get("NumMedia")).toBe("1");
    expect(formData.get("MediaUrl0")).toBe("https://meta.test/invoice.pdf");
    expect(formData.get("MediaContentType0")).toBe("application/pdf");
    expect(formData.get("MediaFilename0")).toBe("supplier-invoice.pdf");
    expect(formData.get("MediaProvider0")).toBe("meta");
  });

  it("falls back to the webhook audio URL when Meta media info has no URL", async () => {
    const mocks = installRouteMocks({ mediaInfo: {} });
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");

    const res = await POST({
      json: async () => siteManagerAudioFixture,
    } as Request);

    expect(res.status).toBe(200);
    expect(mocks.handleSiteManagerRoute).toHaveBeenCalledTimes(1);
    const formData = mocks.handleSiteManagerRoute.mock.calls[0][0].formData as FormData;
    expect(formData.get("NumMedia")).toBe("1");
    expect(formData.get("MediaUrl0")).toBe(
      "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=meta-audio-media-site-manager-001&source=webhook&ext=1790000300&hash=test-hash",
    );
    expect(formData.get("MediaContentType0")).toBe("audio/ogg; codecs=opus");
  });

  it("processes duplicate and concurrent claims only once", async () => {
    const mocks = installRouteMocks();
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");
    const request = () => ({ json: async () => siteManagerAudioFixture } as Request);

    const responses = await Promise.all([POST(request()), POST(request())]);
    const retry = await POST(request());

    expect([...responses, retry].map((response) => response.status)).toEqual([200, 200, 200]);
    expect(mocks.handleSiteManagerRoute).toHaveBeenCalledTimes(1);
    expect(mocks.prisma.metaInboundMessage.update).toHaveBeenCalledTimes(1);
  });

  it("processes different Meta message IDs independently", async () => {
    const mocks = installRouteMocks();
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");
    const secondFixture = JSON.parse(JSON.stringify(siteManagerAudioFixture));
    secondFixture.entry[0].changes[0].value.messages[0].id = "wamid.site-manager-audio-002";

    await POST({ json: async () => siteManagerAudioFixture } as Request);
    await POST({ json: async () => secondFixture } as Request);

    expect(mocks.handleSiteManagerRoute).toHaveBeenCalledTimes(2);
  });

  it("archives dedicated-number text without any reply or agent work", async () => {
    const mocks = installRouteMocks({ dedicatedNumber: true });
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");
    const fixture = JSON.parse(JSON.stringify(siteManagerAudioFixture));
    const message = fixture.entry[0].changes[0].value.messages[0];
    message.type = "text";
    message.text = { body: "  Darbs\u0000 pabeigts  " };
    delete message.audio;

    const response = await POST({ json: async () => fixture } as Request);

    expect(response.status).toBe(200);
    expect(mocks.prisma.metaInboundMessage.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        organizationId: "limeni-org",
        filteredText: "Darbs pabeigts",
        routeOutcome: "dedicated_number_archived",
      }),
    });
    expect(mocks.prisma.metaInboundMessage.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "completed" }),
      }),
    );
    expect(mocks.fetchMock).not.toHaveBeenCalled();
    expect(mocks.sendMetaGraphMessage).not.toHaveBeenCalled();
    expect(mocks.handleSiteManagerRoute).not.toHaveBeenCalled();
    expect(mocks.handleWorkerRoute).not.toHaveBeenCalled();
    expect(mocks.prisma.whatsappTextLock.create).not.toHaveBeenCalled();
  });

  it("audits dedicated-number media without downloading it", async () => {
    const mocks = installRouteMocks({ dedicatedNumber: true });
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");

    const response = await POST({
      json: async () => siteManagerAudioFixture,
    } as Request);

    expect(response.status).toBe(200);
    expect(mocks.prisma.metaInboundMessage.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        messageType: "audio",
        organizationId: "limeni-org",
        filteredText: null,
        routeOutcome: "dedicated_number_archived",
      }),
    });
    expect(mocks.fetchMock).not.toHaveBeenCalled();
    expect(mocks.handleSiteManagerRoute).not.toHaveBeenCalled();
    expect(mocks.handleWorkerRoute).not.toHaveBeenCalled();
  });

  it("does not claim delivery-status webhooks", async () => {
    const mocks = installRouteMocks();
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");
    const statusFixture = JSON.parse(JSON.stringify(siteManagerAudioFixture));
    const value = statusFixture.entry[0].changes[0].value;
    delete value.messages;
    value.statuses = [{ id: "wamid.outbound-001", status: "delivered" }];

    const response = await POST({ json: async () => statusFixture } as Request);

    expect(response.status).toBe(200);
    expect(mocks.prisma.metaInboundMessage.create).not.toHaveBeenCalled();
  });

  it("returns 500 without routing when the durable claim fails", async () => {
    const mocks = installRouteMocks({ claimError: new Error("database unavailable") });
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");

    const response = await POST({ json: async () => siteManagerAudioFixture } as Request);

    expect(response.status).toBe(500);
    expect(mocks.handleSiteManagerRoute).not.toHaveBeenCalled();
  });

  it("records processing failures and suppresses their retries", async () => {
    const mocks = installRouteMocks({ routeError: new Error("route failed") });
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");

    await POST({ json: async () => siteManagerAudioFixture } as Request);
    await POST({ json: async () => siteManagerAudioFixture } as Request);

    expect(mocks.handleSiteManagerRoute).toHaveBeenCalledTimes(1);
    expect(mocks.prisma.metaInboundMessage.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { messageId: "wamid.site-manager-audio-001" },
        data: expect.objectContaining({ status: "failed", lastError: "route failed" }),
      }),
    );
  });

  it.each(["worker", "quality"] as const)("sends one Latvian fallback for a ZTC %s failure and retains the message", async (ztcRole) => {
    const mocks = installRouteMocks({ ztcRole, routeError: new Error("LLM unavailable") });
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");
    const { ZTC_TECHNICAL_FAILURE_REPLY } = await import("@/flows/ztc-production/backend/message-recovery");
    const fixture = JSON.parse(JSON.stringify(siteManagerAudioFixture));
    const message = fixture.entry[0].changes[0].value.messages[0];
    message.type = "text";
    message.text = { body: "Sāku darbu" };
    delete message.audio;
    await POST({ json: async () => fixture } as Request);
    await POST({ json: async () => fixture } as Request);
    expect(mocks.sendMetaGraphMessage).toHaveBeenCalledTimes(1);
    expect(mocks.sendMetaGraphMessage).toHaveBeenCalledWith(expect.objectContaining({
      body: { text: { body: ZTC_TECHNICAL_FAILURE_REPLY } },
    }));
    expect(mocks.prisma.ztcInboundMediaBatch.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      mode: "ztc_recovery", items: expect.objectContaining({ message }),
    }) });
    expect(mocks.prisma.metaInboundMessage.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "failed", lastError: "LLM unavailable" }),
    }));
    expect(ztcRole === "worker" ? mocks.handleZtcWorkerRoute : mocks.handleZtcQualityRoute).toHaveBeenCalledTimes(1);
  });

  it("retains the original ZTC audio ID and replies when media preprocessing fails", async () => {
    const mocks = installRouteMocks({ ztcRole: "worker", mediaError: new Error("Meta media down") });
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");
    await POST({ json: async () => siteManagerAudioFixture } as Request);
    expect(mocks.prisma.ztcInboundMediaBatch.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      items: expect.objectContaining({ message: expect.objectContaining({
        audio: expect.objectContaining({ id: "meta-audio-media-site-manager-001" }),
      }) }),
    }) });
    expect(mocks.sendMetaGraphMessage).toHaveBeenCalledTimes(1);
    expect(mocks.handleZtcWorkerRoute).not.toHaveBeenCalled();
    expect(mocks.prisma.metaInboundMessage.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "failed" }),
    }));
  });

  it("allows Meta to retry a ZTC message when recovery storage is unavailable", async () => {
    const mocks = installRouteMocks({ ztcRole: "worker", recoveryError: new Error("recovery storage unavailable") });
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");
    const first = await POST({ json: async () => siteManagerAudioFixture } as Request);
    expect(first.status).toBe(500);
    expect(mocks.prisma.metaInboundMessage.deleteMany).toHaveBeenCalledWith({
      where: { messageId: "wamid.site-manager-audio-001", status: "processing" },
    });
    expect(mocks.handleZtcWorkerRoute).not.toHaveBeenCalled();
    mocks.prisma.ztcInboundMediaBatch.create.mockResolvedValueOnce({});
    const retry = await POST({ json: async () => siteManagerAudioFixture } as Request);
    expect(retry.status).toBe(200);
    expect(mocks.handleZtcWorkerRoute).toHaveBeenCalledTimes(1);
  });

  it("does not create ZTC recovery entries for construction messages", async () => {
    const mocks = installRouteMocks();
    const { POST } = await import("@/app/api/webhook/meta/webhook/route");
    await POST({ json: async () => siteManagerAudioFixture } as Request);
    expect(mocks.prisma.ztcInboundMediaBatch.create).not.toHaveBeenCalled();
  });
});
