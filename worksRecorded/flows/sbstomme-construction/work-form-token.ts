import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { workerLanguageSchema } from "./whatsapp-language";

export const SB_STOMME_WORK_FORM_TOKEN_PREFIX = "sbstomme-work.";
const sessionLifetimeMs = 30 * 60 * 1000;

const sessionSchema = z.object({
  organizationId: z.string().min(1),
  siteId: z.string().min(1),
  workerId: z.string().min(1),
  expiresAt: z.number().int(),
  nonce: z.string().uuid(),
  language: workerLanguageSchema.optional(),
  edit: z
    .object({ id: z.string().min(1), revision: z.string().min(1) })
    .optional(),
});

type FlowConfig = { appSecret: string; flowId: string };
type Session = z.infer<typeof sessionSchema>;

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
    .update(SB_STOMME_WORK_FORM_TOKEN_PREFIX)
    .update(config.flowId)
    .update(".")
    .update(payload)
    .digest();
}

export function issueWorkFormToken(
  scope: Omit<Session, "expiresAt" | "nonce">,
  config: FlowConfig,
  now = Date.now(),
) {
  const payload = Buffer.from(
    JSON.stringify({
      ...scope,
      expiresAt: now + sessionLifetimeMs,
      nonce: randomUUID(),
    }),
  ).toString("base64url");
  return `${SB_STOMME_WORK_FORM_TOKEN_PREFIX}${payload}.${signature(payload, config).toString("base64url")}`;
}

export function verifyWorkFormToken(token: string, config: FlowConfig) {
  if (!token.startsWith(SB_STOMME_WORK_FORM_TOKEN_PREFIX)) return null;
  const parts = token
    .slice(SB_STOMME_WORK_FORM_TOKEN_PREFIX.length)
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
