/** @jest-environment node */

import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  generateKeyPairSync,
  publicEncrypt,
  randomBytes,
} from "node:crypto";
import sharp from "sharp";
import { POST as postInspection } from "@/app/api/webhook/meta/flow/sbstomme/inspection/route";
import { GET as checkDarbinieks, POST as postDarbinieks } from "@/app/api/webhook/meta/flow/sbstomme/darbinieks/route";
import { senderKeyId } from "./whatsapp-flow-provision";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import { buildDarbinieksFlow } from "./darbinieks-flow";
import { DARBINIEKS_TOKEN_PREFIX, darbinieksInvitation, publishedDarbinieksId, toolsDarbinieksId, unifiedDarbinieksId, webMoveDarbinieksId, managerTokenPrefix } from "./darbinieks-session";
import { POST as postDeviation } from "@/app/api/webhook/meta/flow/sbstomme/deviation/route";
import { POST } from "@/app/api/webhook/meta/flow/sbstomme/route";
import { DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY } from "@/flows/default-construction/lib/forma2-analytics";
import { DEIVIDS_ORGANIZATION_ID } from "@/lib/client-flows/constants";
import { sendMetaGraphMessage } from "@/lib/utils/whatsapp-helpers/meta/sender";
import { runWithMetaReplyContext } from "@/lib/utils/whatsapp-helpers/shared/sender";
import {exchangeToolTransfer} from "./tool-inventory/transfer-endpoint";
import { handleSbStommeManager, handleSbStommeWhatsapp, tryOpenManagerTools, tryOpenManagerInspection } from "./backend";
import {
  inspectionProblemOptions,
  inspectionToday,
  inspectionWeek,
} from "./inspection-fields";
import inspectionFlow from "./inspection-flow.json";
import { deviationText } from "./deviation-copy";
import deviationFlow from "./deviation-report.json";
import { SB_STOMME_FORMA2_NONCONFORMITIES_KEY } from "./forma2-nonconformities";
import { handleWorkFormEnvelope } from "./work-form-endpoint";
import { issueWorkFormToken } from "./work-form-token";
import flow from "./work-report.lv.json";
import { readWorkerMenuAction } from "./worker-menu-actions";

const mockTx = {
  site: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
  flowAssignment: { findUnique: jest.fn() },
  workers: { findFirst: jest.fn() },
  user: { findFirst: jest.fn(), updateMany: jest.fn() },
  sbStommeProjectMember: { findMany: jest.fn(), findFirst: jest.fn() },
  sbStommeInspection: { findFirst: jest.fn(), create: jest.fn() },
  sbStommeDeviation: { findFirst: jest.fn(), create: jest.fn() },
  sbStommeTool: { findMany: jest.fn(), updateMany:jest.fn(),create:jest.fn() },
  sbStommeToolPhoto: { upsert: jest.fn() },
  sbStommeToolChange: { createMany: jest.fn() },
  sbStommeToolMovement:{createMany:jest.fn(),create:jest.fn()},
  sbStommeToolTransferRequest: {
    create: jest.fn(),
    findFirst: jest.fn(),
    findMany: jest.fn(),
    updateMany: jest.fn(),
  },
  analytics: { findUnique: jest.fn() },
  sitediaryrecords: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
};
const mockAccess = jest.fn();
const mockProjects = jest.fn();
const mockUploadPhotos = jest.fn();
const mockDownloadInstrument = jest.fn();
const mockDeletePhotos = jest.fn();
const mockStartToolPhotoWorkflow = jest.fn();
const mockPhotoBatches = {
  createMany: jest.fn(),
  findUniqueOrThrow: jest.fn(),
  findFirst: jest.fn(),
  findMany: jest.fn(),
  updateMany: jest.fn(),
};

jest.mock("workflow/api", () => ({
  start: (...args: unknown[]) => mockStartToolPhotoWorkflow(...args),
}));
jest.mock("@/workflows/sbstomme-tool-photos", () => ({
  readToolPhotoBatchWorkflow: jest.fn(),
}));

jest.mock("@/lib/utils/db", () => ({
  prisma: {
    $transaction: (task: (tx: typeof mockTx) => unknown) => task(mockTx),
    get site() {
      return mockTx.site;
    },
    get workers() {
      return mockTx.workers;
    },
    get flowAssignment() {
      return mockTx.flowAssignment;
    },
    get user() { return mockTx.user; },
    get sbStommeProjectMember() { return mockTx.sbStommeProjectMember; },
    get sbStommeInspection() { return mockTx.sbStommeInspection; },
    get sbStommeDeviation() {
      return mockTx.sbStommeDeviation;
    },
    get sbStommeTool() { return mockTx.sbStommeTool; },
    get sbStommeToolPhotoBatch() { return mockPhotoBatches; },
    get sbStommeToolTransferRequest() { return mockTx.sbStommeToolTransferRequest; },
    get analytics() {
      return mockTx.analytics;
    },
    get sitediaryrecords() {
      return mockTx.sitediaryrecords;
    },
  },
}));

jest.mock("./access", () => ({
  ...jest.requireActual("./access"),
  approvedActor: (...args: unknown[]) => mockAccess(...args),
  listSbStommeWorkerProjects: (...args: unknown[]) =>
    mockProjects(...args),
}));

jest.mock("./work-form-photos", () => ({
  ...jest.requireActual("./work-form-photos"),
  downloadWorkFormPhoto: (...args: unknown[]) => mockDownloadInstrument(...args),
  uploadWorkFormPhotos: (...args: unknown[]) => mockUploadPhotos(...args),
  deleteWorkFormPhotos: (...args: unknown[]) => mockDeletePhotos(...args),
}));

jest.mock("@/lib/utils/whatsapp-helpers/meta/sender", () => ({
  sendMetaGraphMessage: jest.fn(),
  buildMetaRecipientPayload: (to: string) => ({ to }),
}));

jest.mock("@/lib/utils/whatsapp-helpers/shared/projectSelector", () => ({
  handleProjectSelector: jest.fn(),
}));

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const config = { appSecret: "fake-app-secret", flowId: "12345" };
const workScreen = flow.screens.find(({ id }) => id === "WORK_REPORT");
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
    SBSTOMME_WHATSAPP_DEVIATION_FLOW_ID: "",
    SBSTOMME_WHATSAPP_DEVIATION_FLOW_MODE: "draft",
    SBSTOMME_WHATSAPP_INSPECTION_FLOW_ID: "",
    SBSTOMME_WHATSAPP_INSPECTION_FLOW_MODE: "draft",
    PRIVATE_KEY: Buffer.from(
      privateKey.export({ type: "pkcs8", format: "pem" }),
    ).toString("base64"),
    PASSPHRASE: "",
  };
  mockAccess.mockResolvedValue({
    actor: worker,
    organizationId: scope.organizationId,
  });
  mockProjects.mockResolvedValue([
    { id: scope.siteId, name: "Testa projekts", language: "lv" },
  ]);
  mockTx.sitediaryrecords.findFirst.mockResolvedValue(null);
  mockTx.sitediaryrecords.findMany.mockResolvedValue([]);
  mockTx.sitediaryrecords.create.mockResolvedValue({ diaryNumber: 8123 });
  mockTx.sbStommeToolTransferRequest.findMany.mockResolvedValue([]);
  mockUploadPhotos.mockResolvedValue([]);
  mockTx.site.findUnique.mockResolvedValue({
    name: "Testa projekts",
    siteDiaryRecordsMap: { Location: { DropDownOptions: { floor: "2. stāvs" } } },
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

function mockAreaPlan(plannedQuantity: number | null) {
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
              plannedQuantity,
            },
          ],
        },
      },
    },
  });
}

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
  status = 200,
  endpoint = POST,
) {
  const encrypted = encodeRequest({
    version: flow.data_api_version,
    flow_token: token,
    ...payload,
  });
  const result = await endpoint(
    new Request("http://localhost/api/webhook/meta/flow/sbstomme", {
      method: "POST",
      body: encrypted.rawBody.toString("utf8"),
      headers: { "x-hub-signature-256": encrypted.signature },
    }),
  );
  expect(result.status).toBe(status);
  const body = await result.text();
  if (status === 200) return encrypted.decodeResponse(body);
  if (status === 427)
    expect(result.headers.get("content-type")).toContain("application/json");
  return body ? JSON.parse(body) : null;
}

async function openWorkScreen(token: string) {
  const chooser = await exchange({ action: "INIT" }, token);
  expect(chooser.screen).toBe("PROJECT_SELECT");
  expect(chooser.data.projects).toHaveLength(1);
  expect(chooser.data.init_values).toEqual({
    project_id: chooser.data.projects[0].id,
  });
  return exchange(
    {
      action: "data_exchange",
      screen: chooser.screen,
      data: chooser.data.init_values,
    },
    token,
  );
}

async function startReport(token = issueWorkFormToken(scope, config)) {
  const result = await openWorkScreen(token);
  if (!workScreen) throw new Error("Missing work report screen");
  expect(result.screen).toBe(workScreen.id);
  const report = {
    project_token: result.data.project_token,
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

type TestDiaryEntry = {
  id: string;
  diaryNumber: number;
  siteId: string;
  organizationId: string;
  workerId: string | null;
  userId?: string;
  Date: Date;
  Works: string;
  Amounts: number;
  Comments?: string | null;
  evalMetadata?: unknown;
  Photos: string[];
  sbStommeApprovedAt: Date | null;
  sbStommeApprovedByUserId: string | null;
  archivedAt: Date | null;
  createdAt: Date;
};

function captureDiary() {
  const entries: TestDiaryEntry[] = [];
  function matching(
    entry: TestDiaryEntry,
    where: Record<string, unknown>,
  ): boolean {
    return Object.entries(where).every(([key, value]) => {
      if (key === "OR" && Array.isArray(value))
        return value.some((condition) => matching(entry, condition));
      if (key === "AND" && Array.isArray(value))
        return value.every((condition) => matching(entry, condition));
      if (key === "evalMetadata") return true;
      if (key === "diaryNumber" && typeof value === "object" && value)
        return entry.diaryNumber < (value as { lt: number }).lt;
      if (key === "createdAt" && typeof value === "object" && value) {
        const { gte, lt } = value as { gte: Date; lt: Date };
        return entry.createdAt >= gte && entry.createdAt < lt;
      }
      if (typeof value === "object" && value && "not" in value)
        return entry[key as keyof TestDiaryEntry] !== value.not;
      if (
        typeof value === "object" &&
        value &&
        "in" in value &&
        Array.isArray(value.in)
      )
        return value.in.includes(entry[key as keyof TestDiaryEntry]);
      return entry[key as keyof TestDiaryEntry] === value;
    });
  }
  mockTx.sitediaryrecords.findFirst.mockImplementation(
    ({ where }) => entries.find((entry) => matching(entry, where)) ?? null,
  );
  mockTx.sitediaryrecords.findMany.mockImplementation(({ where, take }) =>
    entries
      .filter((entry) => matching(entry, where))
      .reverse()
      .slice(0, take),
  );
  mockTx.sitediaryrecords.create.mockImplementation(({ data }) => {
    const entry = {
      ...data,
      diaryNumber: 8123 + entries.length,
      archivedAt: null,
      sbStommeApprovedByUserId: null,
      createdAt: new Date(),
    };
    entries.push(entry);
    return entry;
  });
  mockTx.sitediaryrecords.update.mockImplementation(({ where, data }) => {
    const entry = entries.find((entry) => matching(entry, where));
    if (!entry)
      throw Object.assign(new Error("Missing row"), { code: "P2025" });
    Object.assign(entry, data);
    return entry;
  });
  return entries;
}

async function sendWorkerMessage(
  workerMessage: Parameters<typeof readWorkerMenuAction>[0],
  workerScope: Omit<typeof scope, "siteId"> & { siteId: string | null } = scope,
) {
  const send = jest.mocked(sendMetaGraphMessage);
  const before = send.mock.calls.length;
  const args = {
    principal: { kind: "worker" as const, id: workerScope.workerId },
    organizationId: workerScope.organizationId,
    siteId: workerScope.siteId,
    recipient: "37120000001",
    workerAction: readWorkerMenuAction(workerMessage),
  };
  await runWithMetaReplyContext({ businessPhoneNumberId: "test-phone" }, () =>
    handleSbStommeWhatsapp(args),
  );
  expect(send.mock.calls).toHaveLength(before + 1);
  return send.mock.calls[before][0].body.interactive as
    | {
        type: string;
        action: {
          parameters?: { flow_token: string };
          buttons?: unknown[];
          sections?: { rows: { id: string; description?: string }[] }[];
        };
      }
    | undefined;
}

function tap(type: "button_reply" | "list_reply", id: string) {
  return { type: "interactive", interactive: { type, [type]: { id } } };
}

function complete(
  flowToken: string,
  diaryNumber: string,
  projectToken?: string,
) {
  return {
    type: "interactive",
    interactive: {
      type: "nfm_reply",
      nfm_reply: {
        name: "flow",
        response_json: JSON.stringify({
          flow_token: flowToken,
          diary_number: diaryNumber,
          ...(projectToken ? { project_token: projectToken } : {}),
        }),
      },
    },
  };
}

function completeReport(flowToken: string, reportNumber: string, projectToken: string) {
  return {
    type: "interactive",
    interactive: {
      type: "nfm_reply",
      nfm_reply: {
        response_json: JSON.stringify({
          flow_token: flowToken,
          report_number: reportNumber,
          project_token: projectToken,
        }),
      },
    },
  };
}

it.each([
  ["DEVIATION", deviationFlow],
  ["INSPECTION", inspectionFlow],
] as const)("only sends the report receipt payload from the saved screen (%s)", (prefix, definition) => {
  const saved = definition.screens.find(({ id }) => id === `${prefix}_SAVED`);
  const unavailable = definition.screens.find(({ id }) => id === `${prefix}_UNAVAILABLE`);
  expect(saved?.layout.children.at(-1)).toMatchObject({
    "on-click-action": {
      name: "complete",
      payload: {
        project_token: "${data.project_token}",
        report_number: "${data.report_number}",
      },
    },
  });
  expect(unavailable?.layout.children.at(-1)).toMatchObject({
    "on-click-action": { name: "complete", payload: {} },
  });
});

it.each([scope.siteId, null])(
  "opens the routing model's entry screen when one project is available (token site %s)",
  async (siteId) => {
    const token = issueWorkFormToken({ ...scope, siteId }, config);
    const opened = await exchange({ action: "INIT" }, token);
    const incoming = Object.values(flow.routing_model).flat();
    expect(incoming).not.toContain(opened.screen);
    expect(opened).toMatchObject({
      screen: "PROJECT_SELECT",
      data: {
        projects: [{ id: scope.siteId, title: "Testa projekts" }],
        init_values: { project_id: scope.siteId },
      },
    });
    expect(mockTx.analytics.findUnique).not.toHaveBeenCalled();
  },
);

it("keeps an edit invitation on its own project at the entry screen", async () => {
  captureDiary();
  const report = await startReport();
  const preview = await report.submit();
  const receipt = await report.confirm(preview.data.confirmation);
  const project = { id: scope.siteId, name: "Testa projekts", language: "lv" };
  mockProjects.mockResolvedValue([
    project,
    { id: "another-pilot", name: "Otrs projekts", language: "lv" },
  ]);
  const edit = await sendWorkerMessage(
    tap("button_reply", `sbstomme:edit:${receipt.data.diary_number}`),
  );
  const token = edit?.action.parameters?.flow_token;
  if (!token) throw new Error("Missing edit invitation");
  mockTx.sitediaryrecords.findFirst.mockClear();
  mockTx.analytics.findUnique.mockClear();
  const opened = await exchange({ action: "INIT" }, token);
  expect(opened).toMatchObject({
    screen: "PROJECT_SELECT",
    data: {
      projects: [{ id: project.id, title: project.name }],
      init_values: { project_id: project.id },
    },
  });
  const wrongProject = await exchange(
    {
      action: "data_exchange",
      screen: "PROJECT_SELECT",
      data: { project_id: "another-pilot" },
    },
    token,
  );
  expect(wrongProject).toMatchObject({
    screen: "PROJECT_SELECT",
    data: {
      show_error: true,
      projects: [{ id: project.id }],
      init_values: { project_id: project.id },
    },
  });
  expect(mockTx.sitediaryrecords.findFirst).toHaveBeenCalledTimes(1);
  expect(mockTx.analytics.findUnique).not.toHaveBeenCalled();
});

it("lets an unassigned organization worker report in two MyOrg projects on the same day", async () => {
  const diary = captureDiary();
  const workerScope = {
    organizationId: DEIVIDS_ORGANIZATION_ID,
    siteId: null,
    workerId: "myorg-worker",
  };
  const projects = [
    {
      id: "pilot-a",
      name: "MyOrg A",
      work: "Montāža",
      location: "A stāvs",
      unit: "m²",
      date: "2026-12-15",
      quantity: "8",
    },
    {
      id: "pilot-b",
      name: "MyOrg B",
      work: "Kolonnas",
      location: "B zona",
      unit: "gab",
      date: "2026-12-15",
      quantity: "4",
    },
  ];
  const actualAccess = jest.requireActual<typeof import("./access")>("./access");
  mockProjects.mockImplementation(actualAccess.listSbStommeWorkerProjects);
  mockAccess.mockImplementation(actualAccess.approvedActor);
  mockTx.sbStommeProjectMember.findMany.mockResolvedValue([]);
  mockTx.sbStommeProjectMember.findFirst.mockResolvedValue(null);
  mockTx.flowAssignment.findUnique.mockImplementation(async ({ where }) =>
    where.organizationId === workerScope.organizationId
      ? { organizationId: where.organizationId, flowModuleKey: "sbstomme-construction", enabled: true }
      : null,
  );
  mockTx.workers.findFirst.mockImplementation(async ({ where }) =>
    where.id === workerScope.workerId &&
      (where.organizationId === workerScope.organizationId ||
        where.OR?.some(({ organizationId }: { organizationId?: string }) => organizationId === workerScope.organizationId))
      ? { whatsappLanguage: "lv" }
      : null,
  );
  let movedProject: string | null = null;
  mockTx.site.findMany.mockImplementation(async ({ where }) =>
    where.organizationId === workerScope.organizationId
      ? projects.filter(({ id }) => id !== movedProject)
      : [{ id: "foreign", name: "Other company" }],
  );
  mockTx.site.findUnique.mockImplementation(async ({ where }) => {
    const project = projects.find(({ id }) => id === where.id);
    return (
      project && {
        organizationId: project.id === movedProject ? "foreign-org" : workerScope.organizationId,
        name: project.name,
        siteDiaryRecordsMap: {
          Location: { DropDownOptions: { floor: project.location } },
        },
        sitediarysettings: {
          schema: JSON.stringify([{ type: "Location", name: "Ground floor" }]),
        },
      }
    );
  });
  mockTx.analytics.findUnique.mockImplementation(async ({ where }) => {
    const project = projects.find(({ id }) => id === where.siteId);
    return (
      project && {
        currentWeekProgress: {
          [DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY]: {
            document: {
              id: `${project.id}-estimate`,
              positions: [
                {
                  id: `${project.id}-work`,
                  kind: "work",
                  unit: project.unit,
                  name: project.work,
                  plannedQuantity: 10,
                },
              ],
            },
          },
        },
      }
    );
  });

  async function openProjects() {
    const invitation = await sendWorkerMessage(
      tap("button_reply", "sbstomme:new"),
      workerScope,
    );
    expect(invitation?.type).toBe("flow");
    const token = invitation?.action.parameters?.flow_token;
    if (!token) throw new Error("Expected worker form token");
    const chooser = await exchange({ action: "INIT" }, token);
    expect(chooser).toMatchObject({
      screen: "PROJECT_SELECT",
      data: { projects: projects.map(({ id, name }) => ({ id, title: name })) },
    });
    expect(chooser.data.init_values).toEqual({});
    expect(chooser.data).not.toHaveProperty("works");
    return token;
  }

  const rootA = await openProjects();
  const forbidden = await exchange(
    {
      action: "data_exchange",
      screen: "PROJECT_SELECT",
      data: { project_id: "foreign" },
    },
    rootA,
  );
  expect(forbidden.screen).toBe("PROJECT_SELECT");
  expect(forbidden.data.init_values).toEqual({});
  expect(mockTx.analytics.findUnique).not.toHaveBeenCalled();

  const formA = await exchange(
    {
      action: "data_exchange",
      screen: "PROJECT_SELECT",
      data: { project_id: "pilot-a" },
    },
    rootA,
  );
  expect(
    await exchange({ action: "BACK", screen: "PROJECT_SELECT" }, rootA),
  ).toMatchObject({
    screen: "PROJECT_SELECT",
    data: { projects: projects.map(({ id, name }) => ({ id, title: name })) },
  });
  const rootB = await openProjects();
  const formB = await exchange(
    {
      action: "data_exchange",
      screen: "PROJECT_SELECT",
      data: { project_id: "pilot-b" },
    },
    rootB,
  );
  expect(formA).toMatchObject({
    screen: "WORK_REPORT",
    data: {
      project: "MyOrg A",
      works: [{ title: "Montāža" }],
      locations: [{ title: "A stāvs" }],
    },
  });
  expect(formB).toMatchObject({
    screen: "WORK_REPORT",
    data: {
      project: "MyOrg B",
      works: [{ title: "Kolonnas" }],
      locations: [{ title: "B zona" }],
    },
  });
  expect(formA.data.works[0].id).not.toBe(formB.data.works[0].id);
  const reportInput = (form: typeof formA, amount: string) => ({
    project_token: form.data.project_token,
    work_date: projects[0].date,
    duration_choice: "120",
    work: form.data.works[0].id,
    location: form.data.locations[0].id,
    quantity: amount,
    count_quantity: amount,
    quantity_kind: "units",
  });
  const valuesA = reportInput(formA, projects[0].quantity);
  const valuesB = reportInput(formB, projects[1].quantity);
  expect(
    (
      await exchange(
        { action: "data_exchange", screen: "WORK_REPORT", data: valuesB },
        rootA,
      )
    ).screen,
  ).toBe("REPORT_UNAVAILABLE");
  for (const [token, values] of [
    [rootA, valuesA],
    [rootB, valuesB],
  ] as const) {
    const preview = await exchange(
      { action: "data_exchange", screen: "WORK_REPORT", data: values },
      token,
    );
    expect(preview.screen).toBe("REPORT_PREVIEW");
    const confirmation = {
      action: "data_exchange",
      screen: "REPORT_PREVIEW",
      data: { ...values, confirmation: preview.data.confirmation },
    };
    if (token === rootB) {
      movedProject = "pilot-b";
      expect(await exchange(confirmation, token)).toMatchObject({
        screen: "REPORT_UNAVAILABLE",
      });
      expect(diary).toHaveLength(1);
      movedProject = null;
    }
    const sentMessages = jest.mocked(sendMetaGraphMessage).mock.calls.length;
    const saved = await exchange(confirmation, token);
    expect(saved).toMatchObject({
      screen: "REPORT_SAVED",
      data: { project_token: values.project_token },
    });
    expect(sendMetaGraphMessage).toHaveBeenCalledTimes(sentMessages);
    expect(
      await sendWorkerMessage(
        complete(token, saved.data.diary_number, saved.data.project_token),
        workerScope,
      ),
    ).toEqual(submittedMenu);
  }

  expect(diary).toMatchObject(
    projects.map(({ id, work, date, quantity, location }) => ({
      siteId: id,
      organizationId: DEIVIDS_ORGANIZATION_ID,
      workerId: workerScope.workerId,
      Works: work,
      Location: location,
      Date: new Date(`${date}T00:00:00Z`),
      Amounts: Number(quantity),
      TimeInvolved: 2,
      sbStommeApprovedAt: null,
    })),
  );
  const list = await sendWorkerMessage(
    tap("button_reply", "sbstomme:list"),
    workerScope,
  );
  expect(list?.action.sections?.[0].rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: "sbstomme:view:8123",
        description: expect.stringMatching(/MyOrg A.*Gaida apstiprinājumu/u),
      }),
      expect.objectContaining({
        id: "sbstomme:view:8124",
        description: expect.stringMatching(/MyOrg B.*Gaida apstiprinājumu/u),
      }),
    ]),
  );
  const edit = await sendWorkerMessage(
    tap("button_reply", "sbstomme:edit:8124"),
    workerScope,
  );
  const editToken = edit?.action.parameters?.flow_token;
  if (!editToken) throw new Error("Missing project B edit token");
  expect(await openWorkScreen(editToken)).toMatchObject({
    screen: "WORK_REPORT",
    data: { project: "MyOrg B", init_values: { count_quantity: 4 } },
  });
  expect(mockTx.sbStommeProjectMember.findMany).not.toHaveBeenCalled();
  expect(mockTx.sbStommeProjectMember.findFirst).not.toHaveBeenCalled();
});

const mainMenu = {
  type: "button",
  body: { text: "Ko vēlies darīt?" },
  action: {
    buttons: [
      { type: "reply", reply: { id: "sbstomme:new", title: "Iesniegt darbu" } },
      { type: "reply", reply: { id: "sbstomme:list", title: "Mani ieraksti" } },
    ],
  },
};

const submittedMenu = {
  ...mainMenu,
  body: { text: "Paldies, darbs ir iesniegts." },
};

it.each([false, true])(
  "keeps the assigned inspection action after saving and editing reports (deviation enabled: %s)",
  async (deviationEnabled) => {
    process.env.SBSTOMME_WHATSAPP_INSPECTION_FLOW_ID = "67891";
    if (deviationEnabled)
      process.env.SBSTOMME_WHATSAPP_DEVIATION_FLOW_ID = "67890";
    mockTx.sbStommeProjectMember.findMany.mockResolvedValue([
      { siteId: scope.siteId },
    ]);
    captureDiary();
    const menuMessage = { type: "text", text: { body: "Izvēlne" } };
    const menu = await sendWorkerMessage(menuMessage);
    expect(menu?.type).toBe(deviationEnabled ? "list" : "button");
    expect(JSON.stringify(menu?.action)).toContain("sbstomme:inspection");

    const invitation = await sendWorkerMessage(
      tap("button_reply", "sbstomme:new"),
    );
    const token = invitation?.action.parameters?.flow_token;
    if (!token) throw new Error("Missing initial form token");
    const report = await startReport(token);
    const preview = await report.submit();
    const receipt = await report.confirm(preview.data.confirmation);
    expect(receipt.screen).toBe("REPORT_SAVED");
    expect(
      await sendWorkerMessage(complete(token, receipt.data.diary_number)),
    ).toEqual({
      ...menu,
      body: { text: "Paldies, darbs ir iesniegts." },
    });

    const edit = await sendWorkerMessage(
      tap("button_reply", `sbstomme:edit:${receipt.data.diary_number}`),
    );
    const editToken = edit?.action.parameters?.flow_token;
    if (!editToken) throw new Error("Missing edit form token");
    const editing = await startReport(editToken);
    const changed = { quantity: "4" };
    const editPreview = await editing.submit(changed);
    const edited = await editing.confirm(
      editPreview.data.confirmation,
      changed,
    );
    expect(edited.screen).toBe("REPORT_SAVED");
    const completion = complete(editToken, receipt.data.diary_number);
    expect(await sendWorkerMessage(completion)).toEqual({
      ...menu,
      body: { text: "Labojums saglabāts" },
    });

    mockTx.sbStommeProjectMember.findMany.mockResolvedValue([]);
    const menuWithoutInspection = await sendWorkerMessage(menuMessage);
    expect(JSON.stringify(menuWithoutInspection?.action)).not.toContain(
      "sbstomme:inspection",
    );
    expect(await sendWorkerMessage(completion)).toEqual({
      ...menuWithoutInspection,
      body: { text: "Labojums saglabāts" },
    });
  },
);

it.each(["pending", "approved while open", "approved during save"] as const)(
  "accepts a WhatsApp report and handles editing the same entry (%s)",
  async (state) => {
    const approvedWhileOpen = state !== "pending";
    mockTx.workers.findFirst.mockResolvedValue({
      name: "Jānis",
      surname: "Testa",
    });
    const entries = captureDiary();
    expect(
      await sendWorkerMessage({ type: "text", text: { body: "Sveiki" } }),
    ).toEqual(mainMenu);

    const form = await sendWorkerMessage(tap("button_reply", "sbstomme:new"));
    expect(form?.type).toBe("flow");
    const createToken = form?.action.parameters?.flow_token;
    if (!createToken) throw new Error("Missing initial form token");
    const report = await startReport(createToken);
    const file = { key: "attachment-1", url: "https://utfs.io/f/attachment-1" };
    mockUploadPhotos.mockResolvedValueOnce([file]);
    const values = { quantity: "12", photos: [{ media_id: "photo-1" }] };
    const preview = await report.submit(values);
    const saved = await report.confirm(preview.data.confirmation, values);
    expect(saved).toMatchObject({
      screen: "REPORT_SAVED",
      data: { diary_number: "8123" },
    });
    expect(await sendWorkerMessage(complete(createToken, "8123"))).toEqual(
      submittedMenu,
    );

    const list = await sendWorkerMessage(tap("button_reply", "sbstomme:list"));
    expect(list).toMatchObject({
      type: "list",
      action: {
        sections: [
          {
            rows: expect.arrayContaining([
              {
                id: "sbstomme:view:8123",
                title: expect.stringContaining("8123"),
                description: expect.stringMatching(
                  /14\.12\.2026.*Montāža.*Gaida apstiprinājumu/,
                ),
              },
            ]),
          },
        ],
      },
    });

    const detail = await sendWorkerMessage(
      tap("list_reply", "sbstomme:view:8123"),
    );
    expect(detail?.action.buttons).toContainEqual({
      type: "reply",
      reply: { id: "sbstomme:edit:8123", title: "Labot" },
    });
    const edit = await sendWorkerMessage(
      tap("button_reply", "sbstomme:edit:8123"),
    );
    expect(edit?.type).toBe("flow");
    const editToken = edit?.action.parameters?.flow_token;
    if (!editToken) throw new Error("Missing edit form token");
    const editing = await startReport(editToken);
    expect(editing.result.data).toMatchObject({
      form_title: "Labot ierakstu Nr. 8123",
      saved_photos: "Jau pievienotie fotoattēli (1)",
      show_saved_photos: true,
      init_values: {
        work_date: "2026-12-14",
        location: report.result.data.locations[0].id,
        work: report.result.data.works[0].id,
        quantity: "12",
        hours: 8,
        minutes: 15,
        duration_choice: "custom",
      },
    });
    const changedValues = {
      ...editing.result.data.init_values,
      quantity: "10",
    };
    const review = await editing.submit(changedValues);
    expect(review).toMatchObject({
      screen: "REPORT_PREVIEW",
      data: { work_and_quantity: expect.stringContaining("10 m²") },
    });
    const approve = () => {
      entries[0].sbStommeApprovedAt = new Date("2026-12-15T10:00:00Z");
      entries[0].sbStommeApprovedByUserId = "manager";
    };
    if (state === "approved while open") approve();
    if (state === "approved during save") {
      mockTx.sitediaryrecords.update.mockImplementationOnce(() => {
        approve();
        throw Object.assign(new Error("Concurrent update"), { code: "P2034" });
      });
    }

    const edited = await editing.confirm(
      review.data.confirmation,
      changedValues,
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      diaryNumber: 8123,
      Amounts: approvedWhileOpen ? 12 : 10,
      workerId: scope.workerId,
      Photos: [file.url],
    });
    if (approvedWhileOpen) {
      expect(edited).toMatchObject({
        screen: "REPORT_UNAVAILABLE",
        data: {
          title: "Ieraksts apstiprināts",
          message:
            "Ieraksts Nr. 8123\nIeraksts jau ir apstiprināts. To vairs nevar labot.",
          close_label: "Atgriezties čatā",
        },
      });
      expect(await exchange({ action: "INIT" }, editToken, 427)).toEqual({
        error_msg: edited.data.message,
      });
      expect(mockTx.sitediaryrecords.update).toHaveBeenCalledTimes(
        state === "approved during save" ? 1 : 0,
      );
      expect(entries[0].sbStommeApprovedByUserId).toBe("manager");
    } else {
      expect(entries[0].evalMetadata).toMatchObject({
        sbStommeEditHistory: [
          {
            actor: { kind: "worker", id: scope.workerId, name: "Jānis Testa" },
            changes: [{ field: "quantity", before: "12 m²", after: "10 m²" }],
          },
        ],
      });
      expect(edited).toMatchObject({
        screen: "REPORT_SAVED",
        data: {
          diary_number: "8123",
          title: "Labojums saglabāts",
          changes: "Apjoms · 12 m² → 10 m²",
          show_changes: true,
        },
      });
      expect(
        await editing.confirm(review.data.confirmation, changedValues),
      ).toEqual(edited);
      expect(mockTx.sitediaryrecords.update).toHaveBeenCalledTimes(1);
      expect(await sendWorkerMessage(complete(editToken, "8123"))).toEqual({
        ...mainMenu,
        body: { text: "Labojums saglabāts" },
      });
    }
  },
);

it("creates a fresh report while a previous edit is unfinished or expired", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-15T12:00:00Z") });
  try {
    const entries = captureDiary();
    const first = await startReport();
    const original = { quantity: "12" };
    const preview = await first.submit(original);
    await first.confirm(preview.data.confirmation, original);

    const edit = await sendWorkerMessage(
      tap("button_reply", "sbstomme:edit:8123"),
    );
    const editToken = edit?.action.parameters?.flow_token;
    if (!editToken) throw new Error("Missing edit form token");
    const editing = await startReport(editToken);
    expect(await editing.submit({ quantity: "10" })).toMatchObject({
      screen: "REPORT_PREVIEW",
    });

    jest.advanceTimersByTime(20 * 60_000);
    const launch = await sendWorkerMessage({
      type: "text",
      text: { body: "Darbs" },
    });
    const newToken = launch?.action.parameters?.flow_token;
    if (!newToken) throw new Error("Missing new form token");
    expect(newToken).not.toBe(editToken);
    const fresh = await startReport(newToken);
    expect(fresh.result.data.form_title).toBe("Darba ievade");
    expect(fresh.result.data.init_values).toEqual({
      work_date: "2026-12-15",
      quantity_kind: "units",
      hours: 0,
      minutes: 0,
    });

    jest.advanceTimersByTime(11 * 60_000);
    expect(await exchange({ action: "INIT" }, editToken, 427)).toMatchObject({
      error_msg: expect.stringMatching(/Labojuma laiks.*“Mani ieraksti”/),
    });
    const freshValues = { quantity: "7" };
    const freshPreview = await fresh.submit(freshValues);
    expect(
      await fresh.confirm(freshPreview.data.confirmation, freshValues),
    ).toMatchObject({ screen: "REPORT_SAVED", data: { diary_number: "8124" } });
    expect(entries).toMatchObject([
      { diaryNumber: 8123, Amounts: 12 },
      { diaryNumber: 8124, Amounts: 7 },
    ]);
  } finally {
    jest.useRealTimers();
  }
});

it.each([
  [
    "en",
    "Work",
    "Open work form",
    "Work date",
    "Review work report",
    "Report saved",
  ],
  [
    "ru",
    "Работа",
    "Открыть форму",
    "Дата работы",
    "Проверка отчёта",
    "Отчёт сохранён",
  ],
] as const)(
  "opens, reviews and saves the flow in the worker's %s language",
  async (language, command, cta, dateLabel, reviewTitle, savedTitle) => {
    captureDiary();
    mockAccess.mockResolvedValue({
      actor: worker,
      organizationId: scope.organizationId,
      language,
    });
    mockProjects.mockResolvedValue([
      { id: scope.siteId, name: "Testa projekts", language },
    ]);
    const launch = await sendWorkerMessage({
      type: "text",
      text: { body: command },
    });
    const token = launch?.action.parameters?.flow_token;
    if (!token) throw new Error("Missing localized form token");
    expect(launch?.action.parameters).toMatchObject({ flow_cta: cta });
    const report = await startReport(token);
    expect(report.result.data.copy.date).toBe(dateLabel);
    const preview = await report.submit();
    expect(preview.data.title).toBe(reviewTitle);
    expect(await report.confirm(preview.data.confirmation)).toMatchObject({
      screen: "REPORT_SAVED",
      data: { title: savedTitle },
    });
  },
);

it("thanks the worker according to the Riga submission day independently of the work date", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-14T21:59:00Z") });
  try {
    captureDiary();
    const values = { work_date: "2026-12-13" };
    const save = async () => {
      const report = await startReport();
      const preview = await report.submit(values);
      return report.confirm(preview.data.confirmation, values);
    };
    const first = await save();
    jest.advanceTimersByTime(2 * 60_000);
    const nextDay = await save();
    const additional = await save();
    expect(first.data.message).toMatch(/pirmā šodienas/);
    expect(nextDay.data.message).toMatch(/pirmā šodienas/);
    expect(additional.data.message).toBe(
      "Paldies! Arī šī atskaite ir saglabāta.",
    );
  } finally {
    jest.useRealTimers();
  }
});

it("allows three workers to report one quantity without using the remaining budget again", async () => {
  const entries = captureDiary();
  for (const workerId of ["worker", "worker-2", "worker-3"]) {
    const values =
      workerId === "worker-2"
        ? { quantity: "40" }
        : { quantity_kind: "percent", percent_quantity: "100" };
    const report = await startReport(
      issueWorkFormToken({ ...scope, workerId }, config),
    );
    const preview = await report.submit(values);
    expect(
      await report.confirm(preview.data.confirmation, values),
    ).toMatchObject({
      screen: "REPORT_SAVED",
    });
  }
  const next = await startReport();
  expect(next.result.data.work_options[0].description).toBe("m², Atlikums 0");
  expect(await next.submit({ quantity: "1" })).toMatchObject({
    screen: "WORK_REPORT",
    data: { error_message: expect.stringContaining("atlikumu (0 m²)") },
  });
  expect(entries.map(({ workerId, Amounts }) => [workerId, Amounts])).toEqual([
    ["worker", 40],
    ["worker-2", 40],
    ["worker-3", 40],
  ]);
});

it("rechecks the remaining Forma 2 quantity after another report is saved", async () => {
  const entries = captureDiary();
  const first = await startReport();
  const next = await startReport(
    issueWorkFormToken({ ...scope, workerId: "worker-2" }, config),
  );
  const firstValues = { quantity: "25" };
  const nextValues = {
    quantity_kind: "percent",
    percent_quantity: "50",
    work_date: "2026-12-15",
  };
  const firstPreview = await first.submit(firstValues);
  const nextPreview = await next.submit(nextValues);
  expect(nextPreview).toMatchObject({
    screen: "REPORT_PREVIEW",
    data: { work_and_quantity: "B11 · Montāža\n20 m² (50 %)" },
  });

  expect(
    (await first.confirm(firstPreview.data.confirmation, firstValues)).screen,
  ).toBe("REPORT_SAVED");
  expect(
    await next.confirm(nextPreview.data.confirmation, nextValues),
  ).toMatchObject({
    screen: "REPORT_UNAVAILABLE",
    data: { message: expect.stringContaining("atlikumu (15 m²)") },
  });
  expect(entries).toHaveLength(1);
});

it("keeps list pages and edit links scoped to the current worker and pilot", async () => {
  const entries = captureDiary();
  for (let number = 1; number <= 10; number += 1) {
    entries.push({
      id: `own-${number}`,
      ...scope,
      diaryNumber: number,
      archivedAt: null,
      Date: new Date("2026-12-14T00:00:00.000Z"),
      Works: "Montāža",
      Amounts: 12,
      Photos: [],
      sbStommeApprovedAt: null,
      sbStommeApprovedByUserId: null,
      createdAt: new Date(),
    });
  }
  const approved = entries[0];
  approved.sbStommeApprovedAt = new Date("2026-12-15T10:00:00Z");
  approved.sbStommeApprovedByUserId = "manager";
  entries.push(
    {
      ...entries[9],
      id: "other-worker",
      diaryNumber: 11,
      workerId: "other-worker",
    },
    {
      ...entries[9],
      id: "other-project",
      diaryNumber: 12,
      siteId: "other-project",
    },
  );

  expect(
    await sendWorkerMessage({ type: "text", text: { body: " IZVĒLNE " } }),
  ).toEqual(mainMenu);
  expect(await sendWorkerMessage(tap("button_reply", "sbstomme:help"))).toEqual(
    mainMenu,
  );
  expect(
    await sendWorkerMessage(tap("button_reply", "sbstomme:list")),
  ).toMatchObject({
    action: {
      sections: [
        {
          rows: [
            ...[10, 9, 8, 7, 6, 5, 4, 3].map((number) =>
              expect.objectContaining({ id: `sbstomme:view:${number}` }),
            ),
            { id: "sbstomme:before:3", title: "Vecāki ieraksti" },
            { id: "sbstomme:menu", title: "Izvēlne" },
          ],
        },
      ],
    },
  });
  expect(
    await sendWorkerMessage(tap("list_reply", "sbstomme:before:3")),
  ).toMatchObject({
    action: {
      sections: [
        {
          rows: [
            expect.objectContaining({ id: "sbstomme:view:2" }),
            expect.objectContaining({
              id: "sbstomme:view:1",
              description: expect.stringContaining("Apstiprināts"),
            }),
            { id: "sbstomme:menu", title: "Izvēlne" },
          ],
        },
      ],
    },
  });
  const approvedDetails = await sendWorkerMessage(
    tap("list_reply", "sbstomme:view:1"),
  );
  expect(approvedDetails?.action.buttons).toHaveLength(2);
  expect(approvedDetails).toMatchObject({
    body: {
      text: expect.stringContaining(
        "Ieraksts jau ir apstiprināts. To vairs nevar labot.",
      ),
    },
  });
  expect(
    await sendWorkerMessage(tap("button_reply", "sbstomme:edit:1")),
  ).toMatchObject({
    type: "button",
    body: {
      text: "Ieraksts Nr. 1\nIeraksts jau ir apstiprināts. To vairs nevar labot.",
    },
  });
  for (const diaryNumber of [11, 12]) {
    expect(
      await sendWorkerMessage(
        tap("button_reply", `sbstomme:edit:${diaryNumber}`),
      ),
    ).toMatchObject({ body: { text: "Ieraksts nav pieejams." } });
  }
});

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
        description: "m², Atlikums 40",
        "on-select-action": {
          name: "update_data",
          payload: { quantity_label: "Apjoms (m²)", whole_units: false },
        },
      },
      {
        id: expect.any(String),
        title: "B12 · Kolonnas",
        description: "gab., Atlikums 12",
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
      description: "m², Atlikums 40",
    },
    {
      id: result.data.works_with_quantity[1].id,
      title: "B12 · Kolonnas",
      description: "gab., Atlikums 12",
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
  expect(preview.data).toMatchObject({
    project: "Testa projekts",
    date_and_time: "2026-12-14 · 8 h 15 min",
    work_and_quantity: "B11 · Montāža\n3,5 m²",
    location: "2. stāvs",
    photos: "Atlasītie fotoattēli (10)",
    confirmation: expect.any(String),
    error_message: "",
    show_error: false,
  });
});

it("shows the unit, full name and remaining amount in the picker", async () => {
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
  const description = `m², ${name}, Atlikums 40`;
  expect(result.data.works_with_quantity[0].description).toBe(description);
  expect(option).toMatchObject({
    id: result.data.works_with_quantity[0].id,
    description,
    "on-select-action": {
      name: "update_data",
      payload: {
        selected_work_name: fullName,
        show_selected_work_name: false,
        quantity_label: "Apjoms (m²)",
      },
    },
  });
  expect(result.data.show_selected_work_name).toBe(false);
  await expect(submit({ quantity: "41" })).resolves.toMatchObject({
    screen: "WORK_REPORT",
    data: {
      selected_work_name: fullName,
      show_selected_work_name: false,
      error_message: expect.any(String),
      show_error: true,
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

it("previews and saves whole percentages in the selected work's units", async () => {
  const entries = captureDiary();
  const { result, submit, confirm } = await startReport();
  expect(result.data.quantity_modes).toContainEqual({
    id: "percent",
    title: "Procentos no plāna",
  });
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
      work_and_quantity: "B11 · Montāža\n10 m² (25 %)",
    },
  });
  const receipt = await confirm(preview.data.confirmation, values);
  expect(receipt.screen).toBe("REPORT_SAVED");
  expect(entries).toMatchObject([
    {
      TimeInvolved: 7.5,
      Amounts: 10,
      Units: "m²",
      sbStommeApprovedAt: null,
      evalMetadata: { sbStommeWorkForm: { positionId: "p1" } },
    },
  ]);
  expect(await confirm(preview.data.confirmation, values)).toEqual(receipt);

  const next = await startReport();
  expect(next.result.data.work_options[0].description).toBe("m², Atlikums 30");
  await expect(
    next.submit({ ...values, percent_quantity: "50", work_date: "2026-12-15" }),
  ).resolves.toMatchObject({
    screen: "REPORT_PREVIEW",
    data: { work_and_quantity: "B11 · Montāža\n20 m² (50 %)" },
  });
});

it("rounds a percentage of the original plan half up to two decimal places", async () => {
  mockAreaPlan(10.05);
  const entries = captureDiary();
  const { submit, confirm } = await startReport();
  const values = { quantity_kind: "percent", percent_quantity: "10" };
  const preview = await submit(values);
  expect(preview).toMatchObject({
    screen: "REPORT_PREVIEW",
    data: { work_and_quantity: "B11 · Montāža\n1,01 m² (10 %)" },
  });
  expect(await confirm(preview.data.confirmation, values)).toMatchObject({
    screen: "REPORT_SAVED",
  });
  expect(entries).toMatchObject([{ Amounts: 1.01, Units: "m²" }]);
});

it("uses the chosen work's plan and saves decimal results for piece units", async () => {
  const entries = captureDiary();
  const { result, submit, confirm } = await startReport();
  const values = {
    work: result.data.works[1].id,
    quantity_kind: "percent",
    percent_quantity: 10,
  };
  const preview = await submit(values);
  expect(preview).toMatchObject({
    screen: "REPORT_PREVIEW",
    data: { work_and_quantity: "B12 · Kolonnas\n1,2 gab. (10 %)" },
  });
  expect(await confirm(preview.data.confirmation, values)).toMatchObject({
    screen: "REPORT_SAVED",
  });
  expect(entries).toMatchObject([
    {
      Amounts: 1.2,
      Units: "gab.",
      evalMetadata: { sbStommeWorkForm: { positionId: "p3" } },
    },
  ]);
});

it.each([
  [null, /plānotais apjoms/u],
  [0, /plānotais apjoms/u],
  [0.03, /0,01/u],
] as const)(
  "returns a validation message when the plan %s cannot produce a positive rounded quantity",
  async (plannedQuantity, error) => {
    mockAreaPlan(plannedQuantity);
    const { submit } = await startReport();
    expect(
      await submit({ quantity_kind: "percent", percent_quantity: "10" }),
    ).toMatchObject({
      screen: "WORK_REPORT",
      data: { error_message: expect.stringMatching(error) },
    });
  },
);

it("requires a fresh review when the Forma 2 plan changes the confirmed quantity", async () => {
  const { submit, confirm } = await startReport();
  const values = { quantity_kind: "percent", percent_quantity: "50" };
  const preview = await submit(values);
  expect(preview.screen).toBe("REPORT_PREVIEW");
  mockAreaPlan(80);
  expect(await confirm(preview.data.confirmation, values)).toMatchObject({
    screen: "REPORT_UNAVAILABLE",
    data: { message: "Ievade ir mainījusies. Pārbaudiet ievadi vēlreiz." },
  });
  expect(mockTx.sitediaryrecords.create).not.toHaveBeenCalled();
});

it("keeps the saved conversion when editing only the duration after a plan change", async () => {
  const entries = captureDiary();
  const report = await startReport();
  const values = { quantity_kind: "percent", percent_quantity: "25" };
  const preview = await report.submit(values);
  const receipt = await report.confirm(preview.data.confirmation, values);
  mockAreaPlan(80);
  const edit = await sendWorkerMessage(
    tap("button_reply", `sbstomme:edit:${receipt.data.diary_number}`),
  );
  const token = edit?.action.parameters?.flow_token;
  if (!token) throw new Error("Missing edit invitation");
  const editing = await startReport(token);
  expect(editing.result.data.init_values).toMatchObject({
    quantity_kind: "percent",
    percent_quantity: 25,
  });
  const updated = { ...values, duration_choice: "120" };
  const editPreview = await editing.submit(updated);
  expect(editPreview).toMatchObject({
    screen: "REPORT_PREVIEW",
    data: { work_and_quantity: "B11 · Montāža\n10 m² (25 %)" },
  });
  expect(
    await editing.submit({ ...updated, percent_quantity: "50" }),
  ).toMatchObject({
    screen: "REPORT_PREVIEW",
    data: { work_and_quantity: "B11 · Montāža\n40 m² (50 %)" },
  });
  expect(
    await editing.confirm(editPreview.data.confirmation, updated),
  ).toMatchObject({ screen: "REPORT_SAVED" });
  expect(entries).toMatchObject([
    { diaryNumber: 8123, Amounts: 10, Units: "m²", TimeInvolved: 2 },
  ]);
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
            firstToday: true,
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

it.each([
  { plan: null, quantity: "3.5", kind: "units", saved: 3.5 },
  { plan: 10, quantity: "50", kind: "percent", saved: 5 },
])(
  "loads and saves a manually created additional work ($kind)",
  async ({ plan, quantity, kind, saved }) => {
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
              },
              {
                id: "extra",
                code: "PD-1",
                categoryName: "Papildu darbi",
                name: "Paneļu izzāģēšana",
                kind: "work",
                unit: "m²",
                plannedQuantity: plan,
                additionalWork: true,
                manualAssignmentOnly: true,
              },
            ],
          },
        },
      },
    });
    const { result, submit, confirm } = await startReport();
    const work = result.data.works.find(({ title }: { title: string }) =>
      title.startsWith("PD-1"),
    );
    expect(work).toMatchObject({
      description: expect.stringContaining("Papildu darbs"),
    });
    const values = {
      work: work.id,
      quantity_kind: kind,
      quantity,
      ...(kind === "percent" ? { percent_quantity: quantity } : {}),
    };
    const preview = await submit(values);
    expect(preview.screen).toBe("REPORT_PREVIEW");
    expect(await confirm(preview.data.confirmation, values)).toMatchObject({
      screen: "REPORT_SAVED",
    });
    expect(mockTx.sitediaryrecords.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          siteId: scope.siteId,
          organizationId: scope.organizationId,
          workerId: scope.workerId,
          Works: "Paneļu izzāģēšana",
          Units: "m²",
          Amounts: saved,
          sbStommeApprovedAt: null,
          evalMetadata: {
            sbStommeWorkForm: expect.objectContaining({
              documentId: "doc",
              positionId: "extra",
              quantityKind: kind,
            }),
          },
        }),
      }),
    );
  },
);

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

it("cannot confirm after the worker loses access to the organization", async () => {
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
      show_error: true,
    },
  });
  expect(mockTx.sitediaryrecords.create).not.toHaveBeenCalled();
});

it("exchanges the reviewed values with WorksRecorded on the final action", () => {
  const review = flow.screens.find(({ id }) => id === "REPORT_PREVIEW");
  expect(review?.layout.children.at(-1)).toMatchObject({
    label: `\${data.save_label}`,
    "on-click-action": {
      name: "data_exchange",
      payload: {
        project_token: `\${data.project_token}`,
        confirmation: `\${data.confirmation}`,
        work_date: `\${screen.WORK_REPORT.form.work_date}`,
        time_input: "range",
        start_time: `\${screen.WORK_REPORT.form.start_time}`,
        end_time: `\${screen.WORK_REPORT.form.end_time}`,
        count_quantity: `\${screen.WORK_REPORT.form.count_quantity}`,
        percent_quantity: `\${screen.WORK_REPORT.form.percent_quantity}`,
        photos: `\${screen.WORK_REPORT.form.photos}`,
      },
    },
  });
});

it("wires the project dropdown and selected project token through the WhatsApp screens", () => {
  const chooser = flow.screens[0];
  const projectForm = chooser.layout.children.find(
    ({ type }) => type === "Form",
  );
  if (!projectForm || !("children" in projectForm))
    throw new Error("Missing project selection form");
  expect(chooser.id).toBe("PROJECT_SELECT");
  expect(chooser.refresh_on_back).toBe(true);
  expect(flow.routing_model.PROJECT_SELECT).toContain("WORK_REPORT");
  expect(projectForm).toMatchObject({ "init-values": "${data.init_values}" });
  expect(projectForm.children).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: "Dropdown",
        name: "project_id",
        "data-source": `\${data.projects}`,
        required: true,
      }),
      expect.objectContaining({
        type: "Footer",
        "on-click-action": {
          name: "data_exchange",
          payload: { project_id: `\${form.project_id}` },
        },
      }),
    ]),
  );
  const form = workScreen?.layout.children.find(({ type }) => type === "Form");
  const saved = flow.screens.find(({ id }) => id === "REPORT_SAVED");
  if (!form || !("children" in form)) throw new Error("Missing report form");
  for (const footer of [form.children?.at(-1), saved?.layout.children.at(-1)]) {
    expect(footer).toMatchObject({
      type: "Footer",
      "on-click-action": {
        payload: { project_token: `\${data.project_token}` },
      },
    });
  }
});

it("binds saved values to each form input and validates the active quantity fields", () => {
  const form = workScreen?.layout.children.find(({ type }) => type === "Form");
  if (!form || !("init-values" in form) || !("children" in form))
    throw new Error("Missing work report form");
  const initialFields = Object.keys(
    workScreen?.data.init_values?.properties ?? {},
  );
  expect(form["init-values"]).toEqual(
    Object.fromEntries(
      initialFields.map((field) => [field, `\${data.init_values.${field}}`]),
    ),
  );
  const percentSelected = `\`\${form.quantity_kind} == 'percent'\``;
  expect(form.children).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        name: "percent_quantity",
        "input-type": "number",
        pattern: "^([1-9][0-9]?|100)$",
        visible: percentSelected,
        required: percentSelected,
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
  expect(Object.keys(result.data)).toEqual(["message", "title", "close_label"]);
  expect(mockTx.site.findUnique).not.toHaveBeenCalled();
});

it("refuses expired or altered sessions even inside a signed Meta envelope", async () => {
  const expired = issueWorkFormToken(scope, config, Date.now() - 3_600_000);
  const altered = `${issueWorkFormToken(scope, config)}a`;
  for (const token of [expired, altered, "other-flow-token"]) {
    expect(await exchange({ action: "INIT" }, token, 427)).toMatchObject({
      error_msg: expect.stringContaining("Atveriet jaunu formu"),
    });
  }
  expect(mockAccess).not.toHaveBeenCalled();
});

it("reports revoked access without returning an invalid initial screen", async () => {
  mockProjects.mockResolvedValue([]);
  expect(
    await exchange({ action: "INIT" }, issueWorkFormToken(scope, config), 427),
  ).toMatchObject({ error_msg: expect.stringContaining("Piekļuve projektam") });
  expect(mockTx.analytics.findUnique).not.toHaveBeenCalled();
});

it("returns a retryable failure if the project list could not be loaded on opening", async () => {
  mockProjects.mockRejectedValueOnce(
    new Error("Catalog temporarily unavailable"),
  );
  const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    const token = issueWorkFormToken(scope, config);
    await expect(exchange({ action: "INIT" }, token, 503)).resolves.toBeNull();
    expect(await exchange({ action: "INIT" }, token)).toMatchObject({
      screen: "PROJECT_SELECT",
    });
  } finally {
    log.mockRestore();
  }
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

it("keeps localized deviation input labels short and binds only supplied initial values", () => {
  for (const language of ["lv", "en", "ru"] as const) {
    const labels = [
      `${deviationText(language, "description")} *`,
      `${deviationText(language, "fix")} *`,
      `${deviationText(language, "amountField")} (SEK) *`,
      deviationText(language, "nonconformity"),
    ];
    for (const label of labels) expect(label.length).toBeLessThanOrEqual(20);
  }
  for (const id of ["DEVIATION_PROJECT", "DEVIATION_FORM"]) {
    const screen = deviationFlow.screens.find((screen) => screen.id === id);
    const form = screen?.layout.children.find(({ type }) => type === "Form");
    expect(form).toMatchObject({ "init-values": "${data.init_values}" });
    expect(screen?.data.init_values?.__example__).toEqual({});
  }
  const form = deviationFlow.screens.find(({ id }) => id === "DEVIATION_FORM")?.layout.children.find(({ type }) => type === "Form");
  expect(form).toMatchObject({
    "error-messages": "${data.field_errors}",
    children: expect.arrayContaining([
      expect.objectContaining({ name: "description", required: false }),
      expect.objectContaining({ name: "proposed_fix", required: false }),
      expect.objectContaining({ name: "nonconformity_id", "data-source": "${data.nonconformity_options}" }),
    ]),
  });
});

describe("SB Stomme Darbinieks draft", () => {
  const pilot = { ...scope, organizationId: SB_STOMME_ORGANIZATION_ID };
  const command = { type: "text", text: { body: "Sveiki" } };
  const pilotConfig = { ...config, flowId: "777", tokenPrefix: DARBINIEKS_TOKEN_PREFIX };
  const invitationLogo = {
    type: "image",
    image: { link: "https://www.worksrecorded.com/sb-stomme-logo.png" },
  };
  const definition = buildDarbinieksFlow();

  function checkFields(screen: string, data: Record<string, unknown>) {
    const legacyFields: Record<string, string[]> = {
      TOOL_PHOTO_CAPTURE: ["capture_id", "message"],
      TOOL_PHOTO_REVIEW: ["batch_id", "init_values", "message", "destinations", "can_select", "footer_choice"],
      TOOL_MOVE: ["state", "tools", "destinations", "selected", "init_values", "message"],
      TOOL_REVIEW: ["draft_id", "destination", "items", "message", "can_submit"],
      TOOL_APPROVER: ["state","projects","message"],
      TOOL_SELECT: ["query", "tools", "destinations", "message", "has_tools"],
    };
    if (legacyFields[screen]) {
      for (const key of legacyFields[screen]) expect(data).toHaveProperty(key);
      return;
    }
    const schema = definition.screens.find(item => item.id === screen);
    if (!schema) throw new Error(`Unknown target ${screen}`);
    for (const [field, model] of Object.entries(schema.data)) {
      expect(data).toHaveProperty(field);
      expect(Array.isArray(data[field]) ? "array" : typeof data[field]).toBe(model.type);
    }
  }

  function follow(items: { id: string; "on-click-action": unknown }[], id: string) {
    const action = items.find(item => item.id === id)?.["on-click-action"] as {
      name: string; next: {type: string; name: string}; payload: Record<string, unknown>;
    };
    expect(action).toMatchObject({ name: "navigate", next: { type: "screen" } });
    checkFields(action.next.name, action.payload);
    return { screen: action.next.name, data: action.payload };
  }

  beforeEach(() => {
    process.env.SBSTOMME_WHATSAPP_DARBINIEKS_FLOW_ID = pilotConfig.flowId;
    process.env.SBSTOMME_WHATSAPP_INSPECTION_FLOW_ID = "67891";
    process.env.SBSTOMME_WHATSAPP_DEVIATION_FLOW_ID = "67890";
    mockTx.sbStommeProjectMember.findMany.mockResolvedValue([{ siteId: pilot.siteId }]);
    mockTx.sbStommeProjectMember.findFirst.mockResolvedValue({ id: "assigned" });
    mockTx.workers.findFirst.mockResolvedValue({ name: "Testa", surname: "Darbinieks" });
    mockAccess.mockResolvedValue({ actor: worker, organizationId: pilot.organizationId });
  });

  async function launch() {
    const invitation = await sendWorkerMessage(command, pilot);
    expect(invitation).toMatchObject({
      type: "flow",
      action: { parameters: {
        flow_id: "777", flow_action: "data_exchange", mode: "draft",
        flow_token: expect.stringMatching(/^sbstomme-darbinieks\./),
      } },
    });
    const token = invitation?.action.parameters?.flow_token;
    if (!token) throw new Error("Missing draft token");
    const send = (payload: Record<string, unknown>, status = 200) =>
      exchange(payload, token, status, postDarbinieks);
    const step = (screen: string, data: Record<string, unknown>, status = 200) =>
      send({ action: "data_exchange", screen, data }, status);
    const select = (choice: string, status = 200) => step("DARBINIEKS", { choice }, status);
    const open = async (choice: string) => {
      const menu = await send({ action: "INIT" });
      const project = follow(menu.data.choices, choice);
      return step(project.screen, {
        branch_token: project.data.branch_token, project_id: pilot.siteId,
        ...(choice === "inspection" ? { inspection_outcome: "pending" } : {}),
      });
    };
    return { token, send, step, select, open };
  }

  it("verifies the deployed Darbinieks signature and encryption without returning secrets", async () => {
    const request = new Request("https://www.worksrecorded.com/api/webhook/meta/flow/sbstomme/darbinieks");
    const response = await checkDarbinieks(request);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "active",
      flowId: pilotConfig.flowId,
      mode: "draft",
      preload: 8,
      senderKey: senderKeyId(publicKey.export({ type: "spki", format: "pem" }).toString()),
    });
    process.env.PRIVATE_KEY = "invalid";
    expect((await checkDarbinieks(request)).status).toBe(503);
    expect(sendMetaGraphMessage).not.toHaveBeenCalled();
  });

  it("composes three intact forms with per-screen session binding and native Back", () => {
    const sources = [flow, deviationFlow, inspectionFlow];
    const original = JSON.stringify(sources);
    const json = buildDarbinieksFlow();
    expect(json.screens).toHaveLength(26);
    expect(new Set(json.screens.map(s => s.id))).toEqual(new Set(Object.keys(json.routing_model)));
    expect(json.routing_model.TOOL_MENU).toEqual(["TOOL_PHOTO"]);
    expect(json.routing_model.TOOL_PHOTO).toEqual(["TOOL_ADD"]);
    expect(json.routing_model.TOOL_CHECK).toEqual(["TOOL_REGISTER"]);
    expect(JSON.stringify(json)).not.toMatch(/Mani pieprasījumi|TOOL_MOVE|TOOL_REVIEW|move-tools/);
    const menu = json.screens.find(({ id }) => id === "TOOL_MENU");
    expect(menu?.layout.children).toEqual([
      { type: "EmbeddedLink", text: "Pievienot instrumentu", "on-click-action": {
        name: "data_exchange", payload: { choice: "register-tool" },
      } },
      { type: "EmbeddedLink", text: "Pārvietot instrumentu", "on-click-action": {
        name: "open_url", url: "https://www.worksrecorded.com/sb-stomme/instrumenti/parvietot",
      } },
    ]);
    expect(json.routing_model.DARBINIEKS).toContain("MY_REPORTS");
    expect(json.routing_model.MY_REPORTS).toContain("REPORT_DETAILS");
    expect(json.routing_model.REPORT_DETAILS).toContain("PROJECT_SELECT");
    expect(JSON.stringify(json)).not.toContain("error_message");
    for (const screen of json.screens.slice(0, 2)) {
      expect(screen.layout.children[0]).not.toHaveProperty("on-click-action");
    }
    for (const screen of json.screens.slice(3)) {
      expect(screen).not.toMatchObject({ refresh_on_back: true });
      if ("terminal" in screen && screen.terminal) {
        expect(screen.layout.children.at(-1)).toMatchObject({
          "on-click-action": { name: "complete", payload: {} },
        });
      } else if (!screen.id.startsWith("TOOL_")) {
        expect(screen.data).toHaveProperty("branch_token");
        expect(JSON.stringify(screen.layout)).toContain("${data.branch_token}");
      }
    }
    expect(JSON.stringify(sources)).toBe(original);
  });

  const catalog = ["1001", "2002"].map((serialNumber, index) => ({
    id: ["755def8e-6bc8-4ba8-bccf-37d20848f00f", "915def8e-6bc8-4ba8-bccf-37d20848f00f"][index],
    name: index ? "Urbis" : "Slīpmašīna", serialNumber, revision: 1, model: "TE-6", manufacturer: "Hilti",
    locationKind: "project", locationSiteId: pilot.siteId, locationName: "Objekts A", writtenOffAt: null,
  }));
  const photo = {
    cdn_url: "https://mmg.whatsapp.net/test-label",
    encryption_metadata: {
      encryption_key: "test", hmac_key: "test", iv: "test",
      encrypted_hash: "test", plaintext_hash: "test-label-1",
    },
  };
  function instrumentMocks(serials: string[]) {
    mockProjects.mockResolvedValue([
      { id: pilot.siteId, name: "Objekts A", language: "lv" },
      { id: "another-site", name: "Objekts B", language: "lv" },
    ]);
    const batch = {
      id: "c9ec7a5a-9ea1-4913-97ac-88c8d92c5ef3", photoCount: 1,
      results: [{ status: "read", serials, manufacturer: "Hilti", model: "TE-6" }],
      mediaExpiresAt: new Date(Date.now() + 60_000),
    };
    mockPhotoBatches.findUniqueOrThrow.mockResolvedValue(batch);
    mockPhotoBatches.findFirst.mockResolvedValue(batch);
    mockTx.sbStommeTool.findMany.mockImplementation(async ({ where }) => (
      where.id?.in ? catalog.filter(({ id }) => where.id.in.includes(id)) : catalog
    ));
    mockTx.sbStommeToolTransferRequest.findFirst.mockResolvedValue(null);
    mockTx.sbStommeToolTransferRequest.create.mockResolvedValue({
      id: "ce30dc14-e88d-461b-9c4e-e23cfa2163a0", destinationName: "Noliktava", status: "pending",
    });
  }

  it.each(["1597839968819044", "1055287970952741", toolsDarbinieksId, unifiedDarbinieksId, webMoveDarbinieksId, publishedDarbinieksId])(
    "blocks the instruments menu and every instrument action on worker invitation %s",
    async (flowId) => {
      delete process.env.SBSTOMME_WHATSAPP_DARBINIEKS_FLOW_ID;
      const token = issueWorkFormToken({ ...pilot, siteId: null }, { ...pilotConfig, flowId });
      const opened = await exchange({ action: "INIT" }, token, 200, postDarbinieks);
      expect(JSON.stringify(opened.data)).not.toContain("TOOL_MENU");
      for (const screen of [
        "DARBINIEKS",
        "TOOL_MENU",
        "TOOL_MOVE",
        "TOOL_REVIEW",
        "TOOL_PHOTO_REVIEW",
        "TOOL_PHOTO",
        "TOOL_ADD",
        "TOOL_REGISTER",
      ]) {
        await exchange(
          {
            action: "data_exchange",
            screen,
            data: { choice: screen === "DARBINIEKS" ? "tools" : "move-tools" },
          },
          token,
          427,
          postDarbinieks,
        );
      }
      expect(mockTx.sbStommeTool.findMany).not.toHaveBeenCalled();
      expect(mockTx.sbStommeToolTransferRequest.create).not.toHaveBeenCalled();
      expect(mockTx.sbStommeTool.updateMany).not.toHaveBeenCalled();
    },
  );

  async function launchManager(role: "foreman" | "project_manager" = "foreman", legacyMove = false) {
    process.env.SBSTOMME_WHATSAPP_DARBINIEKS_FLOW_ID = pilotConfig.flowId;
    instrumentMocks([]);
    const manager = {
      id: "manager",
      organizationId: pilot.organizationId,
      lastSelectedSiteIdforWhatsapp: pilot.siteId,
    };
    const sites = [
      { id: pilot.siteId, name: "Objekts A" },
      { id: "another-site", name: "Objekts B" },
    ];
    mockAccess.mockImplementation(async (_db, siteId) => sites.some(site => site.id === siteId) ? {
      actor: { role, userId: manager.id, siteId },
      organizationId: pilot.organizationId,
    } : null);
    mockTx.flowAssignment.findUnique.mockResolvedValue({
      flowModuleKey: "sbstomme-construction", organizationId: pilot.organizationId, enabled: true,
    });
    mockTx.user.findFirst.mockImplementation(async () => ({
      firstName: "Jānis", lastName: "Liepa",
      lastSelectedSiteIdforWhatsapp: manager.lastSelectedSiteIdforWhatsapp, organization: { sites },
    }));
    mockTx.user.updateMany.mockImplementation(async ({ data }) => {
      manager.lastSelectedSiteIdforWhatsapp = data.lastSelectedSiteIdforWhatsapp;
      return { count: 1 };
    });
    mockTx.site.findMany.mockResolvedValue(sites);
    const recipient = "37120000001";
    await runWithMetaReplyContext({ businessPhoneNumberId: "test-phone" }, async () => {
      await handleSbStommeWhatsapp({
        principal: { kind: "user", id: manager.id },
        organizationId: pilot.organizationId,
        siteId: pilot.siteId,
        recipient,
      });
      expect(jest.mocked(sendMetaGraphMessage).mock.lastCall?.[0].body.interactive).toMatchObject({
        type: "flow",
        header: invitationLogo,
        body: { text: "Darba uzskaite" },
        action: { parameters: { flow_cta: "Uzsākt", flow_id: pilotConfig.flowId } },
      });
    });
    const invitation = (
      jest.mocked(sendMetaGraphMessage).mock.lastCall?.[0].body.interactive as {
        action: { parameters: { flow_token: string } };
      }
    ).action.parameters.flow_token;
    const token = legacyMove ? issueWorkFormToken(
      { ...pilot, workerId: manager.id, principalKind: "user", language: "lv" },
      { ...pilotConfig, tokenPrefix: managerTokenPrefix, flowId: unifiedDarbinieksId },
    ) : invitation;
    if (legacyMove) delete process.env.SBSTOMME_WHATSAPP_DARBINIEKS_FLOW_ID;
    expect(token).toMatch(/^sbstomme-darbinieks\.manager\./);
    const menu = await exchange({ action: "INIT" }, token, 200, postDarbinieks);
    expect(menu.screen).toBe("DARBINIEKS");
    expect(menu.data.title).toBe("Darba uzskaite");
    checkFields(menu.screen, menu.data);
    expect(menu.data.choices.map((item: { id: string }) => item.id)).toEqual(["new", "list", "deviation", "inspection", "tools"]);
    const tools = follow(menu.data.choices, "tools");
    expect(tools.screen).toBe("TOOL_MENU");
    if (legacyMove) {
      expect(tools.data.choices).toMatchObject([{ id: "register-tool" }, { id: "move-tools" }]);
    } else {
      expect(tools.data).toEqual({ title: "Instrumenti" });
    }
    const step = (screen: string, data: Record<string, unknown>, status = 200) =>
      exchange({ action: "data_exchange", screen, data }, token, status, postDarbinieks);
    const open = async (choice: string, project_id = pilot.siteId) => {
      const project = follow(menu.data.choices, choice);
      return step(project.screen, {
        branch_token: project.data.branch_token, project_id,
        ...(choice === "inspection" ? { inspection_outcome: "pending" } : {}),
      });
    };
    return { step, token, menu, open, manager, sites };
  }

  it.each(["foreman", "project_manager"] as const)("remembers only allowed selections for a %s across all three project pickers", async (role) => {
    const { menu, open, token, step, manager, sites } = await launchManager(role);
    const refresh = () => exchange({ action: "INIT" }, token, 200, postDarbinieks);
    const choices = ["new", "deviation", "inspection"];
    const expected = sites.map(({ id, name }) => ({ id, title: name }));
    for (const choice of choices) {
      expect(follow(menu.data.choices, choice).data).toMatchObject({
        projects: expected, init_values: { project_id: pilot.siteId },
      });
    }
    expect((await open("new", "not-authorized")).screen).toBe("PROJECT_SELECT");
    expect((await open("inspection", "not-authorized")).screen).toBe("INSPECTION_UNAVAILABLE");
    expect((await open("deviation", "not-authorized")).screen).toBe("DEVIATION_UNAVAILABLE");
    expect(mockTx.user.updateMany).not.toHaveBeenCalled();
    expect((await open("new", "another-site")).screen).toBe("WORK_REPORT");
    expect(mockTx.user.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ id: manager.id, organizationId: pilot.organizationId, status: "active" }),
      data: { lastSelectedSiteIdforWhatsapp: "another-site" },
    });
    const reopened = await refresh();
    for (const choice of choices) {
      expect(follow(reopened.data.choices, choice).data).toMatchObject({
        projects: expected, init_values: { project_id: "another-site" },
      });
      const direct = await step("DARBINIEKS", { choice });
      expect(direct.data.init_values).toEqual({ project_id: "another-site" });
    }
    manager.lastSelectedSiteIdforWhatsapp = "revoked";
    expect(follow((await refresh()).data.choices, "new").data.init_values).toEqual({});
    sites.pop();
    expect(follow((await refresh()).data.choices, "new").data.init_values).toEqual({ project_id: pilot.siteId });
    mockTx.flowAssignment.findUnique.mockResolvedValue(null);
    await exchange({ action: "INIT" }, token, 427, postDarbinieks);
  });

  it("opens authorized projects on first use and after the saved site is revoked", async () => {
    const { manager } = await launchManager();
    const formData = new FormData();
    formData.set("Body", "Hi");
    formData.set("NumMedia", "0");
    for (const lastSelectedSiteIdforWhatsapp of [null, "revoked"]) {
      jest.mocked(sendMetaGraphMessage).mockClear();
      await runWithMetaReplyContext({ businessPhoneNumberId: "test-phone" }, () =>
        handleSbStommeManager({
          formData, from: "37120000001", user: { ...manager, lastSelectedSiteIdforWhatsapp },
        }),
      );
      expect(jest.mocked(sendMetaGraphMessage).mock.lastCall?.[0].body.interactive).toMatchObject({
        type: "flow", action: { parameters: { flow_cta: "Uzsākt" } },
      });
    }
    expect(mockTx.user.updateMany).not.toHaveBeenCalled();
  });

  it("rejects native transfer actions on current manager invitations", async () => {
    const { step } = await launchManager();
    expect(await step("DARBINIEKS", { choice: "tools" })).toEqual({
      screen: "TOOL_MENU", data: { title: "Instrumenti" },
    });
    await step("TOOL_MENU", { choice: "move-tools" }, 427);
    const start = await step("TOOL_MENU", { choice: "register-tool" });
    const state = JSON.stringify({ ...JSON.parse(start.data.state), mode: "move" });
    await step("TOOL_MOVE", { choice: "filter-tools", state }, 427);
    await step("TOOL_CHECK", { choice: "resolve", state }, 427);
    await step("TOOL_REVIEW", { choice: "submit", draft_id: "x" }, 427);
    expect(mockTx.sbStommeTool.findMany).not.toHaveBeenCalled();
    expect(mockTx.sbStommeTool.updateMany).not.toHaveBeenCalled();
  });

  it("keeps earlier instrument-only invitations usable for approved managers", async () => {
    await launchManager();
    delete process.env.SBSTOMME_WHATSAPP_DARBINIEKS_FLOW_ID;
    const token = issueWorkFormToken(
      { ...pilot, workerId: "manager" },
      { ...pilotConfig, tokenPrefix: managerTokenPrefix, flowId: toolsDarbinieksId },
    );
    expect((await exchange({ action: "INIT" }, token, 200, postDarbinieks)).screen).toBe("TOOL_MENU");
    mockAccess.mockResolvedValue(null);
    await exchange({ action: "INIT" }, token, 427, postDarbinieks);
  });

  it("lets project managers inspect another authorized project and rejects revoked grants", async () => {
    mockTx.site.findUnique.mockResolvedValue({ id: pilot.siteId, name: "Testa projekts" });
    const { step, token, menu } = await launchManager("project_manager");
    const inspection = follow(menu.data.choices, "inspection");
    expect(inspection.data.projects).toEqual([
      { id: pilot.siteId, title: "Objekts A" }, { id: "another-site", title: "Objekts B" },
    ]);
    const inspect = (project_id: string) => step(inspection.screen, {
      project_id, branch_token: inspection.data.branch_token, inspection_outcome: "pending",
    });
    const form = await inspect("another-site");
    expect(form.screen).toBe("INSPECTION_FORM");
    mockTx.sbStommeInspection.findFirst.mockResolvedValue(null);
    mockTx.sbStommeInspection.create.mockResolvedValue({ number: 42 });
    const data = {
      branch_token: form.data.branch_token, project_token: form.data.project_token,
      inspection_date: inspectionToday(), supplier: "Test", inspection_outcome: "none", photos: [],
    };
    const review = await step(form.screen, data);
    expect(review.screen).toBe("INSPECTION_REVIEW");
    expect((await step(review.screen, { ...data, confirmation: review.data.confirmation })).screen).toBe("INSPECTION_SAVED");
    expect(mockTx.sbStommeInspection.create.mock.calls[0][0].data).toMatchObject({
      submittedByKind: "user", submittedById: "manager", siteId: "another-site", organizationId: pilot.organizationId,
    });
    expect((await inspect("foreign-site")).screen).toBe("INSPECTION_UNAVAILABLE");
    expect((await step("DARBINIEKS", { choice: "deviation" })).screen).toBe("DEVIATION_PROJECT");
    expect((await exchange({ action: "BACK" }, token, 200, postDarbinieks)).screen).toBe("DARBINIEKS");
    expect(sendMetaGraphMessage).toHaveBeenCalledTimes(1);
    mockAccess.mockResolvedValue(null);
    mockTx.user.findFirst.mockResolvedValue(null);
    await exchange({ action: "INIT" }, token, 427, postDarbinieks);
    await step("DARBINIEKS", { choice: "list" }, 427);
    await step("TOOL_MENU", { choice: "move-tools" }, 427);
    expect((await inspect(pilot.siteId)).screen).toBe("INSPECTION_UNAVAILABLE");
  });

  it("saves manager work and photos as their own and isolates personal history", async () => {
    const entries = captureDiary();
    const { step, token, menu, manager } = await launchManager();
    const project = follow(menu.data.choices, "new");
    const branch_token = project.data.branch_token;
    expect((await step(project.screen, { branch_token, project_id: "foreign-site" })).screen).toBe("PROJECT_SELECT");
    const form = await step(project.screen, { branch_token, project_id: "another-site" });
    expect(form.screen).toBe("WORK_REPORT");
    const fields = {
      branch_token, project_token: form.data.project_token, work_date: "2026-12-14",
      work: form.data.works[0].id, location: form.data.locations[0].id, time_input: "range",
      start_time: "08:00", end_time: "11:30", quantity: "3,5", quantity_kind: "units",
      photos: [{ media_id: "photo" }],
    };
    mockUploadPhotos.mockResolvedValueOnce([{ key: "photo", url: "https://utfs.io/f/photo" }]);
    const review = await step(form.screen, fields);
    expect(review.screen).toBe("REPORT_PREVIEW");
    const confirm = { ...fields, confirmation: review.data.confirmation };
    expect((await step(review.screen, confirm)).screen).toBe("REPORT_SAVED");
    expect((await step(review.screen, confirm)).screen).toBe("REPORT_SAVED");
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      userId: "manager", workerId: null, siteId: "another-site", organizationId: pilot.organizationId,
      evalMetadata: { sbStommeManagement: { ownWork: true } },
      photoAttachments: { create: [{ userId: "manager" }] },
    });
    entries.push({ ...entries[0], userId: "someone-else", diaryNumber: 9000 },
      { ...entries[0], workerId: "manager", diaryNumber: 9001 },
      { ...entries[0], siteId: pilot.siteId, diaryNumber: 9002 },
      { ...entries[0], siteId: "foreign-site", diaryNumber: 9003 });
    manager.lastSelectedSiteIdforWhatsapp = pilot.siteId;
    const refreshed = await exchange({ action: "INIT" }, token, 200, postDarbinieks);
    const list = follow(refreshed.data.choices, "list");
    expect(list.data.records).toMatchObject([{ id: "view:9002" }, { id: "view:8123" }]);
    const view = follow(list.data.records as Parameters<typeof follow>[0], "view:8123");
    expect(view.data.choice).toBe("edit:8123");
    const edit = () => step(view.screen, { choice: view.data.choice, revision: view.data.revision });
    const editProject = await edit();
    expect(editProject.screen).toBe("PROJECT_SELECT");
    expect(editProject.data.projects).toMatchObject([{ id: "another-site" }]);
    expect((await step(editProject.screen, {
      project_id: pilot.siteId, branch_token: editProject.data.branch_token,
    })).screen).toBe("PROJECT_SELECT");
    const editForm = await step(editProject.screen, {
      project_id: "another-site", branch_token: editProject.data.branch_token,
    });
    expect(manager.lastSelectedSiteIdforWhatsapp).toBe(pilot.siteId);
    const changes = {
      ...fields, branch_token: editForm.data.branch_token, project_token: editForm.data.project_token,
      comments: "Labots", photos: [],
    };
    const preview = await step(editForm.screen, changes);
    expect((await step(preview.screen, { ...changes, confirmation: preview.data.confirmation })).screen).toBe("REPORT_SAVED");
    expect(entries[0]).toMatchObject({
      Comments: "Labots",
      evalMetadata: { sbStommeEditHistory: [{ actor: { kind: "user", id: "manager" } }] },
    });
    entries[0].sbStommeApprovedAt = new Date();
    expect((await edit()).data.choice).toBe("new");
    mockAccess.mockResolvedValue(null);
    expect((await step(review.screen, confirm)).screen).toBe("REPORT_UNAVAILABLE");
    expect(mockTx.sitediaryrecords.create).toHaveBeenCalledTimes(1);
    expect(sendMetaGraphMessage).toHaveBeenCalledTimes(1);
  });

  it.each(["warehouse", "repair", "project:another-site"])(
    "moves directly to %s only on signed manager confirmation",
    async (destination) => {
      const { step } = await launchManager("foreman", true);
      const move = await step("TOOL_MENU", { choice: "move-tools" });
      checkFields(move.screen, move.data);
      const review = await step(move.screen, {
        choice: "continue-move",
        state: move.data.state,
        tool: move.data.tools[0].id,
        destination,
      });
      expect(review.screen).toBe("TOOL_REVIEW");
      checkFields(review.screen, review.data);
      await step(review.screen, { choice: "submit", draft_id: review.data.draft_id + "x" }, 427);
      expect(mockTx.sbStommeTool.updateMany).not.toHaveBeenCalled();
      mockTx.sbStommeTool.updateMany.mockResolvedValue({ count: 1 });
      const result = await step(review.screen, { choice: "submit", draft_id: review.data.draft_id });
      expect(result).toMatchObject({
        screen: "TOOL_SUBMITTED",
        data: { message: "Pārvietoti instrumenti: 1." },
      });
      expect(mockTx.sbStommeTool.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            organizationId: pilot.organizationId,
            writtenOffAt: null,
            OR: [{ id: catalog[0].id, revision: 1 }],
          }),
          data: expect.objectContaining({
            locationKind: destination.split(":")[0],
            locationSiteId: destination.startsWith("project:") ? "another-site" : null,
          }),
        }),
      );
      expect(mockTx.sbStommeToolMovement.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            actorName: "Jānis Liepa",
            actorId: "manager",
            fromLocation: "Objekts A",
          }),
        ],
      });
      expect(mockTx.sbStommeToolTransferRequest.create).not.toHaveBeenCalled();
      mockTx.sbStommeTool.findMany.mockResolvedValue([{ ...catalog[0], revision: 2 }]);
      await step(review.screen, { choice: "submit", draft_id: review.data.draft_id }, 427);
      expect(mockTx.sbStommeTool.updateMany).toHaveBeenCalledTimes(1);
    },
  );

  it("rechecks manager access and isolates approvals, workers and different sessions", async () => {
    const { step } = await launchManager("foreman", true);
    await step("TOOL_MENU", { choice: "transfer-history" }, 427);
    await step("TOOL_APPROVER", { choice: "choose-approver" }, 427);
    await step("PROJECT_SELECT", { choice: "new" }, 427);
    const move = await step("TOOL_MENU", { choice: "move-tools" });
    const review = await step(move.screen, {
      choice: "continue-move",
      state: move.data.state,
      tool: move.data.tools[0].id,
      destination: "warehouse",
    });
    const second = await launchManager("foreman", true);
    const fields = { choice: "submit", draft_id: review.data.draft_id };
    await second.step("TOOL_REVIEW", fields, 427);
    mockAccess.mockResolvedValue(null);
    await step("TOOL_REVIEW", fields, 427);
    expect(mockTx.sbStommeTool.updateMany).not.toHaveBeenCalled();
  });

  it("keeps one-photo registration for active invitations issued before version 6", async () => {
    await launchManager();
    delete process.env.SBSTOMME_WHATSAPP_DARBINIEKS_FLOW_ID;
    const token = issueWorkFormToken(
      { ...pilot, workerId: "manager", principalKind: "user", language: "lv" },
      { ...pilotConfig, tokenPrefix: managerTokenPrefix, flowId: webMoveDarbinieksId },
    );
    const step = (screen: string, data: Record<string, unknown>) =>
      exchange({ action: "data_exchange", screen, data }, token, 200, postDarbinieks);
    const add = await step("TOOL_MENU", { choice: "register-tool" });
    expect(add.screen).toBe("TOOL_ADD");
    const form = await step(add.screen, { choice: "read-label", state: add.data.state, photos: [] });
    expect(form.screen).toBe("TOOL_REGISTER");
    expect(mockDownloadInstrument).not.toHaveBeenCalled();
  });

  it("saves the full instrument as private thumbnail and preview and reads only the separate label", async () => {
    const { step } = await launchManager();
    instrumentMocks(["0007"]);
    const instrument = { ...photo, cdn_url: "https://mmg.whatsapp.net/full-tool" };
    const start = await step("TOOL_MENU", { choice: "register-tool" });
    expect(start.screen).toBe("TOOL_PHOTO");
    const form = await step("TOOL_ADD", { choice: "read-label", state: start.data.state, photos: [photo] });
    expect(form.screen).toBe("TOOL_REGISTER");
    expect(form.data.init_values.serial).toBe("0007");
    expect(mockPhotoBatches.createMany.mock.calls[0][0].data.media).toEqual([photo]);
    expect(mockDownloadInstrument).not.toHaveBeenCalled();
    const bytes = await sharp({ create: { width: 1600, height: 800, channels: 3, background: "yellow" } }).jpeg().toBuffer();
    mockDownloadInstrument.mockResolvedValueOnce({ bytes });
    mockTx.sbStommeTool.create.mockResolvedValueOnce({ id: catalog[0].id });
    const done = await step(form.screen, {
      choice: "register", state: form.data.state, name: "Urbis", serial: "0007",
      destination: "warehouse", instrument_photo: [instrument],
    });
    expect(done.screen).toBe("TOOL_SUBMITTED");
    expect(mockDownloadInstrument).toHaveBeenCalledWith(instrument, expect.any(AbortSignal));
    expect(mockTx.sbStommeToolPhoto.upsert).toHaveBeenCalledTimes(1);
    const saved = mockTx.sbStommeToolPhoto.upsert.mock.calls[0][0].create;
    expect(saved.toolId).toBe(catalog[0].id);
    expect(await sharp(saved.thumbnail).metadata()).toMatchObject({ format: "webp", width: 144, height: 72 });
    expect(await sharp(saved.preview).metadata()).toMatchObject({ format: "webp", width: 1280, height: 640 });
    expect(mockTx.sbStommeToolChange.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ field: "photo", toolId: catalog[0].id })],
    });
  });

  it("preserves registration fields on a failed instrument photo and rechecks access before retry", async () => {
    const { step } = await launchManager();
    const start = await step("TOOL_MENU", { choice: "register-tool" });
    const form = await step("TOOL_ADD", { choice: "read-label", state: start.data.state, photos: [] });
    const fields = { choice: "register", state: form.data.state, name: "Zāģis", serial: "999", destination: "repair" };
    const invalid = await step(form.screen, { ...fields, instrument_photo: [photo, photo] });
    expect(invalid.screen).toBe("TOOL_REGISTER");
    expect(mockDownloadInstrument).not.toHaveBeenCalled();
    mockDownloadInstrument.mockRejectedValueOnce(new Error("download failed"));
    const failed = await step(form.screen, { ...fields, instrument_photo: [photo] });
    expect(failed).toMatchObject({ screen: "TOOL_REGISTER", data: {
      message: expect.stringContaining("instrumenta foto"),
      init_values: { name: "Zāģis", serial: "999", destination: "repair" },
    } });
    mockAccess.mockResolvedValue(null);
    await step(form.screen, { ...fields, instrument_photo: [photo] }, 427);
    expect(mockDownloadInstrument).toHaveBeenCalledTimes(1);
    expect(mockTx.sbStommeTool.create).not.toHaveBeenCalled();
    expect(mockTx.sbStommeToolPhoto.upsert).not.toHaveBeenCalled();
  });

  it("keeps label recognition and manual confirmation for new instruments in WhatsApp", async () => {
    const { step } = await launchManager("project_manager");
    instrumentMocks(["0007"]);
    const start = await step("TOOL_MENU", { choice: "register-tool" });
    expect(start.screen).toBe("TOOL_PHOTO");
    const form = await step("TOOL_ADD", { choice: "read-label", state: start.data.state, photos: [photo] });
    expect(form.screen).toBe("TOOL_REGISTER");
    checkFields(form.screen, form.data);
    expect(form.data.init_values).toMatchObject({ serial: "0007", manufacturer: "Hilti", model: "TE-6" });
    expect(mockTx.sbStommeTool.create).not.toHaveBeenCalled();
    expect(mockTx.sbStommeTool.updateMany).not.toHaveBeenCalled();
  });

  it("registers an instrument directly from a manager invitation without a pending approval", async () => {
    const { step } = await launchManager();
    mockTx.sbStommeTool.create.mockResolvedValue({ id: catalog[0].id });
    const start = await step("TOOL_MENU", { choice: "register-tool" });
    expect(start.screen).toBe("TOOL_PHOTO");
    const form = await step("TOOL_ADD", { choice: "read-label", state: start.data.state, photos: [] });
    expect(form.data.multiple).toBe(false);
    const result = await step(form.screen, {
      choice: "register",
      state: form.data.state,
      destination: "warehouse",
      name: "Āmurs",
      serial: "55001",
    });
    expect(result.screen).toBe("TOOL_SUBMITTED");
    expect(mockTx.sbStommeTool.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          organizationId: pilot.organizationId,
          name: "Āmurs",
          locationKind: "warehouse",
        }),
      }),
    );
    expect(mockTx.sbStommeToolTransferRequest.create).not.toHaveBeenCalled();
  });

  it("combines scanned and manual tools for a direct manager move without using a worker photo batch", async () => {
    const { step } = await launchManager("foreman", true);
    const batch = {
      id: "c9ec7a5a-9ea1-4913-97ac-88c8d92c5ef3",
      photoCount: 1,
      results: [{ status: "read", serials: ["2002"] }],
      mediaExpiresAt: new Date(Date.now() + 60_000),
    };
    mockPhotoBatches.findUniqueOrThrow.mockResolvedValue(batch);
    mockPhotoBatches.findFirst.mockResolvedValue(batch);
    const move = await step("TOOL_MENU", { choice: "move-tools" });
    const review = await step("TOOL_MOVE", {
      choice: "continue-move",
      state: move.data.state,
      tool: move.data.tools[0].id,
      photos: [photo],
      destination: "repair",
    });
    expect(review.screen).toBe("TOOL_REVIEW");
    expect(review.data.items.split("\n")).toHaveLength(2);
    expect(mockPhotoBatches.findUniqueOrThrow).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId_workerId_captureId_fingerprint: expect.objectContaining({
            workerId: "user:manager",
            organizationId: pilot.organizationId,
          }),
        },
      }),
    );
    mockTx.sbStommeTool.updateMany.mockResolvedValue({ count: 2 });
    const result = await step(review.screen, { choice: "submit", draft_id: review.data.draft_id });
    expect(result.data.message).toBe("Pārvietoti instrumenti: 2.");
    expect(mockTx.sbStommeToolMovement.createMany.mock.calls[0][0].data).toHaveLength(2);
    expect(mockTx.sbStommeToolTransferRequest.create).not.toHaveBeenCalled();
  });

  it("denies a manager button without an active grant and never accepts a worker token as a manager token", async () => {
    const manager = {
      id: "manager",
      organizationId: pilot.organizationId,
      lastSelectedSiteIdforWhatsapp: pilot.siteId,
    };
    mockAccess.mockResolvedValue({ organizationId: pilot.organizationId, actor: worker });
    expect(await tryOpenManagerTools(manager, "37120000001")).toBe(false);
    expect(await tryOpenManagerTools({ ...manager, organizationId: "other" }, "37120000001")).toBe(false);
    expect(sendMetaGraphMessage).not.toHaveBeenCalled();
    const session = await launch();
    await session.send(
      {
        action: "INIT",
        flow_token: session.token.replace("sbstomme-darbinieks.", "sbstomme-darbinieks.manager."),
      },
      427,
    );
    await session.step("TOOL_MENU", { choice: "register-tool" }, 427);
    expect(mockTx.sbStommeTool.findMany).not.toHaveBeenCalled();
  });

  function legacyTransferSteps() {
    return {
      step: async (screen: string, data: Record<string, unknown>, status = 200) => {
        const result = await exchangeToolTransfer(
          {
            organizationId: pilot.organizationId,
            workerId: pilot.workerId,
            nonce: "legacy-session",
            projects: await mockProjects(),
          },
          { action: "data_exchange", screen, data },
        );
        expect(result && "data" in result ? 200 : 427).toBe(status);
        return result as Awaited<ReturnType<typeof exchange>>;
      },
    };
  }

  it("uses a single move form for photos, manual tools, and automatic source-project review", async () => {
    instrumentMocks(["2002", "1001", "2002"]);
    const { step } = legacyTransferSteps();
    const move = await step("TOOL_MENU", { choice: "move-tools" });
    checkFields(move.screen, move.data);
    expect(move.data.destinations.map((d: {title:string}) => d.title)).toEqual(["Objekts A", "Objekts B", "Noliktava", "Remonts"]);
    const selected = await step(move.screen, { choice: "append-tool", state: move.data.state, tool: move.data.tools[0].id });
    checkFields(selected.screen, selected.data);
    expect(selected.data.init_values.kept).toEqual([move.data.tools[0].id]);
    const preview = await step(move.screen, { choice: "continue-move", state: selected.data.state,
      kept: selected.data.init_values.kept, photos: [photo], destination: "warehouse" });
    checkFields(preview.screen, preview.data);
    expect(preview.screen).toBe("TOOL_REVIEW");
    expect(preview.data.items.split("\n")).toHaveLength(2);
    expect(mockTx.sbStommeToolTransferRequest.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({siteId:pilot.siteId,destinationKind:"warehouse"}) }));
  });

  it.each([200, 201, 400])("pages %i active tools in groups of 200 and searches across pages", async (count) => {
    instrumentMocks([]);
    const tools = Array.from({ length: count }, (_, i) => ({
      ...catalog[0],
      id: "755def8e-6bc8-4ba8-bccf-" + String(i + 1).padStart(12, "0"),
      serialNumber: String(1000 + i),
      locationSiteId: i < 200 ? pilot.siteId : "another-site",
    }));
    mockTx.sbStommeTool.findMany.mockImplementation(async ({ where, skip, take }) => {
      if (where.id?.in) return tools.filter(t => where.id.in.includes(t.id));
      const term = where.AND[1].OR[1].serialNumber.contains;
      return tools.filter(t => t.serialNumber.includes(term)).slice(skip, skip + take);
    });
    const { step } = legacyTransferSteps();
    const first = await step("TOOL_MENU", { choice: "move-tools" });
    checkFields(first.screen, first.data);
    expect(first.data.tools).toHaveLength(200);
    expect(first.data.search_label).toBe(count === 200 ? "Meklēt" : "Meklēt / nākamā lapa");
    const kept = await step(first.screen, { choice: "append-tool", state: first.data.state, tool: first.data.tools[0].id });
    const filter = (state: string, query = "") => step(first.screen, {
      choice: "filter-tools", state, query, kept: kept.data.init_values.kept,
    });
    const found = await filter(kept.data.state, tools[count - 1].serialNumber);
    expect(found.data.tools).toMatchObject([{ id: tools[count - 1].id + ":1" }]);
    expect(found.data.init_values.kept).toEqual([first.data.tools[0].id]);
    expect((await filter(found.data.state)).data.tools).toEqual(first.data.tools);
    if (count === 200) return;
    const next = await filter(kept.data.state);
    expect(next.data.tools).toHaveLength(count - 200);
    expect(next.data.search_label).toBe("Meklēt / pirmā lapa");
    expect([...first.data.tools, ...next.data.tools].map(t => t.id)).toEqual(tools.map(t => t.id + ":1"));
    expect(next.data.init_values.kept).toEqual([first.data.tools[0].id]);
    expect((await filter(next.data.state)).data.tools).toEqual(first.data.tools);
    const pick = await step(next.screen, {
      choice: "continue-move", state: next.data.state, kept: next.data.init_values.kept,
      tool: next.data.tools[0].id, destination: "repair",
    });
    checkFields(pick.screen, pick.data);
    expect(pick.screen).toBe("TOOL_APPROVER");
    expect(await step(pick.screen, { choice: "choose-approver", state: pick.data.state, approver: "foreign" })).toMatchObject({ screen: "TOOL_APPROVER" });
    expect(mockTx.sbStommeToolTransferRequest.create).not.toHaveBeenCalled();
    expect(await step(pick.screen, { choice: "choose-approver", state: pick.data.state, approver: pilot.siteId })).toMatchObject({ screen: "TOOL_REVIEW" });
  });

  it("includes tools without a location or linked site and submits both for approval", async () => {
    instrumentMocks([]);
    const tools = [
      { ...catalog[0], locationKind: "unknown", locationSiteId: null, locationName: null },
      { ...catalog[1], locationKind: "unmapped", locationSiteId: null, locationName: "Vecais objekts" },
    ];
    mockTx.sbStommeTool.findMany.mockImplementation(async ({ where }) => where.id?.in
      ? tools.filter(t => where.id.in.includes(t.id)) : tools);
    const { step } = legacyTransferSteps();
    const move = await step("TOOL_MENU", { choice: "move-tools" });
    const visibility = {
      organizationId: pilot.organizationId, writtenOffAt: null,
      OR: [
        { locationKind: "project", locationSiteId: { in: [pilot.siteId, "another-site"] } },
        { locationKind: { in: ["warehouse", "repair", "unknown", "unmapped"] }, locationSiteId: null },
      ],
    };
    expect(mockTx.sbStommeTool.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { AND: [visibility, expect.anything()] }, skip: 0, take: 201,
    }));
    expect(move.data.tools[0].description).toContain("Nav norādīta");
    expect(move.data.tools[1].description).toContain("Vecais objekts");
    const kept = await step(move.screen, { choice: "append-tool", state: move.data.state, tool: move.data.tools[0].id });
    const review = await step(move.screen, {
      choice: "continue-move", state: kept.data.state, kept: kept.data.init_values.kept,
      tool: move.data.tools[1].id, destination: "project:" + pilot.siteId,
    });
    expect(review.screen).toBe("TOOL_REVIEW");
    const saved = mockTx.sbStommeToolTransferRequest.create.mock.calls[0][0].data;
    expect(saved.items).toMatchObject([
      { snapshot: { locationKind: "unknown", locationSiteId: null } },
      { snapshot: { locationKind: "unmapped", locationSiteId: null } },
    ]);
    mockTx.sbStommeToolTransferRequest.findFirst.mockResolvedValue({ ...saved, createdAt: new Date(), status: "draft" });
    mockTx.sbStommeToolTransferRequest.updateMany.mockResolvedValue({ count: 1 });
    const submit = () => step(review.screen, { choice: "submit", draft_id: review.data.draft_id });
    expect(await submit()).toMatchObject({ screen: "TOOL_SUBMITTED" });
    expect(mockTx.sbStommeTool.findMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: { ...visibility, id: { in: tools.map(t => t.id) } },
    }));
    tools[1].locationName = "Cita vieta";
    expect(await submit()).toMatchObject({ screen: "TOOL_REVIEW", data: { can_submit: false } });
    expect(mockTx.sbStommeToolTransferRequest.updateMany).toHaveBeenCalledTimes(1);
  });

  it("resolves ambiguous matches explicitly and lets a worker skip an unreadable label", async () => {
    instrumentMocks(["1001", "unknown"]);
    const matches = catalog.map(t=>({...t,serialNumber:"1001"}));
    mockTx.sbStommeTool.findMany.mockImplementation(async ({where}) => where.id?.in
      ? matches.filter(t=>where.id.in.includes(t.id)) : matches);
    const { step } = legacyTransferSteps();
    const move = await step("TOOL_MENU", { choice: "move-tools" });
    const first = await step(move.screen, { choice: "continue-move", state: move.data.state, photos: [photo], destination: "repair" });
    expect(first).toMatchObject({screen: "TOOL_CHECK",data: { can_pick:true, can_add:false }});
    expect(first.data.matches).toHaveLength(2);
    const second = await step(first.screen,{choice:"resolve",state:first.data.state,match:first.data.matches[1].id,serial:"1001"});
    expect(second.data.can_skip).toBe(true);
    const review = await step(second.screen,{choice:"skip-match",state:second.data.state});
    expect(review.screen).toBe("TOOL_REVIEW");
    expect(review.data.items).toContain(matches[1].name);
    expect(review.data.items).not.toContain(matches[0].name);
  });

  it("allows manual registration without sending a photo for recognition",async()=>{
    instrumentMocks([]);
    const {step}=legacyTransferSteps();
    const add=await step("TOOL_MENU",{choice:"register-tool"});
    const form=await step(add.screen,{choice:"read-label",state:add.data.state,photos:[]});
    expect(form).toMatchObject({screen:"TOOL_REGISTER",data:{init_values:{}}});
    const result=await step(form.screen,{choice:"register",state:form.data.state,destination:"project:"+pilot.siteId,name:"Urbis",serial:"0022"});
    expect(result.screen).toBe("TOOL_SUBMITTED");
    expect(mockPhotoBatches.createMany).not.toHaveBeenCalled();
    expect(mockStartToolPhotoWorkflow).not.toHaveBeenCalled();
  });

  it("asks only about unknown serials and retains the other matched instruments", async () => {
    instrumentMocks(["1001","2009"]);
    const {step}=legacyTransferSteps();
    const move=await step("TOOL_MENU",{choice:"move-tools"});
    const fix=await step(move.screen,{choice:"continue-move",state:move.data.state,photos:[photo],destination:"warehouse"});
    checkFields(fix.screen,fix.data);
    expect(fix).toMatchObject({screen:"TOOL_CHECK",data:{can_add:true,init_values:{serial:"2009"}}});
    const added=await step(fix.screen,{choice:"add-unmatched",state:fix.data.state,serial:"2009"});
    expect(added).toMatchObject({screen:"TOOL_REGISTER",data:{init_values:{serial:"2009"}}});
    const preview=await step(fix.screen,{choice:"resolve",state:fix.data.state,serial:"20 02"});
    expect(preview.screen).toBe("TOOL_REVIEW");
    expect(preview.data.items.split("\n")).toHaveLength(2);
  });

  it("prefills a registration, rejects duplicate serials and requires an authorized approval project",async()=>{
    instrumentMocks(["0007"]);
    const {step}=legacyTransferSteps();
    const add=await step("TOOL_MENU",{choice:"register-tool"});
    checkFields(add.screen,add.data);
    const form=await step(add.screen,{choice:"read-label",state:add.data.state,photos:[photo]});
    checkFields(form.screen,form.data);
    expect(form.data.init_values).toMatchObject({serial:"0007",manufacturer:"Hilti",model:"TE-6"});
    const submit=(serial:string,approver:string)=>step(form.screen,{...form.data.init_values,name:"Urbis",choice:"register",state:form.data.state,destination:"repair",serial,approver});
    expect(await submit("10 01",pilot.siteId)).toMatchObject({screen:"TOOL_REGISTER",data:{message:expect.stringContaining("jau ir reģistrēts")}});
    expect(await submit("0007","foreign")).toMatchObject({screen:"TOOL_REGISTER"});
    expect(mockTx.sbStommeToolTransferRequest.create).not.toHaveBeenCalled();
    const result=await submit("00 07",pilot.siteId);
    expect(result).toMatchObject({screen:"TOOL_SUBMITTED",data:{message:expect.stringContaining("Gaida apstiprinājumu")}});
    const saved=mockTx.sbStommeToolTransferRequest.create.mock.calls[0][0].data;
    expect(saved).toMatchObject({status:"pending",siteId:pilot.siteId,destinationKind:"repair",items:[{name:"Urbis",serialNumber:"0007",registration:{manufacturer:"Hilti",model:"TE-6"}}]});
    mockTx.sbStommeToolTransferRequest.findFirst.mockResolvedValue(saved);
    expect((await submit("0007",pilot.siteId)).screen).toBe("TOOL_SUBMITTED");
    expect(mockTx.sbStommeToolTransferRequest.create).toHaveBeenCalledTimes(1);
    mockTx.sbStommeToolTransferRequest.findFirst.mockResolvedValue(null);
    mockTx.sbStommeToolTransferRequest.findMany.mockResolvedValue([saved]);
    expect(await submit("0007",pilot.siteId)).toMatchObject({screen:"TOOL_REGISTER",data:{message:expect.stringContaining("jau gaida")}});
  });

  it("recognizes a photo batch once and matches corrected scan text without editing inventory", async () => {
    const batchId = "c9ec7a5a-9ea1-4913-97ac-88c8d92c5ef3";
    const toolId = "755def8e-6bc8-4ba8-bccf-37d20848f00f";
    const readings = [{ serial: "55 417", status: "read" }];
    const batch = {
      id: batchId, photoCount: 1, results: readings,
      mediaExpiresAt: new Date(Date.now() + 60_000),
    };
    const media = {
      cdn_url: "https://mmg.whatsapp.net/test-label",
      encryption_metadata: {
        encryption_key: "test", hmac_key: "test", iv: "test",
        encrypted_hash: "test", plaintext_hash: "test-label-1",
      },
    };
    mockPhotoBatches.findUniqueOrThrow
      .mockResolvedValueOnce({ ...batch, results: null })
      .mockResolvedValueOnce(batch);
    mockPhotoBatches.updateMany.mockResolvedValue({ count: 1 });
    mockPhotoBatches.findFirst.mockResolvedValue(batch);
    mockStartToolPhotoWorkflow.mockResolvedValue({});
    const tool = {
      id: toolId, revision: 1, name: "Slīpmašīna", serialNumber: "55411",
      model: "AG 6D-22-125", manufacturer: "Hilti",
      locationKind: "warehouse", locationSiteId: null, locationName: null,
    };
    mockTx.sbStommeTool.findMany.mockResolvedValue([tool]);
    mockTx.sbStommeToolTransferRequest.create.mockResolvedValue({
      id: "ce30dc14-e88d-461b-9c4e-e23cfa2163a0", destinationName: "Testa projekts",
    });

    const { step } = legacyTransferSteps();
    const capture = await step("TOOL_MENU", { choice: "capture-photos" });
    checkFields(capture.screen, capture.data);
    const scan = () => step(capture.screen, {
      choice: "scan-photo-inline", capture_id: capture.data.capture_id, photos: [media],
    });
    const first = await scan();
    checkFields(first.screen, first.data);
    expect(first).toMatchObject({ screen: "TOOL_PHOTO_REVIEW", data: {
      batch_id: batchId, edit_1: true, show_1: false, init_values: { serial_1: "55417" },
    } });
    expect(await scan()).toMatchObject({ screen: "TOOL_PHOTO_REVIEW" });
    expect(mockStartToolPhotoWorkflow).toHaveBeenCalledTimes(1);
    expect(mockPhotoBatches.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true }),
    );

    const select = await step(first.screen, {
      choice: "retry-photo-matches", batch_id: batchId,
      review_revision: first.data.review_revision, serial_1: " 554\u00a011 ",
    });
    checkFields(select.screen, select.data);
    expect(select).toMatchObject({
      screen: "TOOL_PHOTO_REVIEW", data: { init_values: { tool_1: `${toolId}:1` }, edit_1: false, show_1: true },
    });
    expect(mockPhotoBatches.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ results: [{ serials: ["55411"], status: "read" }] }),
    }));
    mockPhotoBatches.findFirst.mockResolvedValue({ ...batch, results: [{ serials: ["55411"], status: "read" }] });
    mockTx.sbStommeTool.findMany.mockResolvedValueOnce([
      tool, { ...tool, id: "c7331bb7-a5f1-426d-8ec6-f803121690fd" },
    ]);
    expect(await step(first.screen, {
      choice: "refresh-photo-transfer", batch_id: batchId, review_revision: select.data.review_revision,
    })).toMatchObject({
      screen: "TOOL_PHOTO_REVIEW", data: { init_values: { tool_1: "skip" } },
    });
    const move = await step(select.screen, {
      choice: "review-photo-transfer", batch_id: batchId, review_revision: select.data.review_revision,
      tool_1: `${toolId}:1`, destination: "project",
    });
    expect(move).toMatchObject({ screen: "TOOL_REVIEW", data: { items: expect.stringContaining("55411") } });
    expect(mockStartToolPhotoWorkflow).toHaveBeenCalledTimes(1);
  });

  it("accepts ten photos and refreshes the same screen without another scan", async () => {
    const id = "c9ec7a5a-9ea1-4913-97ac-88c8d92c5ef3";
    const media = Array.from({ length: 10 }, (_, i) => ({
      cdn_url: `https://mmg.whatsapp.net/test-label-${i}`,
      encryption_metadata: {
        encryption_key: "test", hmac_key: "test", iv: "test",
        encrypted_hash: "test", plaintext_hash: `test-label-${i}`,
      },
    }));
    const readings = Array.from({ length: 10 }, (_, i) => (
      i < 3 ? { serial: null, status: "unreadable" } : { serial: null, status: "pending" }
    ));
    const batch = { id, photoCount: 10, results: readings, mediaExpiresAt: new Date(Date.now() + 60_000) };
    mockPhotoBatches.findUniqueOrThrow.mockResolvedValue(batch);
    mockPhotoBatches.findFirst.mockResolvedValue(batch);
    mockPhotoBatches.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 }).mockResolvedValue({ count: 0 });
    mockStartToolPhotoWorkflow.mockResolvedValue({});
    const { step } = legacyTransferSteps();
    const capture = await step("TOOL_MENU", { choice: "capture-photos" });
    const intake = { choice: "scan-photo-inline", capture_id: capture.data.capture_id };
    expect(await step(capture.screen, { ...intake, photos: [...media, media[0]] })).toMatchObject({
      screen: "TOOL_PHOTO_CAPTURE", data: { message: expect.stringContaining("1–10") },
    });
    expect(mockPhotoBatches.createMany).not.toHaveBeenCalled();
    const pending = await step(capture.screen, { ...intake, photos: media });
    checkFields(pending.screen, pending.data);
    expect(pending).toMatchObject({
      screen: "TOOL_PHOTO_REVIEW",
      data: { message: "Apstrādāti 3 no 10 foto. Pēc brīža nospiediet «Pārbaudīt rezultātus» šajā skatā.", footer_choice: "refresh-photo-transfer", can_retry: false },
    });
    expect(mockPhotoBatches.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ photoCount: 10 }) }),
    );
    const ready = readings.map(() => ({ serial: null, status: "unreadable" }));
    mockPhotoBatches.findFirst.mockResolvedValue({ ...batch, results: ready });
    expect(await step(pending.screen, { choice: "refresh-photo-transfer", batch_id: id, review_revision: pending.data.review_revision })).toMatchObject({
      screen: pending.screen, data: { can_retry: true, can_select: false, edit_10: true, init_values: { serial_10: "" } },
    });
    expect(mockStartToolPhotoWorkflow).toHaveBeenCalledTimes(1);
    mockPhotoBatches.findFirst.mockResolvedValue(null);
    await step(pending.screen, { choice: "refresh-photo-transfer", batch_id: id }, 427);
  });

  it("reviews multiple serials from one photo, corrects one, and keeps selections across pages", async () => {
    const batchId = "c9ec7a5a-9ea1-4913-97ac-88c8d92c5ef3";
    const tools = Array.from({ length: 11 }, (_, i) => ({
      id: `755def8e-6bc8-4ba8-bccf-${String(i + 1).padStart(12, "0")}`,
      revision: 1, name: `Instruments ${i + 1}`,
      serialNumber: String(i + 1).padStart(4, "0"), model: "AG 6D-22-125",
      manufacturer: "Hilti", locationKind: "warehouse", locationSiteId: null, locationName: null,
    }));
    const serials = [...tools.slice(0, 10).map(({ serialNumber }) => serialNumber), "00 99"];
    const batch = {
      id: batchId, photoCount: 1, results: [{ status: "read", serials }],
      mediaExpiresAt: new Date(Date.now() + 60_000),
    };
    mockPhotoBatches.findFirst.mockResolvedValue(batch);
    mockPhotoBatches.updateMany.mockResolvedValue({ count: 1 });
    mockTx.sbStommeTool.findMany.mockResolvedValue(tools);
    mockTx.sbStommeToolTransferRequest.create.mockResolvedValue({
      id: "ce30dc14-e88d-461b-9c4e-e23cfa2163a0", destinationName: "Testa projekts",
    });
    const { step } = legacyTransferSteps();
    const review = (choice: string, fields: Record<string, unknown> = {}) =>
      step("TOOL_PHOTO_REVIEW", { choice, batch_id: batchId, ...fields });
    const first = await review("refresh-photo-transfer", { review_revision: "" });
    expect(first.data).toMatchObject({
      review_page: 0, has_more_results: true, label_1: "Foto 1 · 0001", label_10: "Foto 1 · 0010",
    });
    const chooseFirst = { id: "1", tool: `${tools[0].id}:1` };
    const second = await review("next-photo-results", {
      review_revision: first.data.review_revision, review_page: 0, tool_1: chooseFirst.tool, destination: "project",
    });
    checkFields(second.screen, second.data);
    expect(second.data).toMatchObject({
      review_page: 1, label_1: "Foto 1 · 0099", selections: [chooseFirst],
      edit_1: true, init_values: { serial_1: "0099" },
    });
    const state = { review_revision: second.data.review_revision, review_page: 1, selections: second.data.selections, destination: "project" };
    const fixed = await review("retry-photo-matches", { ...state, serial_1: "00\t11" });
    expect(fixed.data).toMatchObject({ label_1: "Foto 1 · 0011", init_values: { destination: "project" }, selections: [chooseFirst] });
    const updated = [{ status: "read", serials: [...serials.slice(0, 10), "0011"] }];
    expect(mockPhotoBatches.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ results: updated }) }),
    );
    mockPhotoBatches.findFirst.mockResolvedValue({ ...batch, results: updated });
    mockTx.sbStommeTool.findMany.mockResolvedValueOnce(tools).mockResolvedValueOnce([tools[0], tools[10]]);
    const move = await review("review-photo-transfer", {
      ...state, review_revision: fixed.data.review_revision, tool_1: `${tools[10].id}:1`,
    });
    expect(move).toMatchObject({ screen: "TOOL_REVIEW", data: { items: expect.stringMatching(/0001[\s\S]+0011/) } });
  });

  it("shows a serial found in several photos once and includes it once in the transfer", async () => {
    const batchId = "c9ec7a5a-9ea1-4913-97ac-88c8d92c5ef3";
    const tool = {
      id: "755def8e-6bc8-4ba8-bccf-37d20848f00f", revision: 1, name: "Urbis",
      serialNumber: "121028", model: "AG 6D-22-125", manufacturer: "Hilti",
      locationKind: "warehouse", locationSiteId: null, locationName: null,
    };
    const results = [
      { status: "read", serials: ["121028"] },
      { status: "read", serials: ["12\u00a01028"] },
      { status: "read", serials: ["121029"] },
    ];
    const batch = { id: batchId, photoCount: 3, results, mediaExpiresAt: new Date(Date.now() + 60_000) };
    mockPhotoBatches.findFirst.mockResolvedValue(batch);
    mockPhotoBatches.updateMany.mockResolvedValue({ count: 1 });
    mockTx.sbStommeTool.findMany.mockResolvedValue([tool]);
    mockTx.sbStommeToolTransferRequest.create.mockResolvedValue({
      id: "ce30dc14-e88d-461b-9c4e-e23cfa2163a0", destinationName: "Testa projekts",
    });

    const { step } = legacyTransferSteps();
    const review = (choice: string, fields: Record<string, unknown> = {}) =>
      step("TOOL_PHOTO_REVIEW", { choice, batch_id: batchId, ...fields });
    const initial = await review("refresh-photo-transfer");
    expect(initial.data.message).toContain("Atrasti instrumenti: 1 · Dublikāti: 1 · Bez atbilstības: 1");
    expect(initial.data.photos).toEqual([
      { id: "1", title: "Foto 1", description: "121028" },
      { id: "3", title: "Foto 3", description: "121029" },
    ]);

    const fixed = await review("save-photo-serial", { correction_photo: "3", correction_serial: "121028" });
    expect(fixed.data).toMatchObject({
      photos: [{ id: "1", title: "Foto 1", description: "121028" }],
      show_1: true,
      show_2: false,
      init_values: { tool_1: `${tool.id}:1`, tool_2: "skip" },
    });
    expect(fixed.data.message).toContain("Atrasti instrumenti: 1 · Dublikāti: 2 · Bez atbilstības: 0");
    mockPhotoBatches.findFirst.mockResolvedValue({
      ...batch, results: results.map(() => ({ status: "read", serials: ["121028"] })),
    });
    const move = await review("review-photo-transfer", { tool_1: `${tool.id}:1`, destination: "project" });
    expect(move).toMatchObject({ screen: "TOOL_REVIEW", data: { items: "Urbis · 121028 · Noliktava" } });
    expect(mockTx.sbStommeToolTransferRequest.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ items: [expect.objectContaining({ id: tool.id })] }) }),
    );
  });

  it("shows matches and editable misses together and retries both inline inputs", async () => {
    const id = "c9ec7a5a-9ea1-4913-97ac-88c8d92c5ef3";
    const tools = ["121028", "320702", "352509"].map((serialNumber, i) => ({
      id: `755def8e-6bc8-4ba8-bccf-${String(i + 1).padStart(12, "0")}`,
      revision: 1, name: `Instruments ${i + 1}`, serialNumber, model: "AG 6D-22-125",
      manufacturer: "Hilti", locationKind: "warehouse", locationSiteId: null, locationName: null,
    }));
    const results = [
      { status: "read", serials: [tools[0].serialNumber, "320703"] },
      { status: "read", serials: [tools[0].serialNumber] },
      { status: "unreadable", serials: [] },
    ];
    const batch = { id, photoCount: 3, results, mediaExpiresAt: new Date(Date.now() + 60_000) };
    mockPhotoBatches.findFirst.mockResolvedValue(batch);
    mockPhotoBatches.updateMany.mockResolvedValue({ count: 1 });
    mockTx.sbStommeTool.findMany.mockResolvedValue(tools);
    const { step } = legacyTransferSteps();
    const review = (choice: string, fields: Record<string, unknown> = {}) =>
      step("TOOL_PHOTO_REVIEW", { choice, batch_id: id, ...fields });
    const first = await review("refresh-photo-transfer", { review_revision: "" });
    checkFields(first.screen, first.data);
    expect(first.data).toMatchObject({
      message: expect.stringContaining("Atrasti instrumenti: 1 · Dublikāti: 1 · Bez atbilstības: 2"),
      show_1: true, edit_1: false, show_2: false, edit_2: true, edit_3: true, can_retry: true,
      init_values: { tool_1: `${tools[0].id}:1`, serial_2: "320703", serial_3: "" },
    });

    const fixed = await review("retry-photo-matches", {
      review_revision: first.data.review_revision, destination: "project",
      tool_1: "skip", serial_2: "320 702", serial_3: "352509",
    });
    checkFields(fixed.screen, fixed.data);
    expect(fixed.data).toMatchObject({
      message: expect.stringContaining("Atrasti instrumenti: 3 · Dublikāti: 1 · Bez atbilstības: 0"),
      show_1: true, show_2: true, show_3: true, edit_2: false, edit_3: false, can_retry: false,
      init_values: { destination: "project", tool_1: "skip", tool_2: `${tools[1].id}:1`, tool_3: `${tools[2].id}:1` },
    });
    const updatedResults = [
      { status: "read", serials: ["121028", "320702"] },
      results[1],
      { status: "read", serials: ["352509"] },
    ];
    expect(mockPhotoBatches.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ results: updatedResults }) }),
    );
    mockPhotoBatches.findFirst.mockResolvedValue({ ...batch, results: updatedResults });
    const stale = await review("retry-photo-matches", {
      review_revision: first.data.review_revision, serial_2: "123456",
    });
    expect(stale.data.message).toContain("Nolasījumi ir mainīti.");
    expect(mockPhotoBatches.updateMany).toHaveBeenCalledTimes(1);
    expect(mockStartToolPhotoWorkflow).not.toHaveBeenCalled();
  });

  it("keeps the existing draft's photo batches available during rollout", async () => {
    const id = "c9ec7a5a-9ea1-4913-97ac-88c8d92c5ef3";
    const batch = { id, photoCount: 1, results: null, mediaExpiresAt: new Date(Date.now() + 60_000) };
    mockPhotoBatches.findFirst.mockResolvedValue(batch);
    mockPhotoBatches.updateMany.mockResolvedValue({ count: 0 });
    const { step } = legacyTransferSteps();
    expect(await step("TOOL_PHOTO_BATCHES", { choice: "open-photo-batch", batch_id: id })).toEqual({
      screen: "TOOL_PHOTO_PENDING", data: { batch_id: id },
    });
    expect(mockStartToolPhotoWorkflow).not.toHaveBeenCalled();
    expect(mockPhotoBatches.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id, organizationId: pilot.organizationId, workerId: pilot.workerId }),
    }));
    mockPhotoBatches.findFirst.mockResolvedValue(null);
    await step("TOOL_PHOTO_PENDING", { choice: "refresh-photo-batch", batch_id: id }, 427);
  });

  it("validates legacy transfers between organization projects and rejects unavailable destinations", async () => {
    const receiving = { id: "another-site", name: "Otrais objekts", language: "lv" };
    const sending = { id: pilot.siteId, name: "Testa projekts", language: "lv" };
    mockProjects.mockResolvedValue([sending, receiving]);
    const id = "755def8e-6bc8-4ba8-bccf-37d20848f00f";
    const draftId = "c9ec7a5a-9ea1-4913-97ac-88c8d92c5ef3";
    mockTx.sbStommeTool.findMany.mockResolvedValue([{
      id, revision: 1, name: "Urbis", serialNumber: "0001",
      locationKind: "project", locationSiteId: sending.id, locationName: sending.name,
    }]);
    mockTx.sbStommeToolTransferRequest.create.mockResolvedValue({
      id: draftId, destinationName: receiving.name,
    });
    const item = { id, revision: 1, name: "Urbis", serialNumber: "0001", fromLocation: sending.name };
    const request = {
      items: [item], siteId: receiving.id, destinationKind: "project",
      destinationName: receiving.name, createdAt: new Date("2026-12-23"),
    };
    mockTx.sbStommeToolTransferRequest.findFirst
      .mockResolvedValueOnce({ ...request, status: "draft" })
      .mockResolvedValueOnce({ ...request, status: "pending" })
      .mockResolvedValueOnce(null);
    mockTx.sbStommeToolTransferRequest.updateMany.mockResolvedValue({ count: 1 });
    mockTx.sbStommeToolTransferRequest.findMany.mockImplementation(async ({ where }) => (
      where.status === "pending" ? [] : [{
        status: "approved", submittedAt: new Date("2026-12-23"),
        destinationName: receiving.name, items: [{ ...item, outcome: "moved" }],
      }]
    ));
    const { step } = legacyTransferSteps();
    const search = await step("TOOL_MENU", { choice: "new-transfer" });
    expect(search.screen).toBe("TOOL_SEARCH");
    const selected = await step(search.screen, { choice: "search", query: "0001" });
    checkFields(selected.screen, selected.data);
    expect(selected.data.tools).toMatchObject([{ id: `${id}:1`, title: "Urbis" }]);
    expect(selected.data.destinations).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: `project:${sending.id}` }),
      expect.objectContaining({ id: `project:${receiving.id}` }),
      expect.objectContaining({ id: `warehouse:${sending.id}` }),
    ]));
    expect(await step(selected.screen, {
      choice: "preview", tools: [selected.data.tools[0].id], destination: "project:unapproved",
    })).toMatchObject({ screen: "TOOL_SELECT" });
    expect(mockTx.sbStommeToolTransferRequest.create).not.toHaveBeenCalled();
    const review = await step(selected.screen, {
      choice: "preview", tools: [selected.data.tools[0].id], destination: `project:${receiving.id}`,
    });
    checkFields(review.screen, review.data);
    expect(review.data.items).toContain("0001");
    expect(review.data.message).toContain(receiving.name);
    expect(mockTx.sbStommeToolTransferRequest.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ siteId: receiving.id }) }),
    );
    expect(mockTx.sbStommeToolTransferRequest.updateMany).not.toHaveBeenCalled();
    const submit = () => step(review.screen, { choice: "submit", draft_id: draftId });
    expect(await submit()).toMatchObject({
      screen: "TOOL_SUBMITTED", data: { message: expect.stringContaining("Gaida apstiprinājumu") },
    });
    expect(await submit()).toMatchObject({ screen: "TOOL_SUBMITTED" });
    expect(mockTx.sbStommeToolTransferRequest.updateMany).toHaveBeenCalledTimes(1);
    expect(await step("TOOL_MENU", { choice: "transfer-history" })).toMatchObject({
      screen: "TOOL_REQUESTS", data: { message: expect.stringContaining("Apstiprināts\nPārvietoti instrumenti: 1 no 1.") },
    });
    mockProjects.mockResolvedValue([sending]);
    expect(await submit()).toMatchObject({ screen: "TOOL_REVIEW", data: { can_submit: false } });
    expect(mockTx.sbStommeToolTransferRequest.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ siteId: { in: [sending.id] } }) }),
    );
    expect(mockTx.sbStommeToolTransferRequest.updateMany).toHaveBeenCalledTimes(1);
  });

  it("reviews five of eight scanned tools for the warehouse across locations and skips the three already there", async () => {
    const siteA = { id: pilot.siteId, name: "Objekts A", language: "lv" };
    const siteB = { id: "another-site", name: "Objekts B", language: "lv" };
    mockProjects.mockResolvedValue([siteA, siteB]);
    const batchId = "207132dd-9d0e-4e29-bcf1-6fb79725384f";
    const draftId = "ce30dc14-e88d-461b-9c4e-e23cfa2163a0";
    const tools = [null, null, null, siteA, siteB, null, siteB, siteA].map((project, i) => ({
      id: `755def8e-6bc8-4ba8-bccf-${String(i + 1).padStart(12, "0")}`, revision: 1,
      name: `Instruments ${i + 1}`, serialNumber: String(121021 + i),
      model: "TE-6", manufacturer: "Hilti",
      locationKind: project ? "project" : i === 5 ? "repair" : "warehouse",
      locationSiteId: project?.id ?? null,
      locationName: project?.name ?? null,
    }));
    mockPhotoBatches.findFirst.mockResolvedValue({
      id: batchId, photoCount: tools.length, mediaExpiresAt: new Date(Date.now() + 60_000),
      results: tools.map(({ serialNumber }) => ({ status: "read", serials: [serialNumber] })),
    });
    mockTx.sbStommeTool.findMany.mockImplementation(async ({ where }) => (
      where.id?.in ? tools.filter(({ id }) => where.id.in.includes(id)) : tools
    ));
    mockTx.sbStommeToolTransferRequest.create.mockResolvedValue({
      id: draftId, destinationName: "Noliktava",
    });
    const { step } = legacyTransferSteps();
    const scan = await step("TOOL_PHOTO_REVIEW", {
      choice: "refresh-photo-transfer", batch_id: batchId, review_revision: "",
    });
    const review = (items: typeof tools) => step(scan.screen, {
      choice: "review-photo-transfer", batch_id: batchId,
      review_revision: scan.data.review_revision, destination: `warehouse:${siteA.id}`,
      ...Object.fromEntries(items.map((tool, i) => [`tool_${i + 1}`, `${tool.id}:1`])),
    });
    const partial = await review(tools);
    checkFields(partial.screen, partial.data);
    expect(partial).toMatchObject({
      screen: "TOOL_REVIEW",
      data: { can_submit: true, draft_id: draftId, message: expect.stringContaining("Instrumenti pieprasījumā: 5 no 8.\nJau galamērķī: 3.") },
    });
    expect(partial.data.items.split("\n")).toHaveLength(5);
    expect(partial.data.items).toContain("Objekts B");
    expect(partial.data.items).toContain("Remonts");
    expect(mockTx.sbStommeToolTransferRequest.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({
        siteId: siteA.id, destinationKind: "warehouse",
        items: tools.slice(3).map(({ id }) => expect.objectContaining({ id })),
      }) }),
    );
    expect(await review(tools.slice(0, 3))).toMatchObject({
      screen: "TOOL_REVIEW",
      data: { can_submit: false, draft_id: "", message: expect.stringContaining("Jau galamērķī: 3.") },
    });
    expect(mockTx.sbStommeToolTransferRequest.create).toHaveBeenCalledTimes(1);
  });

  it("skips existing pending transfers and rechecks the remaining tools on submission", async () => {
    const draftId = "ce30dc14-e88d-461b-9c4e-e23cfa2163a0";
    const tools = Array.from({ length: 4 }, (_, i) => ({
      id: `755def8e-6bc8-4ba8-bccf-${String(i + 1).padStart(12, "0")}`, revision: 1,
      name: `Instruments ${i + 1}`, serialNumber: String(121021 + i),
      model: "TE-6", manufacturer: "Hilti", locationKind: "warehouse",
      locationSiteId: null, locationName: null,
    }));
    const entries = tools.map(({ id, revision, name, serialNumber }) => ({
      id, revision, name, serialNumber, fromLocation: "Noliktava",
    }));
    mockTx.sbStommeTool.findMany
      .mockResolvedValueOnce(tools)
      .mockResolvedValueOnce([
        { ...tools[1], revision: 2, locationKind: "project", locationSiteId: pilot.siteId },
        tools[2], tools[3],
      ]);
    mockTx.sbStommeToolTransferRequest.findMany
      .mockResolvedValueOnce([{ items: [entries[0]] }])
      .mockResolvedValueOnce([{ items: [entries[2]] }]);
    mockTx.sbStommeToolTransferRequest.create.mockResolvedValue({
      id: draftId, destinationName: "Testa projekts",
    });
    mockTx.sbStommeToolTransferRequest.findFirst.mockResolvedValue({
      status: "draft", items: entries.slice(1), createdAt: new Date("2026-12-25"),
      siteId: pilot.siteId, destinationKind: "project", destinationName: "Testa projekts",
    });
    mockTx.sbStommeToolTransferRequest.updateMany.mockResolvedValue({ count: 1 });
    const { step } = legacyTransferSteps();
    const review = await step("TOOL_SELECT", {
      choice: "preview", tools: tools.map(({ id }) => `${id}:1`), destination: "project",
    });
    expect(review.data.message).toContain("Instrumenti pieprasījumā: 3 no 4.");
    expect(review.data.message).toContain("Jau gaida apstiprinājumu citā pieprasījumā: 1.");
    expect(mockTx.sbStommeToolTransferRequest.findMany).toHaveBeenCalledWith({
      where: {
        organizationId: pilot.organizationId, status: "pending",
        OR: tools.map(({ id }) => ({ items: { array_contains: [{ id }] } })),
      },
      select: { items: true },
    });
    const submitted = await step(review.screen, { choice: "submit", draft_id: draftId });
    expect(submitted).toMatchObject({
      screen: "TOOL_SUBMITTED",
      data: { message: expect.stringContaining("Instrumenti pieprasījumā: 1 no 3.\nJau galamērķī: 1.\nJau gaida apstiprinājumu citā pieprasījumā: 1.\nGaida apstiprinājumu.") },
    });
    expect(mockTx.sbStommeToolTransferRequest.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "pending", items: [entries[3]] }) }),
    );
  });

  it.each(["1597839968819044", "1055287970952741", toolsDarbinieksId, unifiedDarbinieksId, webMoveDarbinieksId])("upgrades the previous Darbinieks ID %s for new invitations", async (flowId) => {
    process.env.SBSTOMME_WHATSAPP_DARBINIEKS_FLOW_ID = flowId;
    expect(await sendWorkerMessage(command, pilot)).toMatchObject({
      action: { parameters: { flow_id: publishedDarbinieksId, mode: "published" } },
    });
  });

  it("keeps the invitation logo off confirmations and out of other organizations", () => {
    const confirmation = darbinieksInvitation({ ...pilot, language: "lv" }, "Saglabāts");
    expect(confirmation).toMatchObject({ body: { text: "Saglabāts" } });
    expect(confirmation).not.toHaveProperty("header");
    expect(darbinieksInvitation({ ...scope, language: "lv" })).toBeNull();
  });

  it("replaces worker invitations for SB STOMME only, including existing chat buttons", async () => {
    delete process.env.SBSTOMME_WHATSAPP_DARBINIEKS_FLOW_ID;
    for (const message of [
      command, { type: "text", text: { body: "Izvēlne" } },
      { type: "text", text: { body: "Darbs" } }, { type: "text", text: { body: "Hi" } },
      tap("list_reply", "sbstomme:new"), tap("button_reply", "sbstomme:list"),
      tap("list_reply", "sbstomme:inspection"), tap("list_reply", "sbstomme:deviation"),
    ]) {
      const invitation = await sendWorkerMessage(message, { ...pilot, workerId: "another" });
      expect(invitation).toMatchObject({
        type: "flow",
        header: invitationLogo,
        body: { text: "Darba uzskaite" },
        action: { parameters: {
          flow_id: publishedDarbinieksId, mode: "published", flow_cta: "Uzsākt",
        } },
      });
    }
    expect((await sendWorkerMessage(command, scope))?.type).toBe("list");
    expect((await sendWorkerMessage(tap("list_reply", "sbstomme:new"), scope))?.action.parameters)
      .toMatchObject({ flow_id: config.flowId, mode: "published" });
    process.env.SBSTOMME_WHATSAPP_DARBINIEKS_FLOW_ID = "";
    for (const message of [command, tap("list_reply", "sbstomme:inspection"), tap("list_reply", "sbstomme:deviation")]) {
      expect(await sendWorkerMessage(message, pilot)).toMatchObject({
        type: "button", action: { buttons: [
          { reply: { title: "Iesniegt darbu" } }, { reply: { title: "Mani ieraksti" } },
        ] },
      });
    }
  });

  it.each([
    ["en", "Work tracking", "Start"],
    ["ru", "Учёт работ", "Начать"],
  ])("localizes the Darbinieks invitation in %s", async (language, title, button) => {
    mockProjects.mockResolvedValue([{ id: pilot.siteId, name: "Test", language }]);
    expect(await sendWorkerMessage(command, pilot)).toMatchObject({
      header: invitationLogo,
      body: { text: title },
      action: { parameters: { flow_cta: button } },
    });
  });

  it("checks the tenant, expiry, project access, branch and launch on every request", async () => {
    const a = await launch();
    const b = await launch();
    await a.send({ action: "INIT", flow_token: issueWorkFormToken({ ...scope, siteId: null }, pilotConfig) }, 427);
    await a.send({ action: "INIT", flow_token: issueWorkFormToken({ ...pilot, siteId: null }, pilotConfig, 0) }, 427);
    await a.send({ action: "INIT", flow_token: issueWorkFormToken(pilot, config) }, 427);
    await exchange({ action: "INIT" }, a.token, 427);
    const project = await a.select("new");
    const fields = { branch_token: project.data.branch_token, project_id: pilot.siteId };
    expect((await b.step("PROJECT_SELECT", fields)).screen).toBe("REPORT_UNAVAILABLE");
    await a.step("DEVIATION_PROJECT", fields, 427);
    await a.step("INSPECTION_PROJECT", fields, 427);
    mockProjects.mockResolvedValueOnce([]);
    await a.select("list", 427);
    mockProjects.mockResolvedValue([]);
    expect((await a.step("PROJECT_SELECT", fields)).screen).toBe("REPORT_UNAVAILABLE");
    expect(mockTx.sitediaryrecords.create).not.toHaveBeenCalled();
  });

  it.each([["lv", "Mani ieraksti"], ["en", "My reports"], ["ru", "Мои отчёты"]])(
    "shows workers only work and records, even with an inspection grant, in %s", async (language, title) => {
      mockProjects.mockResolvedValue([{ id: pilot.siteId, name: "Test", language }]);
      const { send, select } = await launch();
      expect(await send({ action: "ping" })).toEqual({ data: { status: "active" } });
      const menu = await send({ action: "INIT" });
      expect(menu.screen).toBe("DARBINIEKS");
      checkFields(menu.screen, menu.data);
      const empty = follow(menu.data.choices, "list");
      expect(empty).toMatchObject({ screen: "REPORT_DETAILS", data: { title, choice: "new" } });
      expect(menu.data.items).toMatchObject([
        { id: "new" }, { id: "list", "main-content": { title } },
      ]);
      expect(menu.data.choices).toMatchObject([{ id: "new" }, { id: "list" }]);
      await select("deviation", 427);
      await select("inspection", 427);
      expect(JSON.stringify(menu.data.choices)).not.toContain("TOOL_MENU");
      mockTx.sbStommeProjectMember.findMany.mockResolvedValue([]);
      const restricted = await send({ action: "INIT" });
      expect(restricted.data.choices).toMatchObject([
        { id: "new" }, { id: "list" },
      ]);
      expect(JSON.stringify(restricted.data.choices)).not.toContain("INSPECTION_PROJECT");
      await select("inspection", 427);
      expect(await select("list")).toMatchObject({ screen: "REPORT_DETAILS", data: { title, choice: "new" } });
      expect(sendMetaGraphMessage).toHaveBeenCalledTimes(1);
    },
  );

  it("uses the chosen project language and does not save to a revoked project", async () => {
    mockProjects.mockResolvedValue([
      { id: pilot.siteId, name: "Test", language: "lv" },
      { id: "second", name: "Second", language: "en" },
    ]);
    const { send, step } = await launch();
    const menu = await send({ action: "INIT" });
    const project = follow(menu.data.choices, "new");
    const branch_token = project.data.branch_token;
    expect(project.data.projects).toHaveLength(2);
    expect(project.data).toMatchObject({ show_error: false, feedback_text: expect.stringMatching(/\S/) });
    expect(project.data).not.toHaveProperty("error_message");
    expect(project.data.init_values).toEqual({});
    const denied = await step(project.screen, { branch_token, project_id: "other-organization" });
    checkFields(denied.screen, denied.data);
    expect(denied.data.feedback_text).toContain("savas organizācijas");
    expect(denied).toMatchObject({ screen: "PROJECT_SELECT", data: { branch_token, show_error: true } });
    const form = await step(project.screen, { branch_token, project_id: "second" });
    checkFields(form.screen, form.data);
    expect(form.data.form_title).toBe("Work report");
    mockAccess.mockResolvedValue(null);
    const blocked = await step(form.screen, { branch_token, project_token: form.data.project_token });
    expect(blocked.screen).toBe("REPORT_UNAVAILABLE");
    expect(mockTx.sitediaryrecords.create).not.toHaveBeenCalled();
  });

  it("saves once, browses only owned reports, and edits a pending report in one chat invitation", async () => {
    const entries = captureDiary();
    const attachment = { key: "draft-photo", url: "https://utfs.io/f/draft-photo" };
    mockUploadPhotos.mockResolvedValueOnce([attachment]);
    const { token, open, send, step } = await launch();
    const form = await open("new");
    expect(form.screen).toBe("WORK_REPORT");
    const fields = {
      branch_token: form.data.branch_token, project_token: form.data.project_token,
      work_date: "2026-12-14", work: form.data.works[0].id, location: form.data.locations[0].id,
      time_input: "range", start_time: "08:00", end_time: "11:30",
      quantity: "3,5", quantity_kind: "units", comments: "Testa komentārs",
      photos: [{ media_id: "draft-photo" }],
    };
    const invalid = await step(form.screen, { ...fields, quantity: "0" });
    checkFields(invalid.screen, invalid.data);
    expect(invalid.data).toMatchObject({ show_error: true, feedback_text: expect.stringMatching(/\S/) });
    const review = await step(form.screen, fields);
    checkFields(review.screen, review.data);
    expect(review.screen).toBe("REPORT_PREVIEW");
    const confirm = { ...fields, confirmation: review.data.confirmation };
    expect((await step(review.screen, { ...confirm, quantity: "4" })).screen).toBe("REPORT_UNAVAILABLE");
    expect(entries).toHaveLength(0);
    expect((await step(review.screen, confirm)).screen).toBe("REPORT_SAVED");
    expect((await step(review.screen, confirm)).screen).toBe("REPORT_SAVED");
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ ...pilot, Photos: [attachment.url] });
    expect(mockUploadPhotos).toHaveBeenCalledTimes(1);
    const entry = entries[0];
    entries.push(
      { ...entry, diaryNumber: 9000, workerId: "another" },
      { ...entry, diaryNumber: 9001, organizationId: "another" },
      { ...entry, diaryNumber: 9002, siteId: "another" },
      { ...entry, diaryNumber: 9003, archivedAt: new Date() },
    );
    const menu = await send({ action: "INIT" });
    const list = follow(menu.data.choices, "list");
    expect(list.screen).toBe("MY_REPORTS");
    expect(list.data.records).toMatchObject([{ id: "view:8123" }]);
    for (const number of [9000, 9001, 9002, 9003]) {
      const missing = await step(list.screen, { choice: `view:${number}` });
      expect(missing.data).toMatchObject({ choice: "new", notes: "", work: "" });
    }
    const view = follow(list.data.records as Parameters<typeof follow>[0], "view:8123");
    expect(view.screen).toBe("REPORT_DETAILS");
    expect(view.data).toMatchObject({ choice: "edit:8123", button: "Labot" });
    expect(view.data.summary).toContain("Testa projekts");
    expect(view.data.work).toContain("08:00–11:30");
    expect(view.data.work).toContain("3,5 m²");
    expect(view.data.notes).toContain(fields.comments);
    mockTx.site.findUnique.mockResolvedValue({
      name: "Testa projekts",
      siteDiaryRecordsMap: {
        Location: { DropDownOptions: { wing: "Rietumu spārns" } },
      },
    });
    const edit = () => step(view.screen, { choice: view.data.choice, revision: view.data.revision });
    const project = await edit();
    expect(project.screen).toBe("PROJECT_SELECT");
    checkFields(project.screen, project.data);
    const editForm = await step(project.screen, {
      project_id: entry.siteId, branch_token: project.data.branch_token,
    });
    expect(editForm.data.locations.map(({ title }: { title: string }) => title)).toEqual([
      "Rietumu spārns",
      "2. stāvs",
    ]);
    expect(editForm.data.init_values).toMatchObject({
      comments: fields.comments,
      start_time: "08:00",
      location: fields.location,
    });
    const changes = {
      ...fields, branch_token: editForm.data.branch_token,
      project_token: editForm.data.project_token, comments: "Labots", photos: [],
    };
    const preview = await step(editForm.screen, changes);
    const save = await step(preview.screen, { ...changes, confirmation: preview.data.confirmation });
    expect(save.screen).toBe("REPORT_SAVED");
    expect(entry.Comments).toBe("Labots");
    expect(entry.Photos).toEqual([attachment.url]);
    expect((await edit()).screen).toBe("REPORT_DETAILS");
    entry.sbStommeApprovedAt = new Date();
    expect((await edit()).data.choice).toBe("new");
    expect((await step(list.screen, { choice: "view:8123" })).data.button).toBe("Iesniegt darbu");
    expect(mockTx.sitediaryrecords.update).toHaveBeenCalledTimes(1);
    expect(readWorkerMenuAction(complete(token, "8123"))).toBeNull();
    expect(sendMetaGraphMessage).toHaveBeenCalledTimes(1);
  });

  it("keeps report descriptions within 20 characters without shortening the details", async () => {
    const name = "Jaunais Testa Projekts";
    const work = "Betona kolonnu montāža";
    mockProjects.mockResolvedValue([
      { id: pilot.siteId, name, language: "lv" },
      { id: "second", name: "R12", language: "lv" },
    ]);
    mockTx.sitediaryrecords.findMany.mockResolvedValue([
      { ...pilot, id: "long", diaryNumber: 8315, Works: work, Date: new Date("2026-12-15") },
      { ...pilot, id: "short", diaryNumber: 8314, Works: "Krāsošana", Date: new Date("2026-12-15") },
      { ...pilot, siteId: "second", id: "exact", diaryNumber: 8313, Works: "Grīdas montāža", Date: new Date("2026-12-15") },
    ]);
    const { send } = await launch();
    const menu = await send({ action: "INIT" });
    const list = follow(menu.data.choices, "list");
    const rows = list.data.records as Parameters<typeof follow>[0];
    expect(rows).toMatchObject([
      { "main-content": { description: "Betona kolonnu mont…" } },
      { "main-content": { description: "Krāsošana" } },
      { "main-content": { description: "R12 · Grīdas montāža" } },
    ]);
    const detail = follow(rows, "view:8315");
    expect(detail.data.summary).toContain(name);
    expect(detail.data.work).toContain(work);
  });

  it("preloads eight details in one scoped query and contacts the server only for older pages", async () => {
    const records = Array.from({ length: 9 }, (_, i) => ({
      ...pilot, id: `row-${i}`, diaryNumber: 9 - i, Date: new Date("2026-12-14"),
      Works: `Darbs ${9-i}`, Comments: `Piezīme ${9-i}`, sbStommeApprovedAt: i === 0 ? new Date() : null,
      evalMetadata: { internal: "server-only-value" }, Photos: ["https://example.test/hidden"],
    }));
    mockTx.sitediaryrecords.findMany.mockResolvedValue(records).mockResolvedValueOnce(records)
      .mockResolvedValueOnce(records.slice(8));
    const { send, step } = await launch();
    mockProjects.mockClear();
    const menu = await send({ action: "INIT" });
    const list = follow(menu.data.choices, "list");
    const rows = list.data.records as Parameters<typeof follow>[0];
    expect(rows).toHaveLength(9);
    for (const entry of records.slice(0, 8)) {
      const detail = follow(rows, `view:${entry.diaryNumber}`);
      expect(detail.screen).toBe("REPORT_DETAILS");
      expect(detail.data.work).toContain(entry.Works);
      expect(detail.data.notes).toContain(entry.Comments);
      expect(detail.data.choice).toBe(entry.sbStommeApprovedAt ? "new" : `edit:${entry.diaryNumber}`);
    }
    const snapshot = JSON.stringify(menu.data);
    expect(snapshot).not.toContain("server-only-value");
    expect(snapshot).not.toContain("https://example.test/hidden");
    expect(snapshot).not.toContain("Piezīme 1");
    expect(mockProjects).toHaveBeenCalledTimes(1);
    expect(mockTx.sitediaryrecords.findMany).toHaveBeenCalledTimes(1);
    expect(mockTx.sitediaryrecords.findFirst).not.toHaveBeenCalled();
    expect(mockTx.sitediaryrecords.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ ...pilot, archivedAt: null }),
      orderBy: { diaryNumber: "desc" }, take: 9,
    }));
    expect(rows.at(-1)).toMatchObject({
      "on-click-action": { name: "data_exchange", payload: { choice: "before:2" } },
    });
    const older = await step(list.screen, { choice: "before:2" });
    expect(older.data.records).toMatchObject([
      { id: "view:1", "main-content": { description: "Darbs 1" } },
      { id: "list" },
    ]);
    expect(follow(older.data.records, "view:1").data.notes).toContain("Piezīme 1");
    expect(mockTx.sitediaryrecords.findMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({ ...pilot, diaryNumber: { lt: 2 }, archivedAt: null }),
    }));
    expect((await step(older.screen, { choice: "list" })).data.records).toEqual(rows);
    expect(sendMetaGraphMessage).toHaveBeenCalledTimes(1);
  });

  it("uses the saved Darbinieks inspection choices without a standalone inspection flow ID", async () => {
    delete process.env.SBSTOMME_WHATSAPP_INSPECTION_FLOW_ID;
    const second = { id: "another-site", name: "Objekts B" };
    const site = (name: string, otherSettings: Record<string, string[]>) => ({
      name, siteDiaryRecordsMap: { otherSettings },
    });
    let firstSettings: Record<string, string[]> = { sbStommeInspectionProblems: ["Bojāta palete"] };

    mockTx.site.findUnique.mockImplementation(async ({ where }) =>
      where.organizationId !== pilot.organizationId
        ? null
        : where.id === pilot.siteId
          ? site("Test", firstSettings)
          : where.id === second.id
            ? site(second.name, { sbStommeDarbinieksInspectionProblems: ["Trūkst vienību", "Atlīmēta etiķete"] })
            : null,
    );
    mockTx.sbStommeInspection.findFirst.mockResolvedValue(null);
    mockTx.sbStommeInspection.create.mockResolvedValue({ number: 12 });
    mockUploadPhotos.mockResolvedValue([{ key: "test-photo", url: "https://utfs.io/f/test-photo" }]);
    const { menu, step } = await launchManager();
    const project = follow(menu.data.choices, "inspection");
    expect(await step("DARBINIEKS", { choice: "inspection" })).toMatchObject({ screen: "INSPECTION_PROJECT" });
    const choose = (project_id: string) => step(project.screen, {
      project_id, branch_token: project.data.branch_token, inspection_outcome: "pending",
    });
    const first = await choose(pilot.siteId);
    const secondForm = await choose(second.id);
    const [palete] = first.data.problem_options;
    const [, etikete] = secondForm.data.problem_options;
    expect(palete.title).toBe("Bojāta palete");
    expect(etikete.title).toBe("Atlīmēta etiķete");
    expect(first.data.problem_options).not.toContainEqual(etikete);
    expect(first.data.problem_options.map(({ id }: { id: string }) => id)).toEqual([
      "custom:Bojāta palete", "damage", "quantity", "specification", "quality", "documents", "other",
    ]);
    expect(secondForm.data.problem_options).toEqual([
      { id: "quantity", title: "Trūkst vienību" }, etikete,
    ]);

    const input = {
      branch_token: first.data.branch_token, project_token: first.data.project_token,
      supplier: "Piegādātājs A", inspection_date: inspectionToday(), inspection_outcome: "defects",
      problems: [palete.id],
    };
    const wrongProject = await step(first.screen, { ...input, supplier: "", problems: [etikete.id] });
    expect(wrongProject.data.field_errors).toHaveProperty("problems");
    expect(wrongProject.data.field_errors).toHaveProperty("supplier");
    expect(wrongProject.data.init_values).not.toHaveProperty("problems");
    const photoStep = await step(first.screen, input);
    expect(photoStep.screen).toBe("INSPECTION_DEFECT_PHOTOS");
    const withPhoto = {
      ...input,
      photos: [{ cdn_url: "https://mmg.whatsapp.net/test-photo", encryption_metadata: { encryption_key: "key", hmac_key: "hmac", iv: "iv", encrypted_hash: "encrypted", plaintext_hash: "plaintext" } }],
    };
    const review = await step(photoStep.screen, withPhoto);
    expect(review.screen).toBe("INSPECTION_DEFECT_REVIEW");
    expect(review.data.summary).toContain("Bojāta palete");
    firstSettings = { ...firstSettings, sbStommeDarbinieksInspectionProblems: ["Kvalitātes neatbilstība"] };
    expect((await choose(pilot.siteId)).data.problem_options).toEqual([
      { id: "quality", title: "Kvalitātes neatbilstība" },
    ]);
    const removed = await step(first.screen, { ...input, problems: ["damage"] });
    expect(removed.data.field_errors).toHaveProperty("problems");
    const confirmed = { ...withPhoto, confirmation: review.data.confirmation };
    expect((await step(review.screen, { ...confirmed, problems: [etikete.id] })).screen).toBe("INSPECTION_UNAVAILABLE");
    expect(mockTx.sbStommeInspection.create).not.toHaveBeenCalled();
    expect((await step(review.screen, confirmed)).screen).toBe("INSPECTION_SAVED");
    expect(mockTx.sbStommeInspection.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ siteId: pilot.siteId, problems: ["custom:Bojāta palete"] }),
    }));
  });

  it("uses the existing deviation and inspection reviews and rechecks the inspection grant before saving", async () => {
    mockTx.site.findFirst.mockResolvedValue({name: "Test", sbStommeDeviationCurrency: "SEK"});
    mockTx.sbStommeDeviation.findFirst.mockResolvedValue(null);
    mockTx.sbStommeDeviation.create.mockResolvedValue({ number: 7 });
    mockTx.sbStommeInspection.findFirst.mockResolvedValue(null);
    mockTx.sbStommeInspection.create.mockResolvedValue({ number: 4 });
    delete process.env.SBSTOMME_WHATSAPP_DEVIATION_FLOW_ID;
    const { open, step } = await launchManager();
    const deviation = await open("deviation", "another-site");
    expect(deviation.data.summary).toContain("Jānis Liepa");
    expect(deviation.screen).toBe("DEVIATION_FORM");
    const fields = {
      branch_token: deviation.data.branch_token, project_token: deviation.data.project_token,
      description: "Bojājums", proposed_fix: "Nomainīt", cost_kind: "pending",
    };
    const review = await step(deviation.screen, fields);
    expect(review.screen).toBe("DEVIATION_REVIEW");
    mockAccess.mockResolvedValueOnce(null);
    expect((await step(review.screen, { ...fields, confirmation: review.data.confirmation })).screen)
      .toBe("DEVIATION_UNAVAILABLE");
    expect(mockTx.sbStommeDeviation.create).not.toHaveBeenCalled();
    expect((await step(review.screen, { ...fields, confirmation: review.data.confirmation })).screen)
      .toBe("DEVIATION_SAVED");
    expect(mockTx.sbStommeDeviation.create.mock.calls[0][0].data).toMatchObject({
      reportedBy: "Jānis Liepa", workerId: "user:manager", siteId: "another-site",
    });
    const inspection = await open("inspection");
    expect(inspection.screen).toBe("INSPECTION_FORM");
    expect(inspection.data.outcome_options).toEqual([
      expect.objectContaining({ id: "none" }),
      expect.objectContaining({ id: "defects" }),
    ]);
    expect(inspection.data.problem_options.map(({ id }: { id: string }) => id)).not.toContain("none");
    const input = {
      branch_token: inspection.data.branch_token, project_token: inspection.data.project_token,
      inspection_date: inspectionToday(), supplier: "Test",
      inspection_outcome: "none", problems: [], photos: [],
    };
    const defect = { ...input, inspection_outcome: "defects", problems: ["damage"] };
    const photoStep = await step(inspection.screen, defect);
    expect(photoStep).toMatchObject({
      screen: "INSPECTION_DEFECT_PHOTOS",
      data: {
        message: "Pievieno vismaz vienu defekta foto.",
        project_token: input.project_token,
        branch_token: input.branch_token,
      },
    });
    expect(await step(photoStep.screen, defect)).toEqual(photoStep);
    const withPhoto = {
      ...defect,
      photos: [{ cdn_url: "https://mmg.whatsapp.net/test-photo", encryption_metadata: { encryption_key: "key", hmac_key: "hmac", iv: "iv", encrypted_hash: "encrypted", plaintext_hash: "plaintext" } }],
    };
    const defectReview = await step(photoStep.screen, withPhoto);
    expect(defectReview.screen).toBe("INSPECTION_DEFECT_REVIEW");
    const defectWithoutType = await step(inspection.screen, {
      ...input, inspection_outcome: "defects", problems: ["none"],
    });
    expect(defectWithoutType.data.field_errors).toHaveProperty("problems");
    const preview = await step(inspection.screen, input);
    expect(preview.screen).toBe("INSPECTION_REVIEW");
    const confirmed = { ...input, confirmation: preview.data.confirmation };
    mockAccess.mockResolvedValueOnce(null);
    expect((await step(preview.screen, confirmed)).screen).toBe("INSPECTION_UNAVAILABLE");
    expect(mockTx.sbStommeInspection.create).not.toHaveBeenCalled();
    expect((await step(preview.screen, confirmed)).screen).toBe("INSPECTION_SAVED");
    mockUploadPhotos.mockResolvedValue([{ key: "test-photo", url: "https://utfs.io/f/test-photo" }]);
    expect((await step(defectReview.screen, { ...withPhoto, confirmation: defectReview.data.confirmation })).screen)
      .toBe("INSPECTION_SAVED");
    expect(sendMetaGraphMessage).toHaveBeenCalledTimes(1);
  });
});

it("opens the deviation form from the third button and saves the confirmed report once", async () => {
  process.env.SBSTOMME_WHATSAPP_DEVIATION_FLOW_ID = "67890";
  mockTx.site.findFirst.mockResolvedValue({
    name: "Testa projekts",
    sbStommeDeviationAddress: "Testa iela 1",
    sbStommeDeviationCurrency: "SEK",
  });
  mockTx.workers.findFirst.mockResolvedValue({
    name: "Testa",
    surname: "Darbinieks",
  });
  mockTx.sbStommeDeviation.findFirst.mockResolvedValue(null);
  const storedPhoto = {
    key: "test-photo",
    url: "https://utfs.io/f/test-photo",
  };
  mockUploadPhotos.mockResolvedValue([storedPhoto]);
  mockTx.sbStommeDeviation.create.mockResolvedValue({ number: 7 });
  const nonconformity = {
    id: "00000000-0000-4000-8000-000000000001",
    description: "Bojāta paneļa mala",
    quantity: null,
    unit: "gab",
    pricing: { kind: "fixed", amount: null },
    revision: 1,
    createdAt: "2026-12-17T10:00:00.000Z",
    updatedAt: "2026-12-17T10:00:00.000Z",
    createdBy: "manager",
    updatedBy: "manager",
  };
  const nonconformities = {
    currentWeekProgress: {
      [SB_STOMME_FORMA2_NONCONFORMITIES_KEY]: [nonconformity],
    },
  };

  const menu = await sendWorkerMessage({
    type: "text",
    text: { body: "Izvēlne" },
  });
  expect(menu?.action.buttons).toEqual([
    { type: "reply", reply: { id: "sbstomme:new", title: "Iesniegt darbu" } },
    { type: "reply", reply: { id: "sbstomme:list", title: "Mani ieraksti" } },
    {
      type: "reply",
      reply: { id: "sbstomme:deviation", title: "Neatbilstības" },
    },
  ]);
  const launch = await sendWorkerMessage(
    tap("button_reply", "sbstomme:deviation"),
  );
  expect(launch?.action.parameters).toEqual(
    expect.objectContaining({ flow_id: "67890", mode: "draft" }),
  );
  const token = launch?.action.parameters?.flow_token;
  async function send(payload: Record<string, unknown>, status = 200) {
    const request = encodeRequest({
      version: "3.0",
      flow_token: token,
      ...payload,
    });
    const response = await postDeviation(
      new Request("http://localhost/api/webhook/meta/flow/sbstomme/deviation", {
        method: "POST",
        body: request.rawBody.toString("utf8"),
        headers: { "x-hub-signature-256": request.signature },
      }),
    );
    expect(response.status).toBe(status);
    if (status === 200) return request.decodeResponse(await response.text());
  }
  await send(
    { action: "INIT", flow_token: issueWorkFormToken(scope, config) },
    427,
  );
  const project = await send({ action: "INIT" });
  expect(project.data.init_values).toEqual({ project_id: scope.siteId });
  mockProjects.mockResolvedValueOnce([
    { id: scope.siteId, name: "Testa projekts", language: "lv" },
    { id: "second-site", name: "Otrs projekts", language: "lv" },
  ]);
  expect((await send({ action: "INIT" })).data.init_values).toEqual({});
  const emptyForm = await send({
    action: "data_exchange",
    screen: project.screen,
    data: { project_id: scope.siteId },
  });
  expect(emptyForm.data.show_nonconformities).toBe(false);
  mockTx.analytics.findUnique.mockResolvedValue(nonconformities);
  const form = await send({
    action: "data_exchange",
    screen: project.screen,
    data: { project_id: scope.siteId },
  });
  expect(form.data.summary).toContain("Testa iela 1");
  expect(form.data).toMatchObject({
    title: "Neatbilstības",
    init_values: {},
    show_error: false,
    field_errors: {},
    fix_label: "Kā to novērst? *",
    amount_label: "Summa (SEK) *",
    show_nonconformities: true,
    nonconformity_options: expect.arrayContaining([
      expect.objectContaining({ id: nonconformity.id, title: nonconformity.description }),
    ]),
  });
  expect(mockTx.analytics.findUnique).toHaveBeenLastCalledWith({
    where: { siteId: scope.siteId }, select: { currentWeekProgress: true },
  });
  const data = {
    project_token: form.data.project_token,
    nonconformity_id: nonconformity.id,
    description: "Plaisa sienā",
    proposed_fix: "Pārbaudīt paneli",
    cost_kind: "amount",
    amount: "12,50",
    photos: [
      {
        cdn_url: "https://mmg.whatsapp.net/test-photo",
        encryption_metadata: {
          encryption_key: "key",
          hmac_key: "hmac",
          iv: "iv",
          encrypted_hash: "encrypted",
          plaintext_hash: "plaintext",
        },
      },
    ],
  };
  const invalid = await send({
    action: "data_exchange",
    screen: form.screen,
    data: { ...data, proposed_fix: "  ", amount: "" },
  });
  expect(invalid).toMatchObject({
    screen: "DEVIATION_FORM",
    data: {
      show_error: true,
      error_message: expect.any(String),
      field_errors: expect.objectContaining({ proposed_fix: expect.any(String), amount: expect.any(String) }),
      init_values: { description: "Plaisa sienā", cost_kind: "amount", nonconformity_id: nonconformity.id },
    },
  });
  expect(invalid.data.init_values).not.toHaveProperty("proposed_fix");
  expect(invalid.data.init_values).not.toHaveProperty("amount");
  const foreign = await send({
    action: "data_exchange",
    screen: form.screen,
    data: { ...data, nonconformity_id: "00000000-0000-4000-8000-000000000002" },
  });
  expect(foreign.data.field_errors).toMatchObject({ nonconformity_id: expect.any(String) });
  expect(foreign.data.init_values).not.toHaveProperty("nonconformity_id");
  expect((await send({ action: "data_exchange", screen: form.screen, data: { ...data, nonconformity_id: "other" } })).screen).toBe("DEVIATION_REVIEW");
  const review = await send({
    action: "data_exchange",
    screen: form.screen,
    data,
  });
  expect(review.screen).toBe("DEVIATION_REVIEW");
  expect(review.data.summary).toContain(nonconformity.description);
  expect(mockTx.sbStommeDeviation.create).not.toHaveBeenCalled();
  const confirmed = {
    action: "data_exchange",
    screen: review.screen,
    data: { ...data, confirmation: review.data.confirmation },
  };
  const tampered = await send({
    ...confirmed,
    data: { ...confirmed.data, amount: "1500" },
  });
  expect(tampered.screen).toBe("DEVIATION_UNAVAILABLE");
  const tamperedSelection = await send({ ...confirmed, data: { ...confirmed.data, nonconformity_id: "other" } });
  expect(tamperedSelection.screen).toBe("DEVIATION_UNAVAILABLE");
  mockAccess.mockResolvedValueOnce(null);
  expect((await send(confirmed)).screen).toBe("DEVIATION_UNAVAILABLE");
  expect(mockTx.sbStommeDeviation.create).not.toHaveBeenCalled();
  const receipt = await send(confirmed);
  expect(receipt.data.message).toBe("N-0007 · Atvērts");
  expect(receipt.data).toMatchObject({
    report_number: "7",
    project_token: form.data.project_token,
  });
  expect(mockTx.sbStommeDeviation.create).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        siteId: scope.siteId,
        organizationId: scope.organizationId,
        workerId: scope.workerId,
        description: "Plaisa sienā",
        forma2NonconformityId: nonconformity.id,
        forma2NonconformityDescription: nonconformity.description,
        estimatedCost: "12.50",
        currency: "SEK",
        reportedBy: "Testa Darbinieks",
        photos: [storedPhoto.url],
      }),
    }),
  );
  mockTx.sbStommeDeviation.findFirst.mockResolvedValue({ number: 7 });
  expect(await send(confirmed)).toEqual(receipt);
  expect(mockTx.sbStommeDeviation.create).toHaveBeenCalledTimes(1);
  expect(mockUploadPhotos).toHaveBeenCalledTimes(1);
  if (!token) throw new Error("Missing deviation token");
  const completion = completeReport(token, receipt.data.report_number, receipt.data.project_token);
  const menuAfterCompletion = await sendWorkerMessage(completion);
  expect(menuAfterCompletion).toMatchObject({
    type: "button",
    body: { text: "Paldies, neatbilstības ziņojums ir iesniegts. N-0007" },
    action: {
      buttons: [
        { reply: { id: "sbstomme:new" } },
        { reply: { id: "sbstomme:list" } },
        { reply: { id: "sbstomme:deviation" } },
      ],
    },
  });
  expect(mockTx.sbStommeDeviation.findFirst).toHaveBeenLastCalledWith({
    where: expect.objectContaining({
      number: 7, workerId: scope.workerId, siteId: scope.siteId, organizationId: scope.organizationId,
    }),
    select: { number: true },
  });
});


it.each(["worker", "user"] as const)("accepts an inspection from a designated worker or manager and enforces defect photos (%s)", async (kind) => {
  process.env.SBSTOMME_WHATSAPP_INSPECTION_FLOW_ID = "67891";
  process.env.SBSTOMME_WHATSAPP_DEVIATION_FLOW_ID = "67890";
  mockTx.sbStommeProjectMember.findMany.mockResolvedValue([]);
  mockTx.sbStommeProjectMember.findFirst.mockResolvedValue({ id: "assigned" });
  mockTx.sbStommeInspection.findFirst.mockResolvedValue(null);
  mockTx.sbStommeInspection.create.mockResolvedValue({ number: 4 });
  mockTx.site.findUnique.mockResolvedValue({ id: scope.siteId, name: "Testa projekts" });
  mockTx.workers.findFirst.mockResolvedValue({ name: "Testa", surname: "Darbinieks" });
  mockTx.user.findFirst.mockResolvedValue({ firstName: "Testa", lastName: "Vadītājs" });
  const storedPhoto = { key: "test-photo", url: "https://utfs.io/f/test-photo" };
  mockUploadPhotos.mockResolvedValue([storedPhoto]);
  let token: string | undefined;
  if (kind === "worker") {
    const menuMessage = { type: "text", text: { body: "Izvēlne" } };
    expect((await sendWorkerMessage(menuMessage))?.type).toBe("button");
    mockTx.sbStommeProjectMember.findMany.mockResolvedValue([{ siteId: scope.siteId }]);
    const menu = await sendWorkerMessage(menuMessage);
    expect(menu).toMatchObject({ type: "list", action: { sections: [{ rows: expect.arrayContaining([expect.objectContaining({ id: "sbstomme:inspection" })]) }] } });
    token = (await sendWorkerMessage(tap("list_reply", "sbstomme:inspection")))?.action.parameters?.flow_token;
  } else {
    mockAccess.mockResolvedValue({ organizationId: scope.organizationId, actor: { role: "foreman", userId: "manager", siteId: scope.siteId } });
    const opened = await runWithMetaReplyContext({ businessPhoneNumberId: "test-phone" }, () => tryOpenManagerInspection({ id: "manager", organizationId: scope.organizationId, lastSelectedSiteIdforWhatsapp: scope.siteId }, "37120000001"));
    expect(opened).toBe(true);
    token = (jest.mocked(sendMetaGraphMessage).mock.lastCall?.[0].body.interactive as { action: { parameters: { flow_token: string } } }).action.parameters.flow_token;
  }
  expect(token).toMatch(/^sbstomme-inspection\./);
  async function send(payload: Record<string, unknown>, status = 200) {
    const encoded = encodeRequest({ version: "3.0", flow_token: token, ...payload });
    const result = await postInspection(new Request("http://localhost/api/webhook/meta/flow/sbstomme/inspection", { method: "POST", body: encoded.rawBody.toString("utf8"), headers: { "x-hub-signature-256": encoded.signature } }));
    expect(result.status).toBe(status);
    return status === 200 ? encoded.decodeResponse(await result.text()) : null;
  }
  const project = await send({ action: "INIT" });
  const form = await send({ action: "data_exchange", screen: project.screen, data: { project_id: scope.siteId } });
  expect(form.data).toMatchObject({
    show_error: false,
    message: "",
    supplier_label: "Piegādātājs *",
    date_label: "Pārbaudes datums *",
    problem_label: "Pārbaudes rezultāts *",
  });
  expect(form.data.field_errors).toEqual({});
  expect(form.data.init_values).toEqual({ inspection_date: inspectionToday() });
  const missing = await send({
    action: "data_exchange",
    screen: form.screen,
    data: { project_token: form.data.project_token },
  });
  expect(missing).toMatchObject({
    screen: "INSPECTION_FORM",
    data: {
      show_error: true,
      field_errors: {
        supplier: "Norādi piegādātāju vai darbu izpildītāju.",
        inspection_date: "Norādi derīgu pārbaudes datumu, kas nav nākotnē.",
        problems: "Izvēlies rezultātu. Bez defektiem izvēlies tikai šo atbildi.",
      },
    },
  });
  expect(missing.data.init_values).toEqual({});
  expect(mockTx.sbStommeInspection.create).not.toHaveBeenCalled();
  const incomplete = await send({
    action: "data_exchange",
    screen: form.screen,
    data: {
      project_token: form.data.project_token,
      supplier: "Testa piegādātājs",
      inspection_date: inspectionToday(),
      problems: [],
    },
  });
  expect(incomplete.data.field_errors).toEqual({
    problems: "Izvēlies rezultātu. Bez defektiem izvēlies tikai šo atbildi.",
  });
  expect(incomplete.data.init_values).toEqual({
    supplier: "Testa piegādātājs",
    inspection_date: inspectionToday(),
  });
  const fields = { project_token: form.data.project_token, supplier: "Testa piegādātājs", inspection_date: inspectionToday(), problems: ["damage"], description: "Bojāta mala" };
  for (const { id } of inspectionProblemOptions().filter(
    ({ id }) => id !== "none",
  )) {
    const withoutPhoto = await send({
      action: "data_exchange",
      screen: form.screen,
      data: { ...fields, problems: [id], photos: [] },
    });
    expect(withoutPhoto).toMatchObject({
      screen: "INSPECTION_FORM",
      data: {
        show_error: true,
        message: "Pievieno vismaz vienu defekta foto.",
        error_message: "Pievieno vismaz vienu defekta foto.",
        photo_error: "Pievieno vismaz vienu defekta foto.",
        show_photo_error: true,
        field_errors: { photos: "Pievieno vismaz vienu defekta foto." },
        init_values: {
          supplier: fields.supplier,
          inspection_date: fields.inspection_date,
          problems: [id],
          description: fields.description,
        },
      },
    });
  }
  expect(mockTx.sbStommeInspection.create).not.toHaveBeenCalled();
  expect(mockUploadPhotos).not.toHaveBeenCalled();
  const missingSupplierAndPhoto = await send({
    action: "data_exchange",
    screen: form.screen,
    data: { ...fields, supplier: "", photos: [] },
  });
  expect(missingSupplierAndPhoto.data.field_errors).toMatchObject({
    supplier: expect.any(String),
    photos: "Pievieno vismaz vienu defekta foto.",
  });
  mockTx.site.findUnique.mockResolvedValue({
    id: scope.siteId,
    name: "Testa projekts",
    siteDiaryRecordsMap: {
      otherSettings: {
        sbStommeInspectionProblems: ["Bojāta palete"],
        sbStommeDarbinieksInspectionProblems: ["Atlīmēta etiķete"],
      },
    },
  });
  const configured = await send({ action: "data_exchange", screen: project.screen, data: { project_id: scope.siteId } });
  expect(configured.data.problem_options).toEqual([
    { id: "none", title: "Bez defektiem" },
    { id: "custom:Bojāta palete", title: "Bojāta palete" },
    ...inspectionProblemOptions().slice(1),
  ]);
  const darbinieksOnly = await send({
    action: "data_exchange", screen: form.screen, data: { ...fields, problems: ["custom:Atlīmēta etiķete"] },
  });
  expect(darbinieksOnly.data.field_errors).toHaveProperty("problems");
  expect((await send({ action: "data_exchange", screen: form.screen, data: { ...fields, problems: ["none"], photos: [] } })).screen).toBe("INSPECTION_REVIEW");
  const data = { ...fields, photos: [{ cdn_url: "https://mmg.whatsapp.net/test-photo", encryption_metadata: { encryption_key: "key", hmac_key: "hmac", iv: "iv", encrypted_hash: "encrypted", plaintext_hash: "plaintext" } }] };
  const review = await send({ action: "data_exchange", screen: form.screen, data });
  const confirm = { action: "data_exchange", screen: review.screen, data: { ...data, confirmation: review.data.confirmation } };
  expect((await send({ ...confirm, data: { ...confirm.data, photos: [] } })).screen).toBe("INSPECTION_UNAVAILABLE");
  expect(mockTx.sbStommeInspection.create).not.toHaveBeenCalled();
  expect(mockUploadPhotos).not.toHaveBeenCalled();
  if (kind === "worker") mockTx.sbStommeProjectMember.findFirst.mockResolvedValueOnce(null);
  else mockAccess.mockResolvedValueOnce(null);
  expect((await send(confirm)).screen).toBe("INSPECTION_UNAVAILABLE");
  expect(mockTx.sbStommeInspection.create).not.toHaveBeenCalled();
  const saved = await send(confirm);
  expect(saved).toMatchObject({
    screen: "INSPECTION_SAVED",
    data: {
      message: "PK-0004 · Gaida apstiprinājumu",
      report_number: "4",
      project_token: form.data.project_token,
    },
  });
  expect(mockTx.sbStommeInspection.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ submittedByKind: kind, siteId: scope.siteId, organizationId: scope.organizationId, problems: ["damage"], photos: [storedPhoto.url] }) }));
  mockTx.sbStommeInspection.findFirst.mockResolvedValue({ number: 4 });
  expect(await send(confirm)).toEqual(saved);
  expect(mockTx.sbStommeInspection.create).toHaveBeenCalledTimes(1);
  if (!token) throw new Error("Missing inspection token");
  const completion = completeReport(token, saved.data.report_number, saved.data.project_token);
  if (kind === "worker") {
    const reply = await sendWorkerMessage(completion);
    expect(reply).toMatchObject({
      type: "list",
      body: { text: "Paldies, pieņemšanas kontrole ir iesniegta. PK-0004" },
      action: {
        sections: [{
          rows: expect.arrayContaining([
            expect.objectContaining({ id: "sbstomme:inspection" }),
            expect.objectContaining({ id: "sbstomme:deviation" }),
          ]),
        }],
      },
    });
    mockTx.sbStommeProjectMember.findMany.mockResolvedValue([]);
    expect(await sendWorkerMessage(completion)).toMatchObject({
      type: "button",
      action: { buttons: [
        { reply: { id: "sbstomme:new" } },
        { reply: { id: "sbstomme:list" } },
        { reply: { id: "sbstomme:deviation" } },
      ] },
    });
  } else {
    const sender = jest.mocked(sendMetaGraphMessage);
    const before = sender.mock.calls.length;
    await runWithMetaReplyContext({ businessPhoneNumberId: "test-phone" }, () =>
      handleSbStommeWhatsapp({
        principal: { kind: "user", id: "manager" },
        organizationId: scope.organizationId,
        siteId: scope.siteId,
        recipient: "37120000001",
        workerAction: readWorkerMenuAction(completion),
      }),
    );
    expect(sender.mock.calls).toHaveLength(before + 1);
    expect(sender.mock.lastCall?.[0].body.interactive).toMatchObject({
      type: "button",
      body: { text: "Paldies, pieņemšanas kontrole ir iesniegta. PK-0004" },
      action: { buttons: [{ reply: { id: "sbstomme:inspection" } }] },
    });
  }
  expect(mockTx.sbStommeInspection.findFirst).toHaveBeenLastCalledWith({
    where: expect.objectContaining({
      number: 4, siteId: scope.siteId, organizationId: scope.organizationId,
      submittedByKind: kind, submittedById: kind === "worker" ? scope.workerId : "manager",
    }),
    select: { number: true },
  });
});

it("defers mandatory inspection field errors to the localized endpoint response", () => {
  const screen = inspectionFlow.screens.find(({ id }) => id === "INSPECTION_FORM");
  const form = screen?.layout.children.find(({ type }) => type === "Form");
  expect(form).toMatchObject({
    "error-messages": "${data.field_errors}",
    children: expect.arrayContaining([
      expect.objectContaining({ name: "supplier", required: false }),
      expect.objectContaining({ name: "inspection_date", required: false }),
      expect.objectContaining({ name: "problems", required: false }),
      expect.objectContaining({ type: "TextBody", text: "${data.photo_error}", visible: "${data.show_photo_error}" }),
    ]),
  });
});

it("selects a Monday-to-Sunday inspection export week across a year boundary", () => {
  const { start, end } = inspectionWeek("2026-01-04");
  expect(start.toISOString().slice(0, 10)).toBe("2025-12-29");
  expect(end.toISOString().slice(0, 10)).toBe("2026-01-05");
});

it("places the comments field after the quantity fields and submits it at preview and confirmation", () => {
  const form = workScreen?.layout.children.find(({ type }) => type === "Form");
  const children = form && "children" in form ? form.children : undefined;
  if (!children) throw new Error("Missing work report form");
  const names = children.map((component) =>
    "name" in component ? component.name : component.type,
  );
  expect(names.indexOf("comments")).toBe(names.indexOf("quantity") + 1);
  expect(children).toContainEqual({
    type: "TextArea",
    name: "comments",
    label: "${data.copy.comments}",
    required: false,
    "max-length": 4000,
  });
  expect(children.at(-1)).toMatchObject({
    "on-click-action": { payload: { comments: "${form.comments}" } },
  });
  const preview = flow.screens.find(({ id }) => id === "REPORT_PREVIEW");
  expect(preview?.layout.children.at(-1)).toMatchObject({
    "on-click-action": { payload: { comments: "${screen.WORK_REPORT.form.comments}" } },
  });
});

it("preserves comments through preview, save, older clients and editing", async () => {
  const entries = captureDiary();
  const first = await startReport();
  expect(first.result.data.copy.comments).toBe("Komentārs");
  expect(first.result.data.init_values).not.toHaveProperty("comments");
  const comments = "Jāpārbauda stiprinājumi.\nNepieciešams atkārtots mērījums.";
  const values = { comments: ` ${comments} ` };
  const invalid = await first.submit({ quantity: "0", ...values });
  expect(invalid).toMatchObject({ screen: "WORK_REPORT", data: { init_values: { comments } } });
  const preview = await first.submit(values);
  expect(preview).toMatchObject({ screen: "REPORT_PREVIEW", data: { comments: `Komentārs: ${comments}`, show_comments: true } });
  const tampered = await first.confirm(preview.data.confirmation, { comments: "Mainīts" });
  expect(tampered.screen).toBe("REPORT_UNAVAILABLE");
  await first.confirm(preview.data.confirmation, values);
  expect(entries[0].Comments).toBe(comments);

  const editMessage = () => sendWorkerMessage(tap("button_reply", "sbstomme:edit:8123"));
  const oldClientToken = (await editMessage())?.action.parameters?.flow_token;
  if (!oldClientToken) throw new Error("Missing edit token");
  const oldClient = await startReport(oldClientToken);
  expect(oldClient.result.data.init_values.comments).toBe(comments);
  const oldReview = await oldClient.submit();
  expect(oldReview.data.show_comments).toBe(true);
  await oldClient.confirm(oldReview.data.confirmation);
  expect(entries[0].Comments).toBe(comments);

  const editToken = (await editMessage())?.action.parameters?.flow_token;
  if (!editToken) throw new Error("Missing edit token");
  const edit = await startReport(editToken);
  const cleared = await edit.submit({ comments: "" });
  expect(cleared.data.show_comments).toBe(false);
  await edit.confirm(cleared.data.confirmation, { comments: "" });
  expect(entries).toHaveLength(1);
  expect(entries[0].Comments).toBeNull();
  expect(mockTx.sitediaryrecords.update).toHaveBeenLastCalledWith(expect.objectContaining({
    data: expect.objectContaining({ Comments: null }),
  }));
});

it("uses two quarter-hour dropdowns and forwards their values to the endpoint", async () => {
  const form = workScreen?.layout.children.find(({ type }) => type === "Form");
  if (!form || !("children" in form) || !form.children)
    throw new Error("Missing work report form");
  expect(form).toMatchObject({
    "error-messages": "${data.field_errors}",
    "init-values": {
      start_time: "${data.init_values.start_time}",
      end_time: "${data.init_values.end_time}",
    },
  });
  expect(form.children).toEqual(expect.arrayContaining([
    expect.objectContaining({ type: "Dropdown", name: "start_time", "data-source": "${data.start_time_options}" }),
    expect.objectContaining({ type: "Dropdown", name: "end_time", "data-source": "${data.time_options}" }),
  ]));
  expect(form.children.at(-1)).toMatchObject({
    "on-click-action": {
      payload: {
        time_input: "range",
        start_time: "${form.start_time}",
        end_time: "${form.end_time}",
      },
    },
  });
  const { result } = await startReport();
  expect(result.data.copy).toMatchObject({
    startTime: "Sākuma laiks *",
    endTime: "Beigu laiks *",
  });
  expect(result.data.field_errors).toEqual({});
  expect(result.data.start_time_options).toHaveLength(69);
  expect(result.data.start_time_options.slice(0, 3)).toEqual([
    { id: "06:00", title: "06:00" },
    { id: "06:15", title: "06:15" },
    { id: "06:30", title: "06:30" },
  ]);
  expect(result.data.start_time_options.at(-1)).toEqual({
    id: "23:00", title: "23:00",
  });
  expect(result.data.time_options).toHaveLength(96);
  expect(result.data.time_options.slice(40, 43)).toEqual([
    { id: "10:00", title: "10:00" },
    { id: "10:15", title: "10:15" },
    { id: "10:30", title: "10:30" },
  ]);
  expect(result.data.time_options.at(-1)).toEqual({ id: "23:45", title: "23:45" });
  expect(result.data.init_values).not.toHaveProperty("start_time");
  expect(result.data.init_values).not.toHaveProperty("end_time");
});

it.each([
  ["", "", ["start_time", "end_time"]],
  ["", "14:30", ["start_time"]],
  ["11:00", "", ["end_time"]],
  ["25:00", "14:30", ["start_time"]],
  ["11:60", "14:30", ["start_time"]],
  ["11:00", "24:00", ["end_time"]],
  ["11:00", "11:00", ["end_time"]],
  ["14:30", "11:00", ["end_time"]],
])("validates the same-day work time range %s–%s", async (start_time, end_time, fields) => {
  const { submit } = await startReport();
  const result = await submit({ time_input: "range", start_time, end_time });
  expect(result.screen).toBe("WORK_REPORT");
  expect(result.data.show_error).toBe(true);
  expect(Object.keys(result.data.field_errors)).toEqual(fields);
  for (const [field, value] of Object.entries({ start_time, end_time })) {
    if (/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(value)) {
      expect(result.data.init_values[field]).toBe(value);
    } else {
      expect(result.data.init_values).not.toHaveProperty(field);
    }
  }
  expect(mockTx.sitediaryrecords.create).not.toHaveBeenCalled();
});

it("preserves the time range for a legacy edit with the same duration", async () => {
  const entries = captureDiary();
  const report = await startReport();
  const range = { time_input: "range", start_time: "5:31", end_time: "9:01" };
  const preview = await report.submit(range);
  expect(preview.data.date_and_time).toBe("2026-12-14 · 05:31–09:01 · 3 h 30 min");
  await report.confirm(preview.data.confirmation, range);

  const openEdit = async () => {
    const token = (await sendWorkerMessage(tap("button_reply", "sbstomme:edit:8123")))?.action.parameters?.flow_token;
    if (!token) throw new Error("Missing edit token");
    return startReport(token);
  };
  const edit = await openEdit();
  expect(edit.result.data.time_options).toHaveLength(98);
  expect(edit.result.data.time_options).toEqual(expect.arrayContaining([
    { id: "05:31", title: "05:31" },
    { id: "09:01", title: "09:01" },
  ]));
  expect(edit.result.data.start_time_options).toHaveLength(70);
  expect(edit.result.data.start_time_options[0]).toEqual({
    id: "05:31", title: "05:31",
  });
  expect(edit.result.data.init_values).toMatchObject({ start_time: "05:31", end_time: "09:01" });
  const legacy = { duration_choice: "210" };
  const oldPreview = await edit.submit(legacy);
  expect(oldPreview.data.date_and_time).toBe(preview.data.date_and_time);
  await edit.confirm(oldPreview.data.confirmation, legacy);
  expect(entries[0]).toMatchObject({
    TimeInvolved: 3.5,
    evalMetadata: { sbStommeWorkForm: { timeRange: { start: "05:31", end: "09:01" } } },
  });
  const changed = await openEdit();
  const shorter = { duration_choice: "120" };
  const shorterPreview = await changed.submit(shorter);
  expect(shorterPreview.data.date_and_time).toBe("2026-12-14 · 2 h");
  await changed.confirm(shorterPreview.data.confirmation, shorter);
  expect(entries[0]).toMatchObject({
    TimeInvolved: 2,
    evalMetadata: { sbStommeWorkForm: { timeRange: null } },
  });
});

it("saves the exact time range, calculates hours, and prefills an edit", async () => {
  const entries = captureDiary();
  const report = await startReport();
  const values = {
    time_input: "range",
    start_time: "11:00",
    end_time: "14:30",
    hours: undefined,
    minutes: undefined,
  };
  const preview = await report.submit(values);
  expect(preview).toMatchObject({
    screen: "REPORT_PREVIEW",
    data: { date_and_time: "2026-12-14 · 11:00–14:30 · 3 h 30 min" },
  });
  const shifted = { ...values, start_time: "12:00", end_time: "15:30" };
  const tampered = await report.confirm(preview.data.confirmation, shifted);
  expect(tampered.screen).toBe("REPORT_UNAVAILABLE");
  expect(await report.confirm(preview.data.confirmation, values)).toMatchObject({
    screen: "REPORT_SAVED",
  });
  expect(entries[0]).toMatchObject({
    TimeInvolved: 3.5,
    evalMetadata: { sbStommeWorkForm: { timeRange: { start: "11:00", end: "14:30" } } },
  });
  const details = await sendWorkerMessage(tap("list_reply", "sbstomme:view:8123"));
  expect(details).toMatchObject({
    body: { text: expect.stringContaining("Darba laiks: 11:00–14:30") },
  });
  const token = (await sendWorkerMessage(tap("button_reply", "sbstomme:edit:8123")))?.action.parameters?.flow_token;
  if (!token) throw new Error("Missing edit token");
  const edit = await startReport(token);
  expect(edit.result.data.init_values).toMatchObject({
    start_time: "11:00", end_time: "14:30",
  });
  const revised = await edit.submit(shifted);
  expect(revised.data.changes).toContain("Darba laiks · 11:00–14:30 → 12:00–15:30");
  expect(await edit.confirm(revised.data.confirmation, shifted)).toMatchObject({
    screen: "REPORT_SAVED",
  });
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({
    TimeInvolved: 3.5,
    evalMetadata: {
      sbStommeWorkForm: { timeRange: { start: "12:00", end: "15:30" } },
      sbStommeEditHistory: [{ changes: [{ field: "timeRange", before: "11:00–14:30", after: "12:00–15:30" }] }],
    },
  });
});
