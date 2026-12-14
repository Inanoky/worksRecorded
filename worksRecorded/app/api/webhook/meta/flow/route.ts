// worksRecorded\app\api\webhook\meta\flow\route.ts

import {
  decryptMetaFlowRequest,
  encryptMetaFlowResponse,
} from "@/lib/utils/whatsapp-helpers/meta/flow-crypto";

export const runtime = "nodejs"; // IMPORTANT on Vercel (needs Node crypto)

const PRIVATE_KEY_PEM = Buffer.from(
  process.env.PRIVATE_KEY || "",
  "base64",
).toString("utf8");
const PASSPHRASE = process.env.PASSPHRASE || "";

export async function POST(req: Request): Promise<Response> {
  const body = await req.json();

  const { decryptedBody, aesKeyBuffer, initialVectorBuffer } =
    decryptMetaFlowRequest(body, PRIVATE_KEY_PEM, PASSPHRASE);

  console.log("========== META DECRYPTED BODY ==========");
  console.dir(decryptedBody, { depth: null });
  console.log("=========================================");

  const { version, action } = decryptedBody;

  const responsePayload =
    action === "ping"
      ? { version: version || "3.0", data: { status: "active" } }
      : { screen: "SUCCESS", data: { status: "ok" } };

  const encrypted = encryptMetaFlowResponse(
    responsePayload,
    aesKeyBuffer,
    initialVectorBuffer,
  );

  return new Response(encrypted, {
    status: 200,
    headers: { "Content-Type": "text/plain" },
  });
}
