import crypto from "node:crypto";

const TAG_LENGTH = 16;

type MetaFlowEnvelope = {
  encrypted_aes_key: string;
  encrypted_flow_data: string;
  initial_vector: string;
};

export function decryptMetaFlowRequest(
  body: MetaFlowEnvelope,
  privatePem: string,
  passphrase: string,
) {
  const { encrypted_aes_key, encrypted_flow_data, initial_vector } = body;

  const privateKeyObj = crypto.createPrivateKey({
    key: privatePem,
    format: "pem",
    passphrase,
  });

  const decryptedAesKey = crypto.privateDecrypt(
    {
      key: privateKeyObj,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    },
    Buffer.from(encrypted_aes_key, "base64"),
  );

  const flowDataBuffer = Buffer.from(encrypted_flow_data, "base64");
  const initialVectorBuffer = Buffer.from(initial_vector, "base64");

  const encryptedBody = flowDataBuffer.subarray(
    0,
    flowDataBuffer.length - TAG_LENGTH,
  );
  const tag = flowDataBuffer.subarray(flowDataBuffer.length - TAG_LENGTH);

  const decipher = crypto.createDecipheriv(
    "aes-128-gcm",
    decryptedAesKey,
    initialVectorBuffer,
  );
  decipher.setAuthTag(tag);

  const decryptedJSONString = Buffer.concat([
    decipher.update(encryptedBody),
    decipher.final(),
  ]).toString("utf-8");

  return {
    decryptedBody: JSON.parse(decryptedJSONString),
    aesKeyBuffer: decryptedAesKey,
    initialVectorBuffer,
  };
}

export function encryptMetaFlowResponse(
  response: unknown,
  aesKeyBuffer: Buffer,
  initialVectorBuffer: Buffer,
) {
  const flippedIv = Buffer.alloc(initialVectorBuffer.length);
  for (let i = 0; i < initialVectorBuffer.length; i++) {
    flippedIv[i] = ~initialVectorBuffer[i] & 0xff;
  }

  const cipher = crypto.createCipheriv("aes-128-gcm", aesKeyBuffer, flippedIv);

  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(response), "utf-8"),
    cipher.final(),
  ]);

  const tag = cipher.getAuthTag();
  return Buffer.concat([ciphertext, tag]).toString("base64");
}

export function hasValidMetaSignature(
  body: Uint8Array,
  header: string | null,
  appSecret: string,
) {
  if (!header || !/^sha256=[a-f0-9]{64}$/i.test(header)) return false;
  const expected = crypto.createHmac("sha256", appSecret).update(body).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(header.slice(7), "hex"));
}
