import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  generateKeyPairSync,
  publicEncrypt,
  randomBytes,
} from "node:crypto";
import { DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY } from "@/flows/default-construction/lib/forma2-analytics";
import { handleWorkFormEnvelope } from "./work-form-endpoint";
import { issueWorkFormToken } from "./work-form-token";
import flow from "./work-report.lv.json";

const mockTx = {
  site: { findUnique: jest.fn() },
  analytics: { findUnique: jest.fn() },
};
const mockAccess = jest.fn();

jest.mock("@/lib/utils/db", () => ({
  prisma: {
    $transaction: (task: (tx: typeof mockTx) => unknown) => task(mockTx),
  },
}));

jest.mock("./access", () => ({
  approvedActor: (...args: unknown[]) => mockAccess(...args),
}));

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const config = { appSecret: "fake-app-secret", flowId: "12345" };
const scope = { organizationId: "org", siteId: "site", workerId: "worker" };
const worker = {
  role: "worker",
  siteId: scope.siteId,
  workerId: scope.workerId,
};
const originalEnv = process.env;

beforeEach(() => {
  jest.resetAllMocks();
  process.env = {
    ...originalEnv,
    META_APP_SECRET: config.appSecret,
    SBSTOMME_WHATSAPP_FLOW_ID: config.flowId,
    PRIVATE_KEY: Buffer.from(
      privateKey.export({ type: "pkcs8", format: "pem" }),
    ).toString("base64"),
    PASSPHRASE: "",
  };
  mockAccess.mockResolvedValue({
    actor: worker,
    organizationId: scope.organizationId,
  });
  mockTx.site.findUnique.mockResolvedValue({
    name: "Testa projekts",
    siteDiaryRecordsMap: {},
    sitediarysettings: {
      schema: JSON.stringify([{ type: "Location", name: "2. stāvs" }]),
    },
  });
  mockTx.analytics.findUnique.mockResolvedValue({
    currentWeekProgress: {
      [DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY]: {
        document: {
          id: "doc",
          positions: [
            {
              id: "p1",
              code: "B11",
              name: "Montāža",
              kind: "work",
              unit: "m²",
              plannedQuantity: 40,
              hourlyRate: 123,
            },
            {
              id: "p2",
              code: "M01",
              name: "Celtņa noma",
              kind: "mechanism",
              unit: "h",
            },
          ],
        },
      },
    },
  });
});

afterEach(() => {
  process.env = originalEnv;
});

function encodeRequest(payload: unknown) {
  const key = randomBytes(16);
  const iv = randomBytes(16);
  const cipher = createCipheriv("aes-128-gcm", key, iv);
  const data = Buffer.concat([
    cipher.update(JSON.stringify(payload)),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  const rawBody = Buffer.from(
    JSON.stringify({
      encrypted_aes_key: publicEncrypt(
        { key: publicKey, oaepHash: "sha256" },
        key,
      ).toString("base64"),
      encrypted_flow_data: data.toString("base64"),
      initial_vector: iv.toString("base64"),
    }),
  );
  const signature = `sha256=${createHmac("sha256", config.appSecret).update(rawBody).digest("hex")}`;
  function decodeResponse(body: string) {
    const bytes = Buffer.from(body, "base64");
    const responseIv = Buffer.from(iv.map((value) => value ^ 0xff));
    const decipher = createDecipheriv("aes-128-gcm", key, responseIv);
    decipher.setAuthTag(bytes.subarray(-16));
    return JSON.parse(
      Buffer.concat([
        decipher.update(bytes.subarray(0, -16)),
        decipher.final(),
      ]).toString("utf8"),
    );
  }
  return { rawBody, signature, decodeResponse };
}

async function exchange(
  payload: Record<string, unknown>,
  token: string | null = issueWorkFormToken(scope, config),
) {
  const encrypted = encodeRequest({
    version: flow.data_api_version,
    flow_token: token,
    ...payload,
  });
  const result = await handleWorkFormEnvelope(
    encrypted.rawBody,
    encrypted.signature,
  );
  expect(result.status).toBe(200);
  return encrypted.decodeResponse(result.body);
}

async function startReport() {
  const token = issueWorkFormToken(scope, config);
  const result = await exchange({ action: "INIT" }, token);
  const workScreen = flow.screens[0];
  expect(result.screen).toBe(workScreen.id);
  return {
    result,
    submit: (data: Record<string, unknown> = {}) =>
      exchange(
        {
          action: "data_exchange",
          screen: workScreen.id,
          data: {
            work_date: "2026-12-14",
            hours: "8",
            minutes: "15",
            work: result.data.works[0].id,
            location: result.data.locations[0].id,
            quantity: "3,5",
            quantity_kind: "units",
            ...data,
          },
        },
        token,
      ),
  };
}

it("opens the configured project form and validates a ten-photo preview with real encrypted envelopes", async () => {
  const { result, submit } = await startReport();
  expect(result.data).toEqual({
    project: "Testa projekts",
    works: [
      { id: expect.any(String), title: "B11 · Montāža", description: "m²" },
    ],
    locations: [{ id: expect.any(String), title: "2. stāvs" }],
  });
  expect(mockAccess).toHaveBeenCalledWith(
    mockTx,
    scope.siteId,
    { kind: "worker", id: scope.workerId },
    scope.organizationId,
  );

  const preview = await submit({
    photos: Array.from({ length: 10 }, (_, index) => ({
      media_id: `photo-${index}`,
    })),
  });
  expect(flow.routing_model.WORK_REPORT).toContain(preview.screen);
  expect(preview.screen).toBe("REPORT_PREVIEW");
  expect(preview.data).toEqual({
    project: "Testa projekts",
    date_and_time: "2026-12-14 · 8 h 15 min",
    work_and_quantity: "B11 · Montāža\n3,5 m²",
    location: "2. stāvs",
    photos: "Atlasītie fotoattēli (10)",
  });
});

it.each([
  { work_date: "2026-02-29" },
  { hours: "24", minutes: "1" },
  { hours: 0, minutes: 0 },
  { quantity: "4,5,6" },
  { quantity: "41" },
  { quantity: "101", quantity_kind: "percent" },
  { location: "other-project" },
  { work: "deleted-position" },
  {
    photos: Array.from({ length: 11 }, (_, i) => ({ media_id: `photo-${i}` })),
  },
])("returns a validation message for invalid input %j", async (input) => {
  const { submit } = await startReport();
  const result = await submit(input);
  expect(result.screen).toBe("WORK_REPORT");
  expect(result.data.error_message).toEqual(expect.any(String));
});

it("rechecks the pilot grant before returning project data or accepting the form", async () => {
  const { submit } = await startReport();
  mockAccess.mockResolvedValue(null);
  mockTx.site.findUnique.mockClear();
  const result = await submit();
  expect(result.screen).toBe("REPORT_UNAVAILABLE");
  expect(Object.keys(result.data)).toEqual(["message"]);
  expect(mockTx.site.findUnique).not.toHaveBeenCalled();
});

it("refuses expired or altered sessions even inside a signed Meta envelope", async () => {
  const expired = issueWorkFormToken(scope, config, Date.now() - 3_600_000);
  const altered = `${issueWorkFormToken(scope, config)}a`;
  for (const token of [expired, altered, "other-flow-token"]) {
    expect((await exchange({ action: "INIT" }, token)).screen).toBe(
      "REPORT_UNAVAILABLE",
    );
  }
  expect(mockAccess).not.toHaveBeenCalled();
});

it("answers the signed health check without a session and rejects unsigned requests", async () => {
  const { rawBody, signature, decodeResponse } = encodeRequest({
    action: "ping",
  });
  expect(await handleWorkFormEnvelope(rawBody, null)).toEqual({
    status: 432,
    body: "",
  });
  const ping = await handleWorkFormEnvelope(rawBody, signature);
  expect(ping.status).toBe(200);
  expect(decodeResponse(ping.body)).toEqual({ data: { status: "active" } });
  expect(mockAccess).not.toHaveBeenCalled();
});
