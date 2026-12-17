import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import * as React from "react";
import { ImageGallery } from "@/components/sitediary/ImageGallery";

const mockGetPhotosByDate = jest.fn();
const mockDeletePhotoById = jest.fn();
const mockMovePhotosToDate = jest.fn();

type MockNextImageProps = React.ImgHTMLAttributes<HTMLImageElement> & {
	fill?: boolean;
	priority?: boolean;
	sizes?: string;
	unoptimized?: boolean;
};

jest.mock("next/image", () => ({
	__esModule: true,
	default: ({
		fill: _fill,
		priority: _priority,
		sizes: _sizes,
		unoptimized: _unoptimized,
		...props
	}: MockNextImageProps) => React.createElement("img", props),
}));

jest.mock("@/server/actions/site-diary-actions", () => ({
	getPhotosByDate: (...args: unknown[]) => mockGetPhotosByDate(...args),
	deletePhotoById: (...args: unknown[]) => mockDeletePhotoById(...args),
	movePhotosToDate: (...args: unknown[]) => mockMovePhotosToDate(...args),
}));

describe("ImageGallery photo moves", () => {
	it("shows the SB Stomme submitter in the day gallery and lightbox", async () => {
		mockGetPhotosByDate.mockResolvedValueOnce({
			photos: [
				{
					id: "photo-1",
					fileUrl: "https://ut.test.ufs.sh/f/progress.jpg",
					Comment: "Paveiktais darbs",
					submittedBy: "Jānis Bērziņš",
				},
			],
			audioRecords: [],
		});
		render(
			<ImageGallery
				date={new Date("2026-08-05T12:00:00Z")}
				siteId="myorg-project"
			/>,
		);

		expect(await screen.findByText("Jānis Bērziņš")).toBeVisible();
		fireEvent.click(screen.getByRole("button", { name: "Paveiktais darbs" }));
		expect(
			within(screen.getByRole("dialog")).getByText("Jānis Bērziņš"),
		).toBeVisible();
	});

	it("keeps the photo visible if deletion fails", async () => {
		jest.spyOn(window, "confirm").mockReturnValue(true);
		mockDeletePhotoById.mockRejectedValue(new Error("failed"));
		const onMediaChanged = jest.fn();
		render(
			<ImageGallery
				date={new Date("2026-08-05T12:00:00Z")}
				siteId="site-1"
				organizationLanguage="en"
				onMediaChanged={onMediaChanged}
			/>,
		);
		await screen.findByRole("button", { name: "Progress photo" });
		fireEvent.click(screen.getAllByRole("button", { name: "Delete photo" })[0]);
		await waitFor(() =>
			expect(mockDeletePhotoById).toHaveBeenCalledWith("photo-1", "site-1"),
		);
		expect(
			screen.getByRole("button", { name: "Progress photo" }),
		).toBeInTheDocument();
		expect(onMediaChanged).not.toHaveBeenCalled();
	});
	it("refreshes diary previews only after successful deletion", async () => {
		jest.spyOn(window, "confirm").mockReturnValue(true);
		mockDeletePhotoById.mockResolvedValue({ ok: true });
		const onMediaChanged = jest.fn();
		render(
			<ImageGallery
				date={new Date("2026-08-05T12:00:00Z")}
				siteId="site-1"
				organizationLanguage="en"
				onMediaChanged={onMediaChanged}
			/>,
		);
		await screen.findByRole("button", { name: "Progress photo" });
		fireEvent.click(screen.getAllByRole("button", { name: "Delete photo" })[0]);
		await waitFor(() => expect(onMediaChanged).toHaveBeenCalledTimes(1));
		expect(screen.queryByRole("button", { name: "Progress photo" })).toBeNull();
	});
	beforeEach(() => {
		jest.clearAllMocks();
		mockGetPhotosByDate.mockResolvedValue({
			photos: [
				{
					id: "photo-1",
					Date: new Date("2026-08-05T09:00:00.000Z"),
					URL: "https://ut.test.ufs.sh/f/progress.jpg",
					fileUrl: "https://ut.test.ufs.sh/f/progress.jpg",
					Comment: "Progress photo",
					Location: "Site A",
					siteId: "site-1",
					userId: "user-1",
				},
				{
					id: "photo-2",
					Date: new Date("2026-08-05T09:05:00.000Z"),
					URL: "https://ut.test.ufs.sh/f/progress-2.jpg",
					fileUrl: "https://ut.test.ufs.sh/f/progress-2.jpg",
					Comment: "Second progress photo",
					Location: "Site A",
					siteId: "site-1",
					userId: "user-1",
				},
			],
			audioRecords: [],
		});
		mockMovePhotosToDate.mockResolvedValue({ ok: true, movedCount: 2 });
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	it("loads and decodes every day photo before exposing the gallery and reuses originals in the viewer", async () => {
		const images: HTMLImageElement[] = [];
		jest.spyOn(window, "Image").mockImplementation(() => {
			const image = {
				src: "",
				onload: null,
				onerror: null,
				decode: jest.fn().mockResolvedValue(undefined),
			} as unknown as HTMLImageElement;
			images.push(image);
			return image;
		});
		render(
			<ImageGallery
				date={new Date("2026-08-05T12:00:00Z")}
				siteId="site-1"
				preloadAll
			/>,
		);
		await waitFor(() => expect(images).toHaveLength(2));
		expect(
			screen.queryByRole("button", { name: "Progress photo" }),
		).not.toBeInTheDocument();
		await act(async () => {
			images[0].onload?.(new Event("load"));
		});
		expect(
			screen.queryByRole("button", { name: "Progress photo" }),
		).not.toBeInTheDocument();
		await act(async () => {
			images[1].onload?.(new Event("load"));
		});
		fireEvent.click(
			await screen.findByRole("button", { name: "Progress photo" }),
		);
		expect(
			screen
				.getByRole("button", { name: "Progress photo" })
				.querySelector("img"),
		).toHaveAttribute("loading", "eager");
		fireEvent.keyDown(window, { key: "ArrowRight" });
		expect(images).toHaveLength(2);
		expect(document.querySelector('img[draggable="false"]')).toHaveAttribute(
			"src",
			images[1].src,
		);
	});

	it("cancels the previous day's preloads when another day is opened", async () => {
		const images: HTMLImageElement[] = [];
		jest.spyOn(window, "Image").mockImplementation(() => {
			const image = {
				src: "",
				onload: null,
				onerror: null,
			} as unknown as HTMLImageElement;
			images.push(image);
			return image;
		});
		const { rerender } = render(
			<ImageGallery
				date={new Date("2026-08-05T12:00:00Z")}
				siteId="site-1"
				preloadAll
			/>,
		);
		await waitFor(() => expect(images).toHaveLength(2));
		mockGetPhotosByDate.mockResolvedValue({ photos: [], audioRecords: [] });
		rerender(
			<ImageGallery
				date={new Date("2026-08-06T12:00:00Z")}
				siteId="site-1"
				preloadAll
			/>,
		);
		await waitFor(() =>
			expect(images.every((image) => image.src === "")).toBe(true),
		);
		expect(
			screen.queryByRole("button", { name: "Progress photo" }),
		).not.toBeInTheDocument();
	});

	it("moves selected photos to the selected date and refreshes outer media state", async () => {
		const onMediaChanged = jest.fn();

		render(
			<ImageGallery
				date={new Date("2026-08-05T12:00:00.000Z")}
				siteId="site-1"
				onMediaChanged={onMediaChanged}
			/>,
		);

		expect(await screen.findByText("Regular viewer mode")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Select mode" }));
		expect(screen.getByText("Select mode")).toBeInTheDocument();

		fireEvent.click(
			await screen.findByRole("button", { name: "Progress photo" }),
		);
		fireEvent.click(
			await screen.findByRole("button", { name: "Second progress photo" }),
		);

		const moveDate = screen.getByLabelText("Move photo to date");
		fireEvent.change(moveDate, { target: { value: "2026-08-06" } });
		const moveButton = screen.getByRole("button", { name: "Move selected" });
		await waitFor(() => expect(moveButton).not.toBeDisabled());
		fireEvent.click(moveButton);

		await waitFor(() => {
			expect(mockMovePhotosToDate).toHaveBeenCalledWith({
				photoIds: ["photo-1", "photo-2"],
				targetDate: "2026-08-06",
				siteId: "site-1",
			});
		});
		expect(onMediaChanged).toHaveBeenCalledTimes(1);
		expect(screen.queryByAltText("Progress photo")).not.toBeInTheDocument();
		expect(
			screen.queryByAltText("Second progress photo"),
		).not.toBeInTheDocument();
	});

	it("shows stable loading skeletons while media rows are loading", async () => {
		let resolvePhotos: (value: { photos: []; audioRecords: [] }) => void =
			() => {};
		mockGetPhotosByDate.mockReturnValueOnce(
			new Promise((resolve) => {
				resolvePhotos = resolve;
			}),
		);

		const { container } = render(
			<ImageGallery
				date={new Date("2026-08-05T12:00:00.000Z")}
				siteId="site-1"
			/>,
		);

		await waitFor(() => {
			expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(
				10,
			);
		});

		resolvePhotos({ photos: [], audioRecords: [] });

		await waitFor(() => {
			expect(
				screen.getByText("No photos or voice messages for this date."),
			).toBeInTheDocument();
		});
	});

	it("keeps thumbnail skeletons until each image loads", async () => {
		render(
			<ImageGallery
				date={new Date("2026-08-05T12:00:00.000Z")}
				siteId="site-1"
			/>,
		);

		expect(await screen.findByText("Regular viewer mode")).toBeInTheDocument();
		expect(screen.getAllByLabelText("Photo loading")).toHaveLength(2);

		fireEvent.load(screen.getByAltText("Progress photo"));

		await waitFor(() => {
			expect(screen.getAllByLabelText("Photo loading")).toHaveLength(1);
		});
	});

	it("opens the lightbox in regular viewer mode", async () => {
		render(
			<ImageGallery
				date={new Date("2026-08-05T12:00:00.000Z")}
				siteId="site-1"
			/>,
		);

		fireEvent.click(
			await screen.findByRole("button", { name: "Progress photo" }),
		);

		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(screen.getByText("1 / 2")).toBeInTheDocument();
	});

	it("selects photos instead of opening the lightbox in select mode", async () => {
		render(
			<ImageGallery
				date={new Date("2026-08-05T12:00:00.000Z")}
				siteId="site-1"
			/>,
		);

		expect(await screen.findByText("Regular viewer mode")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Select mode" }));
		fireEvent.click(screen.getByRole("button", { name: "Progress photo" }));

		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(screen.getByText("1 selected")).toBeInTheDocument();
	});

	it("recovers a failed lightbox image and prevents wheel scrolling while zooming", async () => {
		render(
			<ImageGallery
				date={new Date("2026-08-05T12:00:00Z")}
				siteId="site-1"
				organizationLanguage="en"
			/>,
		);
		fireEvent.click(
			await screen.findByRole("button", { name: "Progress photo" }),
		);
		const viewer = screen.getByRole("dialog");
		const image = viewer.querySelector("img");
		if (!image) throw new Error("Missing viewer image");
		fireEvent.error(image);
		expect(screen.getByRole("alert")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Retry" }));
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
		const retried = viewer.querySelector("img");
		expect(retried).not.toBe(image);
		if (!retried) throw new Error("Missing retried image");
		fireEvent.load(retried);
		expect(retried).toHaveStyle({ opacity: "1" });
		const wheel = new WheelEvent("wheel", {
			deltaY: -100,
			cancelable: true,
			bubbles: true,
		});
		act(() => {
			retried.dispatchEvent(wheel);
		});
		expect(wheel.defaultPrevented).toBe(true);
	});

	it("requires confirmation before deleting a photo", async () => {
		const confirmSpy = jest.spyOn(window, "confirm").mockReturnValue(false);
		mockDeletePhotoById.mockResolvedValue({ ok: true });

		render(
			<ImageGallery
				date={new Date("2026-08-05T12:00:00.000Z")}
				siteId="site-1"
			/>,
		);

		expect(await screen.findByAltText("Progress photo")).toBeInTheDocument();
		fireEvent.click(screen.getAllByRole("button", { name: "Delete photo" })[0]);

		expect(confirmSpy).toHaveBeenCalledWith(
			"Delete this photo? This cannot be undone.",
		);
		expect(mockDeletePhotoById).not.toHaveBeenCalled();
		expect(screen.getByAltText("Progress photo")).toBeInTheDocument();

		confirmSpy.mockRestore();
	});
});
