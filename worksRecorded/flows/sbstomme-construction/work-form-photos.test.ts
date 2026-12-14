import {
  createCipheriv,
  createHash,
  createHmac,
  randomBytes,
} from "node:crypto";
import { downloadWorkFormPhoto } from "./work-form-photos";

jest.mock("uploadthing/server", () => ({ UTApi: jest.fn() }));

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDb0AAAAASUVORK5CYII=",
  "base64",
);

function specimen() {
  const key = randomBytes(32);
  const hmacKey = randomBytes(32);
  const iv = randomBytes(16);
  const cipher = createCipheriv("aes-256-cbc", key, iv);
  const ciphertext = Buffer.concat([cipher.update(png), cipher.final()]);
  const mac = createHmac("sha256", hmacKey)
    .update(iv)
    .update(ciphertext)
    .digest()
    .subarray(0, 10);
  const encrypted = Buffer.concat([ciphertext, mac]);
  return {
    media: {
      cdn_url: "https://mmg.whatsapp.net/test/photo.enc",
      encryption_metadata: {
        encryption_key: key.toString("base64"),
        hmac_key: hmacKey.toString("base64"),
        iv: iv.toString("base64"),
        encrypted_hash: createHash("sha256").update(encrypted).digest("base64"),
        plaintext_hash: createHash("sha256").update(png).digest("base64"),
      },
    },
    encrypted,
  };
}

function mockCdn(bytes: Buffer) {
  const reader = {
    read: jest
      .fn()
      .mockResolvedValueOnce({ done: false, value: bytes })
      .mockResolvedValueOnce({ done: true }),
    releaseLock: jest.fn(),
  };
  return jest
    .fn()
    .mockResolvedValue({ ok: true, body: { getReader: () => reader } });
}

it("downloads only from a WhatsApp CDN and authenticates a real encrypted photo", async () => {
  const { media, encrypted } = specimen();
  const fetchMedia = mockCdn(encrypted);
  const signal = new AbortController().signal;
  await expect(
    downloadWorkFormPhoto(media, signal, fetchMedia),
  ).resolves.toEqual({
    bytes: png,
    ext: "png",
    mimeType: "image/png",
  });
  expect(fetchMedia).toHaveBeenCalledWith(new URL(media.cdn_url), {
    signal,
    redirect: "error",
  });
});

it("rejects an untrusted media URL before downloading", async () => {
  const { media, encrypted } = specimen();
  const fetchMedia = mockCdn(encrypted);
  media.cdn_url = "https://mmg.whatsapp.net.example.test/photo.enc";
  await expect(
    downloadWorkFormPhoto(media, new AbortController().signal, fetchMedia),
  ).rejects.toThrow("Invalid WhatsApp photo URL");
  expect(fetchMedia).not.toHaveBeenCalled();
});

it("rejects a matching encrypted hash if the photo authentication tag is invalid", async () => {
  const { media, encrypted } = specimen();
  encrypted[encrypted.length - 1] ^= 0xff;
  media.encryption_metadata.encrypted_hash = createHash("sha256")
    .update(encrypted)
    .digest("base64");
  await expect(
    downloadWorkFormPhoto(
      media,
      new AbortController().signal,
      mockCdn(encrypted),
    ),
  ).rejects.toThrow("authentication failed");
});
