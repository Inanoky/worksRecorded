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
  sitediaryrecords: { findFirst: jest.fn(), create: jest.fn() },
};
const mockAccess = jest.fn();
const mockUploadPhotos = jest.fn();
const mockDeletePhotos = jest.fn();

jest.mock("@/lib/utils/db", () => ({
  prisma: {
    $transaction: (task: (tx: typeof mockTx) => unknown) => task(mockTx),
    get sitediaryrecords() {
      return mockTx.sitediaryrecords;
    },
  },
}));

jest.mock("./access", () => ({
  approvedActor: (...args: unknown[]) => mockAccess(...args),
}));

jest.mock("./work-form-photos", () => ({
  uploadWorkFormPhotos: (...args: unknown[]) => mockUploadPhotos(...args),
  deleteWorkFormPhotos: (...args: unknown[]) => mockDeletePhotos(...args),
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
    SBSTOMME_WHATSAPP_FLOW_MODE: "published",
    PRIVATE_KEY: Buffer.from(
      privateKey.export({ type: "pkcs8", format: "pem" }),
    ).toString("base64"),
    PASSPHRASE: "",
  };
  mockAccess.mockResolvedValue({
    actor: worker,
    organizationId: scope.organizationId,
  });
  mockTx.sitediaryrecords.findFirst.mockResolvedValue(null);
  mockTx.sitediaryrecords.create.mockResolvedValue({ diaryNumber: 8123 });
  mockUploadPhotos.mockResolvedValue([]);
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
            {
              id: "p3",
              code: "B12",
              name: "Kolonnas",
              kind: "work",
              unit: "gab.",
              plannedQuantity: 12,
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
  const report = {
    work_date: "2026-12-14",
    hours: "8",
    minutes: "15",
    work: result.data.works[0].id,
    location: result.data.locations[0].id,
    quantity: "3,5",
    quantity_kind: "units",
  };
  return {
    result,
    submit: (data: Record<string, unknown> = {}) =>
      exchange(
        {
          action: "data_exchange",
          screen: workScreen.id,
          data: { ...report, ...data },
        },
        token,
      ),
    confirm: (confirmation: string, data: Record<string, unknown> = {}) =>
      exchange(
        {
          action: "data_exchange",
          screen: "REPORT_PREVIEW",
          data: { ...report, ...data, confirmation },
        },
        token,
      ),
  };
}

it("opens the configured project form and validates a ten-photo preview with real encrypted envelopes", async () => {
  const { result, submit } = await startReport();
  expect(result.data).toMatchObject({
    project: "Testa projekts",
    default_quantity_kind: "units",
    durations: expect.arrayContaining([
      { id: "450", title: "7 h 30 min" },
      { id: "custom", title: "Cits ilgums" },
    ]),
    works_with_quantity: [
      {
        id: expect.any(String),
        title: "B11 · Montāža",
        description: "m²",
        "on-select-action": {
          name: "update_data",
          payload: { quantity_label: "Apjoms (m²)", whole_units: false },
        },
      },
      {
        id: expect.any(String),
        title: "B12 · Kolonnas",
        description: "gab.",
        "on-select-action": {
          name: "update_data",
          payload: { quantity_label: "Apjoms (gab.)", whole_units: true },
        },
      },
    ],
    locations: [{ id: expect.any(String), title: "2. stāvs" }],
  });
  expect(result.data.works).toEqual([
    {
      id: result.data.works_with_quantity[0].id,
      title: "B11 · Montāža",
      description: "m²",
    },
    {
      id: result.data.works_with_quantity[1].id,
      title: "B12 · Kolonnas",
      description: "gab.",
    },
  ]);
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
    confirmation: expect.any(String),
  });
});

it("shows a long Forma 2 work name in the picker description and after selection", async () => {
  const name = "Saliekamo dzelzsbetona kolonnu montāža un nostiprināšana";
  const fullName = `B12 · ${name}`;
  mockTx.analytics.findUnique.mockResolvedValue({
    currentWeekProgress: {
      [DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY]: {
        document: {
          id: "doc",
          positions: [
            {
              id: "p1",
              code: "B12",
              name,
              kind: "work",
              unit: "m²",
              plannedQuantity: 40,
            },
          ],
        },
      },
    },
  });

  const { result, submit } = await startReport();
  const [option] = result.data.work_options;
  expect(Array.from(option.title)).toHaveLength(30);
  expect(option).toMatchObject({
    id: result.data.works_with_quantity[0].id,
    description: `m² · ${name}`,
    "on-select-action": {
      name: "update_data",
      payload: {
        selected_work_name: fullName,
        show_selected_work_name: true,
        quantity_label: "Apjoms (m²)",
      },
    },
  });
  expect(result.data.show_selected_work_name).toBe(false);
  await expect(submit({ quantity: "41" })).resolves.toMatchObject({
    screen: "WORK_REPORT",
    data: {
      selected_work_name: fullName,
      show_selected_work_name: true,
      error_message: expect.any(String),
    },
  });
  await expect(submit()).resolves.toMatchObject({
    screen: "REPORT_PREVIEW",
    data: { work_and_quantity: `${fullName}\n3,5 m²` },
  });
});

it("prefills the Riga date after midnight even while UTC is on the previous day", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-14T22:30:00.000Z") });
  try {
    const { result } = await startReport();
    expect(result.data.default_date).toBe("2026-12-15");
  } finally {
    jest.useRealTimers();
  }
});

it("confirms a quick duration and whole percent from the current form", async () => {
  const { submit, confirm } = await startReport();
  const values = {
    duration_choice: "450",
    hours: null,
    minutes: null,
    quantity_kind: "percent",
    percent_quantity: "25",
  };
  const preview = await submit(values);
  expect(preview).toMatchObject({
    screen: "REPORT_PREVIEW",
    data: {
      date_and_time: "2026-12-14 · 7 h 30 min",
      work_and_quantity: "B11 · Montāža\n25 %",
    },
  });
  const receipt = await confirm(preview.data.confirmation, values);
  expect(receipt.screen).toBe("REPORT_SAVED");
  expect(mockTx.sitediaryrecords.create).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        TimeInvolved: 7.5,
        Amounts: 25,
        Units: "%",
      }),
    }),
  );
});

it("validates the selected task's unit and planned quantity with a custom duration", async () => {
  const { result, submit } = await startReport();
  const values = {
    duration_choice: "custom",
    hours: "1",
    minutes: "7",
    work: result.data.works[1].id,
    quantity: null,
  };

  await expect(
    submit({ ...values, count_quantity: "3,5" }),
  ).resolves.toMatchObject({
    screen: "WORK_REPORT",
    data: {
      error_message: "Mērvienībai gab. ievadiet veselu skaitli.",
      default_date: "2026-12-14",
      whole_units: true,
    },
  });
  await expect(
    submit({ ...values, count_quantity: "13" }),
  ).resolves.toMatchObject({
    screen: "WORK_REPORT",
    data: { error_message: "Apjoms pārsniedz šīs pozīcijas plānu (12 gab.)." },
  });
  await expect(
    submit({ ...values, count_quantity: "3" }),
  ).resolves.toMatchObject({
    screen: "REPORT_PREVIEW",
    data: {
      date_and_time: "2026-12-14 · 1 h 7 min",
      work_and_quantity: "B12 · Kolonnas\n3 gab.",
    },
  });
});

it("saves the confirmed hours, work, quantity and photo together once for the locked project", async () => {
  const { submit, confirm } = await startReport();
  const photos = [{ media_id: "photo-1" }];
  const file = { key: "attachment-1", url: "https://utfs.io/f/attachment-1" };
  mockUploadPhotos.mockResolvedValue([file]);

  const preview = await submit({ photos });
  expect(preview.screen).toBe("REPORT_PREVIEW");
  expect(mockTx.sitediaryrecords.create).not.toHaveBeenCalled();

  const receipt = await confirm(preview.data.confirmation, { photos });
  expect(receipt).toMatchObject({
    screen: "REPORT_SAVED",
    data: { diary_number: "8123" },
  });
  expect(flow.routing_model.REPORT_PREVIEW).toContain(receipt.screen);
  expect(mockTx.sitediaryrecords.create).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        id: expect.any(String),
        organizationId: scope.organizationId,
        siteId: scope.siteId,
        workerId: scope.workerId,
        Date: new Date("2026-12-14T00:00:00.000Z"),
        Works: "Montāža",
        Location: "2. stāvs",
        TimeInvolved: 8.25,
        WorkersInvolved: 1,
        Amounts: 3.5,
        Units: "m²",
        sbStommeApprovedAt: null,
        evalMetadata: {
          sbStommeWorkForm: {
            documentId: "doc",
            positionId: "p1",
            quantityKind: "units",
          },
        },
        Photos: [file.url],
        photoAttachments: {
          create: [
            expect.objectContaining({
              URL: file.url,
              fileUrl: file.url,
              siteId: scope.siteId,
              organizationId: scope.organizationId,
              workerId: scope.workerId,
            }),
          ],
        },
      }),
    }),
  );
  mockTx.sitediaryrecords.findFirst.mockResolvedValue({ diaryNumber: 8123 });
  await expect(confirm(preview.data.confirmation, { photos })).resolves.toEqual(
    receipt,
  );
  expect(mockTx.sitediaryrecords.create).toHaveBeenCalledTimes(1);
  expect(mockUploadPhotos).toHaveBeenCalledTimes(1);
});

it("requires a fresh preview if the confirmed values differ", async () => {
  const { submit, confirm } = await startReport();
  const preview = await submit();
  const result = await confirm(preview.data.confirmation, { quantity: "4" });
  expect(result).toMatchObject({
    screen: "REPORT_UNAVAILABLE",
    data: { message: expect.stringContaining("ievadi vēlreiz") },
  });
  expect(mockUploadPhotos).not.toHaveBeenCalled();
  expect(mockTx.sitediaryrecords.create).not.toHaveBeenCalled();
});

it("cannot confirm after the pilot worker grant has been revoked", async () => {
  const { submit, confirm } = await startReport();
  const preview = await submit();
  mockAccess.mockResolvedValue(null);
  const result = await confirm(preview.data.confirmation);
  expect(result.screen).toBe("REPORT_UNAVAILABLE");
  expect(mockUploadPhotos).not.toHaveBeenCalled();
  expect(mockTx.sitediaryrecords.create).not.toHaveBeenCalled();
});

it("allows the worker to retry if a selected photo cannot be saved", async () => {
  const { submit, confirm } = await startReport();
  const photos = [{ media_id: "photo-1" }];
  const preview = await submit({ photos });
  mockUploadPhotos.mockRejectedValueOnce(new Error("test photo upload failed"));
  const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
  const result = await confirm(preview.data.confirmation, { photos }).finally(
    () => log.mockRestore(),
  );
  expect(result).toMatchObject({
    screen: "REPORT_PREVIEW",
    data: {
      confirmation: preview.data.confirmation,
      error_message: expect.any(String),
    },
  });
  expect(mockTx.sitediaryrecords.create).not.toHaveBeenCalled();
});

it("exchanges the reviewed values with WorksRecorded on the final action", () => {
  const review = flow.screens.find(({ id }) => id === "REPORT_PREVIEW");
  expect(review?.layout.children.at(-1)).toMatchObject({
    label: "Iesniegt atskaiti",
    "on-click-action": {
      name: "data_exchange",
      payload: {
        confirmation: `\${data.confirmation}`,
        work_date: `\${screen.WORK_REPORT.form.work_date}`,
        duration_choice: `\${screen.WORK_REPORT.form.duration_choice}`,
        count_quantity: `\${screen.WORK_REPORT.form.count_quantity}`,
        percent_quantity: `\${screen.WORK_REPORT.form.percent_quantity}`,
        photos: `\${screen.WORK_REPORT.form.photos}`,
      },
    },
  });
});

it("prefills the date and unit mode and validates percentages in WhatsApp", () => {
  const form = flow.screens[0].layout.children.find(
    ({ type }) => type === "Form",
  );
  if (!form || !("init-values" in form) || !("children" in form))
    throw new Error("Missing work report form");
  expect(form["init-values"]).toMatchObject({
    work_date: `\${data.default_date}`,
    quantity_kind: `\${data.default_quantity_kind}`,
    hours: 0,
    minutes: 0,
  });
  const percent = form.children?.find(
    (component) =>
      "condition" in component &&
      component.condition === `\${form.quantity_kind} == 'percent'`,
  );
  if (!percent || !("then" in percent))
    throw new Error("Missing percent input");
  expect(percent.then).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        name: "percent_quantity",
        "input-type": "number",
        pattern: "^([1-9][0-9]?|100)$",
      }),
    ]),
  );
});

it.each([
  { work_date: "2026-02-29" },
  { hours: "24", minutes: "1" },
  { hours: 0, minutes: 0 },
  { quantity: "4,5,6" },
  { quantity: "41" },
  { quantity: "101", quantity_kind: "percent" },
  { percent_quantity: "5,5", quantity_kind: "percent" },
  { percent_quantity: "0", quantity_kind: "percent" },
  { duration_choice: "1441" },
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
