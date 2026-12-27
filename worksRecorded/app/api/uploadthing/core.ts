import { getKindeServerSession } from "@kinde-oss/kinde-auth-nextjs/server";
import { createUploadthing, type FileRouter, UTFiles } from "uploadthing/next";
import { UploadThingError } from "uploadthing/server";
import { z } from "zod";
import {
	appendDiaryPhoto,
	requireDiaryPhotoAccess,
} from "@/flows/default-construction/backend/diary-photo-upload";
import {
	requireWarehouseImportAccess,
	signWarehouseUpload,
} from "@/flows/default-construction/backend/warehouse-import-upload";
import { diaryPhotoUploadInput } from "@/flows/default-construction/lib/diary-photo-upload-input";
import { prepareVisualDrawingPreviews } from "@/flows/default-construction/visual/prepared-preview-store";
import {
	createVisualDrawing,
	requireVisualAccess,
} from "@/flows/default-construction/visual/store";
import { validateWarehouseImportFiles } from "@/flows/default-construction/warehouse-import";
import {
	authorizeSbStommeDiaryPhotoUpload,
	signSbStommeDiaryPhotoUpload,
} from "@/flows/sbstomme-construction/diary-photo-upload";
import {
	SB_STOMME_DIARY_EDIT_MAX_PHOTOS,
	SB_STOMME_DIARY_MAX_PHOTOS,
	SB_STOMME_DIARY_PHOTO_MAX_MB,
	sbStommeDiaryPhotoUploadInput,
} from "@/flows/sbstomme-construction/diary-photo-upload-input";
import { createTgemInvoiceCaseRecord } from "@/lib/tgem-invoice-approval/create-case";
import {
	completeTgemDraftFile,
	createTgemWebUploadDraft,
} from "@/lib/tgem-invoice-approval/upload-drafts";
import { enqueueTgemInvoiceProcessing } from "@/lib/tgem-invoice-approval/workflow-client";
import { prisma } from "@/lib/utils/db";

const f = createUploadthing();

// FileRouter for your app, can contain multiple FileRoutes
export const ourFileRouter = {
	tgemInvoicePackageUploader: f({
		image: { maxFileSize: "16MB", maxFileCount: 10 },
		pdf: { maxFileSize: "16MB", maxFileCount: 10 },
	})
		.input(z.object({ siteId: z.string().min(1) }))
		.middleware(async ({ input, files }) => {
			const { getUser } = getKindeServerSession();
			const user = await getUser();
			if (!user) throw new UploadThingError("Unauthorized");
			const dbUser = await prisma.user.findUnique({
				where: { id: user.id },
				select: { organizationId: true },
			});
			if (!dbUser?.organizationId)
				throw new UploadThingError("Organization access required");
			const scope = {
				userId: user.id,
				organizationId: dbUser.organizationId,
				siteId: input.siteId,
				businessPhoneNumberId: "dashboard",
				sender: user.id,
			};
			const draft = await createTgemWebUploadDraft(scope, files);
			return {
				...scope,
				draftId: draft.id,
				[UTFiles]: files.map((file, index) => ({
					...file,
					customId: draft.files[index].id,
				})),
			};
		})
		.onUploadComplete(async ({ metadata, file }) => {
			if (!file.customId) throw new UploadThingError("Missing draft file");
			const draft = await completeTgemDraftFile(metadata, file.customId, {
				canonicalUrl: file.ufsUrl,
				storageKey: file.key,
				byteSize: file.size,
				sha256: file.fileHash || file.key,
			});
			return { draftId: draft.id };
		}),
	limeniDiaryPhotoUploader: f({
		image: { maxFileSize: "16MB", maxFileCount: 10 },
	})
		.input(diaryPhotoUploadInput)
		.middleware(async ({ input }) => {
			const { getUser } = getKindeServerSession();
			const user = await getUser();
			if (!user) throw new UploadThingError("Unauthorized");
			return requireDiaryPhotoAccess(user.id, input.siteId, input.recordId);
		})
		.onUploadComplete(async ({ metadata, file }) =>
			appendDiaryPhoto({ ...metadata, url: file.ufsUrl }),
		),
	sbStommeDiaryPhotoUploader: f(
		{
			image: {
				maxFileSize: `${SB_STOMME_DIARY_PHOTO_MAX_MB}MB`,
				maxFileCount: SB_STOMME_DIARY_EDIT_MAX_PHOTOS,
			},
		},
		{ awaitServerData: true },
	)
		.input(sbStommeDiaryPhotoUploadInput)
		.middleware(async ({ input, files }) => {
			const { getUser } = getKindeServerSession();
			const user = await getUser();
			if (!user) throw new UploadThingError("Unauthorized");
			if (!input.entryId && files.length > SB_STOMME_DIARY_MAX_PHOTOS) {
				throw new UploadThingError({
					code: "BAD_REQUEST",
					message: `Vienam jaunam ierakstam var pievienot līdz ${SB_STOMME_DIARY_MAX_PHOTOS} fotoattēliem.`,
				});
			}
			const scope = await authorizeSbStommeDiaryPhotoUpload(
				prisma,
				user.id,
				input,
			);
			if (!scope)
				throw new UploadThingError({
					code: "FORBIDDEN",
					message: "Nav piekļuves projektam.",
				});
			return scope;
		})
		.onUploadComplete(async ({ metadata, file }) => ({
			receipt: signSbStommeDiaryPhotoUpload(metadata, file.ufsUrl, file.key),
		})),
	limeniVisualDrawingUploader: f({
		pdf: { maxFileSize: "16MB", maxFileCount: 1 },
	})
		.input(
			z.object({
				siteId: z.string().uuid(),
				location: z.string().trim().min(1).max(200),
				replaceDrawingId: z.string().uuid().optional(),
			}),
		)
		.middleware(async ({ input }) => {
			const { getUser } = getKindeServerSession();
			const user = await getUser();
			if (!user) throw new UploadThingError("Unauthorized");
			await requireVisualAccess(user.id, input.siteId);
			return {
				userId: user.id,
				siteId: input.siteId,
				location: input.location,
				replaceDrawingId: input.replaceDrawingId,
			};
		})
		.onUploadComplete(async ({ metadata, file }) => {
			const drawingId = await createVisualDrawing({
				...metadata,
				url: file.ufsUrl,
				name: file.name,
			});
			try {
				await prepareVisualDrawingPreviews(drawingId);
			} catch {
				console.warn(
					"[visual] Drawing saved; preview preparation can be retried",
					{ drawingId },
				);
			}
			return { drawingId };
		}),
	warehouseInvoiceUploader: f({
		image: { maxFileSize: "16MB", maxFileCount: 20, minFileCount: 0 },
		pdf: { maxFileSize: "16MB", maxFileCount: 20, minFileCount: 0 },
	})
		.input(z.object({ siteId: z.string().uuid() }))
		.middleware(async ({ input, files }) => {
			const { getUser } = getKindeServerSession();
			const user = await getUser();
			if (!user)
				throw new UploadThingError({
					code: "FORBIDDEN",
					message: "Unauthorized",
				});
			const error = validateWarehouseImportFiles(files);
			if (error)
				throw new UploadThingError({ code: "BAD_REQUEST", message: error });
			return requireWarehouseImportAccess(user.id, input.siteId);
		})
		.onUploadComplete(async ({ metadata, file }) => ({
			receipt: signWarehouseUpload({
				...metadata,
				key: file.key,
				url: file.ufsUrl,
				name: file.name,
				type: file.type as
					| "application/pdf"
					| "image/jpeg"
					| "image/png"
					| "image/webp",
				size: file.size,
				fileHash: file.fileHash || file.key,
			}),
		})),
	tgemInvoiceUploader: f({
		image: { maxFileSize: "16MB", maxFileCount: 1 },
		pdf: { maxFileSize: "16MB", maxFileCount: 1 },
	})
		.input(z.object({ siteId: z.string().min(1) }))
		.middleware(async ({ input }) => {
			const { getUser } = getKindeServerSession();
			const user = await getUser();
			if (!user) throw new UploadThingError("Unauthorized");

			const dbUser = await prisma.user.findUnique({
				where: { id: user.id },
				select: { organizationId: true },
			});
			if (!dbUser?.organizationId) {
				throw new UploadThingError("Organization access is required");
			}
			const organizationId = dbUser.organizationId;

			const site = await prisma.site.findFirst({
				where: {
					id: input.siteId,
					organizationId,
				},
				select: { id: true, organizationId: true },
			});
			if (!site) throw new UploadThingError("Project access denied");

			return {
				userId: user.id,
				organizationId,
				siteId: site.id,
			};
		})
		.onUploadComplete(async ({ metadata, file }) => {
			const invoiceCase = await createTgemInvoiceCaseRecord(prisma, {
				organizationId: metadata.organizationId,
				siteId: metadata.siteId,
				submittedByUserId: metadata.userId,
				source: "dashboard",
				sourceMessageId: file.key,
				sourceSender: metadata.userId,
				storageFile: file,
				storageKey: file.key,
				originalFilename: file.name,
				contentType: file.type,
				byteSize: file.size,
				sha256: file.fileHash,
			});
			const document = invoiceCase.documents[0];
			if (!document) {
				throw new UploadThingError("Invoice document was not created");
			}
			await enqueueTgemInvoiceProcessing({
				invoiceCaseId: invoiceCase.id,
				documentId: document.id,
			});

			return {
				invoiceCaseId: invoiceCase.id,
				documentId: document.id,
			};
		}),
	// Define as many FileRoutes as you like, each with a unique routeSlug
	fileUploader: f({
		pdf: {
			/**
			 * For full list of options and defaults, see the File Route API reference
			 * @see https://docs.uploadthing.com/file-routes#route-config
			 */
			maxFileSize: "4MB",
			maxFileCount: 25,
		},
	})
		// Set permissions and file types for this FileRoute
		.middleware(async () => {
			// This code runs on your server before upload
			const { getUser } = getKindeServerSession();
			const user = await getUser();

			// If you throw, the user will not be able to upload
			if (!user) throw new UploadThingError("Unauthorized");

			// Whatever is returned here is accessible in onUploadComplete as `metadata`
			return { userId: user.id };
		})
		.onUploadComplete(async ({ metadata, file }) => {
			// This code RUNS ON YOUR SERVER after upload
			console.log("Upload complete for userId:", metadata.userId);

			console.log("file url", file.ufsUrl);

			// !!! Whatever is returned here is sent to the clientside `onClientUploadComplete` callback
			return { uploadedBy: metadata.userId };
		}),
	imageUploader: f({
		image: {
			/**
			 * For full list of options and defaults, see the File Route API reference
			 * @see https://docs.uploadthing.com/file-routes#route-config
			 */
			maxFileSize: "4MB",
			maxFileCount: 1,
		},
	})
		// Set permissions and file types for this FileRoute
		.middleware(async () => {
			// This code runs on your server before upload
			const { getUser } = getKindeServerSession();
			const user = await getUser();

			// If you throw, the user will not be able to upload
			if (!user) throw new UploadThingError("Unauthorized");

			// Whatever is returned here is accessible in onUploadComplete as `metadata`
			return { userId: user.id };
		})
		.onUploadComplete(async ({ metadata, file }) => {
			// This code RUNS ON YOUR SERVER after upload
			console.log("Upload complete for userId:", metadata.userId);

			console.log("file url", file.ufsUrl);

			// !!! Whatever is returned here is sent to the clientside `onClientUploadComplete` callback
			return { uploadedBy: metadata.userId };
		}),
	materialAttachmentUploader: f({
		image: {
			/**
			 * For full list of options and defaults, see the File Route API reference
			 * @see https://docs.uploadthing.com/file-routes#route-config
			 */
			maxFileSize: "4MB",
			maxFileCount: 25,
		},
		pdf: {
			/**
			 * For full list of options and defaults, see the File Route API reference
			 * @see https://docs.uploadthing.com/file-routes#route-config
			 */
			maxFileSize: "4MB",
			maxFileCount: 25,
		},
	})
		// Set permissions and file types for this FileRoute
		.middleware(async () => {
			// This code runs on your server before upload
			const { getUser } = getKindeServerSession();
			const user = await getUser();

			// If you throw, the user will not be able to upload
			if (!user) throw new UploadThingError("Unauthorized");

			// Whatever is returned here is accessible in onUploadComplete as `metadata`
			return { userId: user.id };
		})
		.onUploadComplete(async ({ metadata, file }) => {
			// This code RUNS ON YOUR SERVER after upload
			console.log(
				"Material attachment upload complete for userId:",
				metadata.userId,
			);

			console.log("file url", file.ufsUrl);

			// !!! Whatever is returned here is sent to the clientside `onClientUploadComplete` callback
			return { uploadedBy: metadata.userId };
		}),
	documentsUploader: f({
		pdf: {
			/**
			 * For full list of options and defaults, see the File Route API reference
			 * @see https://docs.uploadthing.com/file-routes#route-config
			 */
			maxFileSize: "4MB",
			maxFileCount: 25,
		},
	})
		// Set permissions and file types for this FileRoute
		.middleware(async () => {
			// This code runs on your server before upload
			const { getUser } = getKindeServerSession();
			const user = await getUser();

			// If you throw, the user will not be able to upload
			if (!user) throw new UploadThingError("Unauthorized");

			// Whatever is returned here is accessible in onUploadComplete as `metadata`
			return { userId: user.id };
		})
		.onUploadComplete(async ({ metadata, file }) => {
			// This code RUNS ON YOUR SERVER after upload
			console.log("Documents upload complete for userId:", metadata.userId);

			console.log("file url", file.ufsUrl);

			// !!! Whatever is returned here is sent to the clientside `onClientUploadComplete` callback
			return { uploadedBy: metadata.userId };
		}),
	excelUploader: f({
		"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
			/**
			 * For full list of options and defaults, see the File Route API reference
			 * @see https://docs.uploadthing.com/file-routes#route-config
			 */
			maxFileSize: "4MB",
			maxFileCount: 1,
		},
	})
		// Set permissions and file types for this FileRoute
		.middleware(async () => {
			// This code runs on your server before upload
			const { getUser } = getKindeServerSession();
			const user = await getUser();

			// If you throw, the user will not be able to upload
			if (!user) throw new UploadThingError("Unauthorized");

			// Whatever is returned here is accessible in onUploadComplete as `metadata`
			return { userId: user.id };
		})
		.onUploadComplete(async ({ metadata, file }) => {
			// This code RUNS ON YOUR SERVER after upload
			console.log("Upload complete for userId:", metadata.userId);

			console.log("file url", file.ufsUrl);

			// !!! Whatever is returned here is sent to the clientside `onClientUploadComplete` callback
			return { uploadedBy: metadata.userId };
		}),
} satisfies FileRouter;

export type OurFileRouter = typeof ourFileRouter;
