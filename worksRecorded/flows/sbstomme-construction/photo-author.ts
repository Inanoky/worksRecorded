import "server-only";

import type { Prisma } from "@prisma/client";

const authorRelations = {
  Worker: { select: { name: true, surname: true } },
  User: { select: { firstName: true, lastName: true } },
} as const;

export const sbStommePhotoAuthorSelect = {
  ...authorRelations,
  diaryRecord: {
    select: { siteId: true, organizationId: true, ...authorRelations },
  },
} as const satisfies Prisma.photosSelect;

type PhotoAuthor = Prisma.photosGetPayload<{
  select: typeof sbStommePhotoAuthorSelect;
}>;

export function withSbStommePhotoAuthor<T extends PhotoAuthor>(
  { Worker, User, diaryRecord, ...photo }: T,
  site: { id: string; organizationId: string | null },
) {
  const linkedAuthor =
    diaryRecord?.siteId === site.id &&
    (diaryRecord.organizationId === null ||
      diaryRecord.organizationId === site.organizationId)
      ? diaryRecord
      : null;
  const author = Worker || User ? { Worker, User } : linkedAuthor;
  const parts = author?.Worker
    ? [author.Worker.name, author.Worker.surname]
    : [author?.User?.firstName, author?.User?.lastName];
  const submittedBy =
    parts
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(" ") || null;
  return { ...photo, submittedBy };
}
