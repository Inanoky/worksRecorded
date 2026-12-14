import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/utils/db";
import {
  decryptMetaFlowRequest,
  encryptMetaFlowResponse,
  hasValidMetaSignature,
} from "@/lib/utils/whatsapp-helpers/meta/flow-crypto";
import { approvedActor } from "./access";
import {
  buildWorkFormCatalog,
  checkWorkForm,
  workFormData,
  workFormScreens,
} from "./work-form";
import { getWorkFormConfig, readWorkFormToken } from "./work-form-token";

const envelopeSchema = z.object({
  encrypted_aes_key: z.string().min(1),
  encrypted_flow_data: z.string().min(1),
  initial_vector: z.string().min(1),
});

const payloadSchema = z.object({
  action: z.string(),
  screen: z.string().optional(),
  flow_token: z.string().optional(),
  data: z.record(z.unknown()).optional(),
});

function unavailable(message: string) {
  return { screen: workFormScreens.unavailable, data: { message } };
}

async function exchangeWorkForm(payload: z.infer<typeof payloadSchema>) {
  if (payload.action === "ping") return { data: { status: "active" } };
  if (typeof payload.data?.error === "string") {
    return { data: { acknowledged: true } };
  }

  const config = getWorkFormConfig();
  const session =
    config && payload.flow_token
      ? readWorkFormToken(payload.flow_token, config)
      : null;
  if (!session)
    return unavailable(
      "Atveriet jaunu formu WhatsApp sarunā ar komandu “Darbs”.",
    );

  return prisma.$transaction(
    async (tx) => {
      const { organizationId, siteId, workerId } = session;
      const access = await approvedActor(
        tx,
        siteId,
        { kind: "worker", id: workerId },
        organizationId,
      );
      if (access?.actor.role !== "worker") {
        return unavailable(
          "Piekļuve projektam nav apstiprināta. Sazinieties ar darbu vadītāju.",
        );
      }
      const [site, analytics] = await Promise.all([
        tx.site.findUnique({
          where: { id: siteId },
          select: {
            name: true,
            siteDiaryRecordsMap: true,
            sitediarysettings: { select: { schema: true } },
          },
        }),
        tx.analytics.findUnique({
          where: { siteId },
          select: { currentWeekProgress: true },
        }),
      ]);
      const catalog =
        site &&
        buildWorkFormCatalog({
          name: site.name,
          schema: site.sitediarysettings?.schema ?? null,
          siteDiaryRecordsMap: site.siteDiaryRecordsMap,
          analytics: analytics?.currentWeekProgress,
        });
      if (!catalog) {
        return unavailable(
          "Pārbaudiet, vai projektam ir Forma 2 darbu pozīcijas un vietu saraksts (līdz 200 izvēlēm katrā).",
        );
      }

      if (payload.action === "INIT" || payload.action === "BACK") {
        return { screen: workFormScreens.work, data: workFormData(catalog) };
      }
      if (
        payload.action === "data_exchange" &&
        payload.screen === workFormScreens.work
      ) {
        const result = checkWorkForm(catalog, payload.data);
        if (result.preview)
          return { screen: workFormScreens.preview, data: result.preview };
        return {
          screen: workFormScreens.work,
          data: { ...workFormData(catalog), error_message: result.error },
        };
      }
      return unavailable(
        "Atveriet jaunu formu WhatsApp sarunā ar komandu “Darbs”.",
      );
    },
    { isolationLevel: "RepeatableRead" },
  );
}

export async function handleWorkFormEnvelope(
  body: Buffer,
  signature: string | null,
) {
  const appSecret = process.env.META_APP_SECRET?.trim();
  const privateKey = process.env.PRIVATE_KEY?.trim();
  if (!appSecret || !privateKey) return { status: 503, body: "" };
  if (body.length > 256 * 1024) return { status: 413, body: "" };
  if (!hasValidMetaSignature(body, signature, appSecret))
    return { status: 432, body: "" };

  let envelope: z.infer<typeof envelopeSchema>;
  try {
    envelope = envelopeSchema.parse(JSON.parse(body.toString("utf8")));
  } catch {
    return { status: 400, body: "" };
  }
  let decrypted: ReturnType<typeof decryptMetaFlowRequest>;
  try {
    decrypted = decryptMetaFlowRequest(
      envelope,
      Buffer.from(privateKey, "base64").toString("utf8"),
      process.env.PASSPHRASE || "",
    );
  } catch {
    return { status: 421, body: "" };
  }
  const payload = payloadSchema.safeParse(decrypted.decryptedBody);
  if (!payload.success) return { status: 400, body: "" };

  let result: Awaited<ReturnType<typeof exchangeWorkForm>>;
  try {
    result = await exchangeWorkForm(payload.data);
  } catch (error) {
    console.error("SB Stomme WhatsApp form request failed", {
      type: error instanceof Error ? error.name : "Unknown",
    });
    result = unavailable(
      "Formu nevar ielādēt. Rakstiet “Darbs”, lai mēģinātu vēlreiz.",
    );
  }
  return {
    status: 200,
    body: encryptMetaFlowResponse(
      result,
      decrypted.aesKeyBuffer,
      decrypted.initialVectorBuffer,
    ),
  };
}
