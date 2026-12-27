import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { normalizeDiaryPhotoUrls } from "@/flows/default-construction/lib/diary-photos";
import { approvedActor } from "./access";
import {
  sbStommeDiaryPhotoLimit,
  sbStommeDiaryPhotoUploadInput,
} from "./diary-photo-upload-input";
import { diaryRecordScope, diaryReviewFields, isSubmittedDiaryWork } from "./diary-record";
import { canChangeEntry } from "./permissions";

const receiptSchema = sbStommeDiaryPhotoUploadInput.extend({
  organizationId: z.string().min(1),
  userId: z.string().min(1),
  url: z.string().url().max(2048),
  key: z.string().min(1).optional(),
  expiresAt: z.number().int(),
});

type UploadScope = Omit<
  z.infer<typeof receiptSchema>,
  "url" | "key" | "expiresAt"
>;

export async function authorizeSbStommeDiaryPhotoUpload(
  db: Prisma.TransactionClient,
  userId: string,
  input: z.infer<typeof sbStommeDiaryPhotoUploadInput>,
): Promise<UploadScope | null> {
  const access = await approvedActor(db, input.siteId, {
    kind: "user",
    id: userId,
  });
  if (!access || access.actor.role === "worker") return null;
  if (input.entryId) {
    const record = await db.sitediaryrecords.findFirst({
      where: {
        id: input.entryId,
        ...diaryRecordScope(input.siteId, access.organizationId),
      },
      select: diaryReviewFields,
    });
    if (
      !record ||
      !isSubmittedDiaryWork(record) ||
      !canChangeEntry(access.actor, { ...record, siteId: input.siteId }, "edit")
    ) return null;
  }
  return { ...input, organizationId: access.organizationId, userId };
}

function signature(payload: string) {
  const secret = process.env.UPLOADTHING_TOKEN;
  if (!secret) throw new Error("Diary photo upload signing is unavailable");
  return createHmac("sha256", secret)
    .update(`sbstomme-diary-photo:${payload}`)
    .digest("base64url");
}

export function signSbStommeDiaryPhotoUpload(
  scope: UploadScope,
  url: string,
  key?: string,
) {
  const receipt = receiptSchema.parse({
    ...scope,
    url,
    key,
    expiresAt: Date.now() + 24 * 60 * 60 * 1000,
  });
  const payload = Buffer.from(JSON.stringify(receipt)).toString("base64url");
  return `${payload}.${signature(payload)}`;
}

function readReceipt(receipt: string, scope: UploadScope) {
  const match = /^([\w-]{1,8192})\.([\w-]{43})$/.exec(receipt);
  if (!match) return null;
  const [, payload, received] = match;
  if (!timingSafeEqual(Buffer.from(received), Buffer.from(signature(payload))))
    return null;
  const data = receiptSchema.parse(
    JSON.parse(Buffer.from(payload, "base64url").toString("utf8")),
  );
  if (
    data.expiresAt <= Date.now() ||
    data.siteId !== scope.siteId ||
    data.organizationId !== scope.organizationId ||
    data.userId !== scope.userId ||
    data.requestId !== scope.requestId ||
    data.entryId !== scope.entryId
  )
    return null;
  return data;
}

export function readSbStommeDiaryPhotoReceipts(
  receipts: string[],
  scope: UploadScope,
) {
  const limit = sbStommeDiaryPhotoLimit(scope.entryId ? 0 : undefined);
  if (receipts.length > limit) return null;
  try {
    const uploads = receipts.flatMap((receipt) => {
      const upload = readReceipt(receipt, scope);
      return upload ? [upload] : [];
    });
    const urls = normalizeDiaryPhotoUrls(uploads.map(({ url }) => url));
    return urls.length === receipts.length ? uploads : null;
  } catch {
    return null;
  }
}

export function readSbStommeDiaryPhotoUploads(
  receipts: string[],
  scope: UploadScope,
) {
  return (
    readSbStommeDiaryPhotoReceipts(receipts, scope)?.map(({ url }) => url) ??
    null
  );
}
