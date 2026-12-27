import { z } from "zod";

export const SB_STOMME_DIARY_MAX_PHOTOS = 5;
export const SB_STOMME_DIARY_EDIT_MAX_PHOTOS = 10;
export const SB_STOMME_DIARY_PHOTO_MAX_MB = 16;
export const SB_STOMME_DIARY_PHOTO_MAX_BYTES =
  SB_STOMME_DIARY_PHOTO_MAX_MB * 1024 * 1024;

export const sbStommeDiaryPhotoUploadInput = z.object({
  siteId: z.string().min(1).max(200),
  requestId: z.string().uuid(),
  entryId: z.string().min(1).max(200).optional(),
});

export const sbStommeDiaryPhotoReceipts = z
  .array(z.string().min(1).max(8192))
  .max(SB_STOMME_DIARY_EDIT_MAX_PHOTOS);

export function sbStommeDiaryPhotoLimit(existingPhotoCount?: number) {
  return existingPhotoCount === undefined
    ? SB_STOMME_DIARY_MAX_PHOTOS
    : Math.max(SB_STOMME_DIARY_EDIT_MAX_PHOTOS, existingPhotoCount);
}
