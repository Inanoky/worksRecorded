import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { workerLanguageSchema } from "./whatsapp-language";

export const SB_STOMME_WORK_FORM_TOKEN_PREFIX = "sbstomme-work.";
const sessionLifetimeMs = 30 * 60 * 1000;

const sessionBase = z.object({
  organizationId: z.string().min(1),
  workerId: z.string().min(1),
  expiresAt: z.number().int(),
  nonce: z.string().uuid(),
  language: workerLanguageSchema.optional(),
  principalKind: z.literal("user").optional(),
});

const projectSessionSchema = sessionBase.extend({
  siteId: z.null(),
  edit: z.undefined().optional(),
});
const siteSessionSchema = sessionBase.extend({
  siteId: z.string().min(1),
  edit: z
    .object({ id: z.string().min(1), revision: z.string().min(1) })
    .optional(),
});
const sessionSchema = z.union([siteSessionSchema, projectSessionSchema]);

type FlowConfig = { appSecret: string; flowId: string; tokenPrefix?: string };
type Session = z.infer<typeof sessionSchema>;
type ProjectSession = z.infer<typeof projectSessionSchema>;
export type SiteWorkFormSession = z.infer<typeof siteSessionSchema>;
type SessionScope =
  | Omit<SiteWorkFormSession, "expiresAt" | "nonce">
  | Omit<ProjectSession, "expiresAt" | "nonce">;

export function getWorkFormConfig() {
  const flowId = process.env.SBSTOMME_WHATSAPP_FLOW_ID?.trim();
  const appSecret = process.env.META_APP_SECRET?.trim();
  if (!flowId || !appSecret || !process.env.PRIVATE_KEY?.trim()) return null;

  return {
    flowId,
    appSecret,
    mode:
      process.env.SBSTOMME_WHATSAPP_FLOW_MODE === "draft"
        ? ("draft" as const)
        : ("published" as const),
  };
}

function signature(payload: string, config: FlowConfig) {
  return createHmac("sha256", config.appSecret)
    .update(config.tokenPrefix ?? SB_STOMME_WORK_FORM_TOKEN_PREFIX)
    .update(config.flowId)
    .update(".")
    .update(payload)
    .digest();
}

export function issueWorkFormToken(
  scope: SessionScope,
  config: FlowConfig,
  now = Date.now(),
) {
  return signSession(
    { ...scope, expiresAt: now + sessionLifetimeMs, nonce: randomUUID() },
    config,
  );
}

function signSession(session: Session, config: FlowConfig) {
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${config.tokenPrefix ?? SB_STOMME_WORK_FORM_TOKEN_PREFIX}${payload}.${signature(payload, config).toString("base64url")}`;
}

export function selectWorkFormProject(
  session: ProjectSession,
  project: { id: string; language?: ProjectSession["language"] },
  config: FlowConfig,
) {
  const selected: SiteWorkFormSession = {
    ...session,
    siteId: project.id,
    language: project.language ?? session.language,
  };
  return { ...selected, projectToken: signSession(selected, config) };
}

export function getSelectedWorkFormSession(
  root: Session,
  projectToken: unknown,
  config: FlowConfig,
): (SiteWorkFormSession & { projectToken?: string }) | null {
  if (root.siteId !== null) return root;
  if (typeof projectToken !== "string") return null;
  const selected = verifyWorkFormToken(projectToken, config);
  if (
    !selected?.siteId ||
    selected.edit ||
    selected.nonce !== root.nonce ||
    selected.expiresAt !== root.expiresAt ||
    selected.organizationId !== root.organizationId ||
    selected.workerId !== root.workerId ||
    selected.principalKind !== root.principalKind
  )
    return null;
  return { ...selected, projectToken };
}

export function verifyWorkFormToken(token: string, config: FlowConfig) {
  const prefix = config.tokenPrefix ?? SB_STOMME_WORK_FORM_TOKEN_PREFIX;
  if (!token.startsWith(prefix)) return null;
  const parts = token
    .slice(prefix.length)
    .match(/^([a-zA-Z0-9_-]{1,2048})\.([a-zA-Z0-9_-]{43})$/);
  if (!parts) return null;
  const [, payload, received] = parts;
  const expected = signature(payload, config).toString("base64url");
  if (!timingSafeEqual(Buffer.from(received), Buffer.from(expected)))
    return null;

  try {
    return sessionSchema.parse(
      JSON.parse(Buffer.from(payload, "base64url").toString("utf8")),
    );
  } catch {
    return null;
  }
}

export function readWorkFormToken(
  token: string,
  config: FlowConfig,
  now = Date.now(),
) {
  const session = verifyWorkFormToken(token, config);
  return session && now < session.expiresAt ? session : null;
}

export function isWorkFormCommand(value: unknown) {
  return (
    typeof value === "string" && /^(darbs|work|работа)$/iu.test(value.trim())
  );
}
