import "server-only";
import {
  createDecipheriv,
  createHash,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import { UTApi } from "uploadthing/server";
import { z } from "zod";
import { getUploadThingFileUrl } from "@/lib/utils/uploadthing-file-url";

const maxEncryptedBytes = 10 * 1024 * 1024 + 64;
const macSize = 10;
const trustedMediaHosts = new Set(["mmg.whatsapp.net", "lookaside.fbsbx.com"]);

export const workFormPhotoSchema = z.object({
  cdn_url: z.string().url().max(2048),
  encryption_metadata: z.object({
    encryption_key: z.string(),
    hmac_key: z.string(),
    iv: z.string(),
    encrypted_hash: z.string(),
    plaintext_hash: z.string(),
  }),
});

export type StoredWorkFormPhoto = { key: string; url: string };

function decodeField(value: string, size: number) {
  const decoded = Buffer.from(value, "base64");
  if (decoded.length !== size)
    throw new Error("Invalid WhatsApp media key or hash.");
  return decoded;
}

function matchesHash(bytes: Buffer, expected: string) {
  return timingSafeEqual(
    createHash("sha256").update(bytes).digest(),
    decodeField(expected, 32),
  );
}

async function readMedia(response: Response) {
  if (!response.ok || !response.body)
    throw new Error("WhatsApp photo download failed.");
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(parts, bytes);
      bytes += value.byteLength;
      if (bytes > maxEncryptedBytes) {
        await reader.cancel();
        throw new Error("WhatsApp photo exceeds the size limit.");
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

function photoFormat(bytes: Buffer) {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])))
    return { ext: "jpg", mimeType: "image/jpeg" };
  if (
    bytes
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return { ext: "png", mimeType: "image/png" };
  if (
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  )
    return { ext: "webp", mimeType: "image/webp" };
  throw new Error("Unsupported WhatsApp photo format.");
}

export async function downloadWorkFormPhoto(
  item: unknown,
  signal: AbortSignal,
  fetchMedia: typeof fetch = fetch,
) {
  const { cdn_url, encryption_metadata: metadata } =
    workFormPhotoSchema.parse(item);
  const url = new URL(cdn_url);
  if (
    url.protocol !== "https:" ||
    !trustedMediaHosts.has(url.hostname) ||
    url.username ||
    url.password ||
    url.port
  ) {
    throw new Error("Invalid WhatsApp photo URL.");
  }

  const iv = decodeField(metadata.iv, 16);
  const key = decodeField(metadata.encryption_key, 32);
  const hmacKey = decodeField(metadata.hmac_key, 32);
  const encrypted = await readMedia(
    await fetchMedia(url, { signal, redirect: "error" }),
  );
  if (
    encrypted.length <= macSize ||
    !matchesHash(encrypted, metadata.encrypted_hash)
  ) {
    throw new Error("WhatsApp encrypted photo hash mismatch.");
  }
  const ciphertext = encrypted.subarray(0, -macSize);
  const mac = createHmac("sha256", hmacKey)
    .update(iv)
    .update(ciphertext)
    .digest()
    .subarray(0, macSize);
  if (!timingSafeEqual(mac, encrypted.subarray(-macSize))) {
    throw new Error("WhatsApp photo authentication failed.");
  }

  const decipher = createDecipheriv("aes-256-cbc", key, iv);
  const bytes = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  if (!matchesHash(bytes, metadata.plaintext_hash))
    throw new Error("WhatsApp photo hash mismatch.");
  return { bytes, ...photoFormat(bytes) };
}

export async function deleteWorkFormPhotos(photos: { key: string }[]) {
  if (!photos.length) return;
  try {
    const result = await new UTApi().deleteFiles(photos.map(({ key }) => key));
    if (!result.success) console.error("SB Stomme photo cleanup failed");
  } catch {
    console.error("SB Stomme photo cleanup failed");
  }
}

export async function uploadWorkFormPhotos(
  photos: unknown[],
  signal: AbortSignal,
): Promise<StoredWorkFormPhoto[]> {
  const files = await Promise.all(
    photos.map(async (photo, index) => {
      const { bytes, ext, mimeType } = await downloadWorkFormPhoto(
        photo,
        signal,
      );
      return new File([new Uint8Array(bytes)], `sbstomme-${index + 1}.${ext}`, {
        type: mimeType,
      });
    }),
  );
  return storePhotoFiles(files, signal);
}

export async function uploadInspectionPhoto(file: File, signal: AbortSignal) {
  const bytes = Buffer.from(await file.arrayBuffer());
  const { ext, mimeType } = photoFormat(bytes);
  const [stored] = await storePhotoFiles(
    [
      new File([new Uint8Array(bytes)], `inspection.${ext}`, {
        type: mimeType,
      }),
    ],
    signal,
  );
  return stored;
}

async function storePhotoFiles(files: File[], signal: AbortSignal) {
  if (!files.length) return [];
  const uploaded = await new UTApi().uploadFiles(files, {
    signal,
    concurrency: 4,
  });
  const stored = uploaded.flatMap(({ data }) => {
    const url = getUploadThingFileUrl(data);
    return data && url ? [{ key: data.key, url }] : [];
  });
  if (stored.length !== files.length) {
    await deleteWorkFormPhotos(
      uploaded.flatMap(({ data }) => (data ? [{ key: data.key }] : [])),
    );
    throw new Error("WhatsApp photo upload failed.");
  }
  return stored;
}
