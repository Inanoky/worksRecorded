import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import * as React from "react";
import FullPhotoGallery from "@/components/sitediary/FullGalleryView";

const mockDeletePhotoById = jest.fn();

type MockNextImageProps = React.ImgHTMLAttributes<HTMLImageElement> & {
	fill?: boolean;
	priority?: boolean;
	sizes?: string;
	unoptimized?: boolean;
};

jest.mock("next/image", () => ({
	__esModule: true,
	default: React.forwardRef<HTMLImageElement, MockNextImageProps>(
		(
			{
				fill: _fill,
				priority: _priority,
				sizes: _sizes,
				unoptimized: _unoptimized,
				...props
			},
			ref,
		) => React.createElement("img", { ...props, ref }),
	),
}));

jest.mock("@/server/actions/site-diary-actions", () => ({
	deletePhotoById: (...args: unknown[]) => mockDeletePhotoById(...args),
}));

const pageOnePhotos = [
	{
		id: "photo-1",
		fileUrl: "https://ut.test.ufs.sh/f/first.jpg",
		Date: "2026-08-05T09:00:00.000Z",
		Comment: "First photo",
		Location: "Site A",
	},
	{
		id: "photo-2",
		fileUrl: "https://ut.test.ufs.sh/f/second.jpg",
		Date: "2026-08-05T09:10:00.000Z",
		Comment: "Second photo",
		Location: "Site A",
	},
	{
		id: "photo-3",
		fileUrl: "https://ut.test.ufs.sh/f/third.jpg",
		Date: "2026-08-05T09:20:00.000Z",
		Comment: "Third photo",
		Location: "Site A",
	},
];

function mockFetchResponse(photos = pageOnePhotos, totalCount = photos.length) {
	return {
		ok: true,
		json: async () => ({ photos, totalCount }),
	} as Response;
}

describe("FullPhotoGallery", () => {
	it("groups photos by addition week with project-wide counts and pagination inside the selected week", async () => {
		const weeks = [
			{ start: "2026-12-14", year: 2026, week: 51, count: 34 },
			{ start: "2026-12-07", year: 2026, week: 50, count: 8 },
		];
		global.fetch = jest.fn(async (input: RequestInfo | URL) => {
			const url = new URL(String(input), "http://localhost");
			if (url.searchParams.get("groupBy") !== "week")
				return mockFetchResponse();
			const activeWeek = url.searchParams.get("week") ?? weeks[0].start;
			const page = Number(url.searchParams.get("page"));
			const week = weeks.find((item) => item.start === activeWeek)!;
			return {
				ok: true,
				json: async () => ({
					photos: [
						{
							...pageOnePhotos[0],
							id: `${activeWeek}-${page}`,
							Comment: `Week ${week.week}, page ${page}`,
						},
					],
					totalCount: 42,
					weeks,
					activeWeek,
					page,
				}),
			} as Response;
		});
		render(
			<FullPhotoGallery
				siteId="myorg-project"
				organizationLanguage="lv"
				allowWeekGrouping
			/>,
		);
		await screen.findByAltText("First photo");
		fireEvent.click(screen.getByRole("button", { name: "Grupēt pa nedēļām" }));
		const week51 = await screen.findByRole("button", {
			name: /2026. gada 51. nedēļa/,
		});
		const week50 = screen.getByRole("button", {
			name: /2026. gada 50. nedēļa/,
		});
		expect(within(week51).getByText("34 foto")).toBeVisible();
		expect(within(week50).getByText("8 foto")).toBeVisible();
		expect(week51).toHaveAttribute("aria-expanded", "true");
		expect(week50).toHaveAttribute("aria-expanded", "false");
		expect(await screen.findByAltText("Week 51, page 1")).toBeVisible();
		const requests = jest.mocked(global.fetch).mock.calls.length;
		fireEvent.click(week51);
		expect(week51).toHaveAttribute("aria-expanded", "false");
		expect(screen.queryByAltText("Week 51, page 1")).not.toBeInTheDocument();
		fireEvent.click(week51);
		expect(await screen.findByAltText("Week 51, page 1")).toBeVisible();
		expect(global.fetch).toHaveBeenCalledTimes(requests);
		fireEvent.click(screen.getAllByLabelText("Go to next page")[0]);
		expect(await screen.findByAltText("Week 51, page 2")).toBeVisible();
		expect(screen.getByText("34 foto")).toBeVisible();
		fireEvent.click(week50);
		expect(await screen.findByAltText("Week 50, page 1")).toBeVisible();
		expect(
			screen.getByRole("button", { name: /2026. gada 50. nedēļa/ }),
		).toHaveAttribute("aria-expanded", "true");
		expect(screen.queryByAltText("Week 51, page 2")).not.toBeInTheDocument();
		expect(global.fetch).toHaveBeenLastCalledWith(
			"/api/sites/myorg-project/photos?page=1&groupBy=week&week=2026-12-07",
			expect.objectContaining({ signal: expect.any(AbortSignal) }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Grupēt pa nedēļām" }));
		expect(await screen.findByAltText("First photo")).toBeVisible();
		expect(
			screen.queryByRole("button", { name: /2026. gada 50. nedēļa/ }),
		).not.toBeInTheDocument();
	});

	it("refreshes the week counts and opens the remaining week after deleting the last photo in a group", async () => {
		const newest = { start: "2026-12-14", year: 2026, week: 51, count: 1 };
		const older = { start: "2026-12-07", year: 2026, week: 50, count: 2 };
		let removed = false;
		mockDeletePhotoById.mockImplementation(async () => {
			removed = true;
			return { ok: true };
		});
		jest.spyOn(window, "confirm").mockReturnValue(true);
		global.fetch = jest.fn(async (input: RequestInfo | URL) => {
			const url = new URL(String(input), "http://localhost");
			if (url.searchParams.get("groupBy") !== "week")
				return mockFetchResponse();
			return {
				ok: true,
				json: async () => ({
					photos: [removed ? pageOnePhotos[1] : pageOnePhotos[0]],
					totalCount: removed ? 2 : 3,
					weeks: removed ? [older] : [newest, older],
					activeWeek: removed ? older.start : newest.start,
					page: 1,
				}),
			} as Response;
		});
		render(
			<FullPhotoGallery
				siteId="myorg-project"
				organizationLanguage="lv"
				allowWeekGrouping
			/>,
		);
		await screen.findByAltText("First photo");
		fireEvent.click(screen.getByRole("button", { name: "Grupēt pa nedēļām" }));
		expect(
			await screen.findByRole("button", { name: /51. nedēļa/ }),
		).toHaveAttribute("aria-expanded", "true");
		fireEvent.click(await screen.findByAltText("First photo"));
		fireEvent.click(screen.getByRole("button", { name: "Delete" }));
		expect(await screen.findByAltText("Second photo")).toBeVisible();
		expect(
			screen.queryByRole("button", { name: /51. nedēļa/ }),
		).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: /50. nedēļa/ })).toHaveAttribute(
			"aria-expanded",
			"true",
		);
		expect(screen.getByText("2 foto")).toBeVisible();
	});

	it("shows the SB Stomme submitter on each thumbnail and in the photo viewer", async () => {
		const first = { ...pageOnePhotos[0], submittedBy: "Jānis Bērziņš" };
		const second = { ...pageOnePhotos[1], submittedBy: "Anna Ozoliņa" };
		jest
			.mocked(global.fetch)
			.mockResolvedValue(mockFetchResponse([first, second]));
		render(<FullPhotoGallery siteId="myorg-project" />);
		expect(
			screen.queryByRole("button", { name: "Group by week" }),
		).not.toBeInTheDocument();

		expect(await screen.findByText(first.submittedBy)).toBeVisible();
		expect(screen.getByText(second.submittedBy)).toBeVisible();
		fireEvent.click(screen.getByRole("button", { name: first.Comment }));
		const viewer = within(screen.getByRole("dialog", { name: "Photo viewer" }));
		expect(viewer.getByText(first.submittedBy)).toBeVisible();
		fireEvent.click(viewer.getByRole("button", { name: "Next photo" }));
		expect(viewer.getByText(second.submittedBy)).toBeVisible();
	});

	it("refreshes diary previews after a confirmed gallery deletion", async () => {
		jest.spyOn(window, "confirm").mockReturnValue(true);
		mockDeletePhotoById.mockResolvedValue({ ok: true });
		const onMediaChanged = jest.fn();
		render(
			<FullPhotoGallery siteId="site-1" onMediaChanged={onMediaChanged} />,
		);
		fireEvent.click(await screen.findByAltText("First photo"));
		fireEvent.click(screen.getByRole("button", { name: "Delete" }));
		await waitFor(() => expect(onMediaChanged).toHaveBeenCalledTimes(1));
		expect(mockDeletePhotoById).toHaveBeenCalledWith("photo-1", "site-1");
	});
	it("does not delete or refresh when confirmation is cancelled", async () => {
		jest.spyOn(window, "confirm").mockReturnValue(false);
		const onMediaChanged = jest.fn();
		render(
			<FullPhotoGallery siteId="site-1" onMediaChanged={onMediaChanged} />,
		);
		fireEvent.click(await screen.findByAltText("First photo"));
		fireEvent.click(screen.getByRole("button", { name: "Delete" }));
		expect(mockDeletePhotoById).not.toHaveBeenCalled();
		expect(onMediaChanged).not.toHaveBeenCalled();
	});
	it("refreshes persisted state on a failed deletion and shows the error", async () => {
		jest.spyOn(window, "confirm").mockReturnValue(true);
		jest.spyOn(console, "error").mockImplementation(() => {});
		mockDeletePhotoById.mockRejectedValue(new Error("failed"));
		const onMediaChanged = jest.fn();
		render(
			<FullPhotoGallery siteId="site-1" onMediaChanged={onMediaChanged} />,
		);
		fireEvent.click(await screen.findByAltText("First photo"));
		fireEvent.click(screen.getByRole("button", { name: "Delete" }));
		await waitFor(() => expect(onMediaChanged).toHaveBeenCalledTimes(1));
		await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
		expect(
			await screen.findByText("Could not delete photos. Please try again."),
		).toBeInTheDocument();
	});
	it("preloads all gallery originals before showing thumbnails or opening the viewer", async () => {
		const images: HTMLImageElement[] = [];
		const spy = jest.spyOn(window, "Image").mockImplementation(() => {
			const image = {
				src: "",
				onload: null,
				onerror: null,
				decode: jest.fn().mockResolvedValue(undefined),
			} as unknown as HTMLImageElement;
			images.push(image);
			return image;
		});
		try {
			render(<FullPhotoGallery siteId="site-1" preloadAll />);
			await waitFor(() => expect(images).toHaveLength(3));
			expect(
				screen.queryByRole("button", { name: "First photo" }),
			).not.toBeInTheDocument();
			await act(async () => {
				images.forEach((image) => {
					image.onload?.(new Event("load"));
				});
			});
			fireEvent.click(
				await screen.findByRole("button", { name: "First photo" }),
			);
			expect(
				screen
					.getByRole("dialog", { name: "Photo viewer" })
					.querySelector('output[aria-live="polite"]'),
			).toBeNull();
			fireEvent.click(screen.getByRole("button", { name: "Next photo" }));
			expect(
				screen
					.getByRole("dialog", { name: "Photo viewer" })
					.querySelector('output[aria-live="polite"]'),
			).toBeNull();
		} finally {
			spy.mockRestore();
		}
	});
	beforeEach(() => {
		jest.clearAllMocks();
		global.fetch = jest.fn().mockResolvedValue(mockFetchResponse());
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	it("renders grid skeletons while the route request is pending", async () => {
		let resolveFetch: (value: Response) => void = () => {};
		global.fetch = jest.fn().mockReturnValue(
			new Promise((resolve) => {
				resolveFetch = resolve;
			}),
		);

		render(<FullPhotoGallery siteId="site-1" />);

		expect(await screen.findAllByTestId("full-gallery-skeleton")).toHaveLength(
			12,
		);

		resolveFetch(mockFetchResponse());
		expect(
			await screen.findByText("Project Photo Gallery (3 Total Photos)"),
		).toBeInTheDocument();
	});

	it("switches to the next and previous photo immediately while the image loads", async () => {
		render(<FullPhotoGallery siteId="site-1" />);

		fireEvent.click(await screen.findByAltText("First photo"));

		expect(screen.getByText("Photo 1 of 3 (Page 1 of 1)")).toBeInTheDocument();
		expect(screen.getByText("Ielādē foto...")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Next photo" }));

		expect(screen.getByText("Photo 2 of 3 (Page 1 of 1)")).toBeInTheDocument();
		expect(screen.getByText("Ielādē foto...")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Previous photo" }));

		expect(screen.getByText("Photo 1 of 3 (Page 1 of 1)")).toBeInTheDocument();
	});

	it("settles rapid arrow clicks on the latest requested photo", async () => {
		render(<FullPhotoGallery siteId="site-1" />);

		fireEvent.click(await screen.findByAltText("First photo"));
		const nextButton = screen.getByRole("button", { name: "Next photo" });

		fireEvent.click(nextButton);
		fireEvent.click(nextButton);

		expect(screen.getByText("Photo 3 of 3 (Page 1 of 1)")).toBeInTheDocument();
	});

	it("portals the viewer, handles wheel zoom and keeps navigation available while zoomed", async () => {
		const { container } = render(<FullPhotoGallery siteId="site-1" />);
		fireEvent.click(await screen.findByAltText("First photo"));
		const viewer = screen.getByRole("dialog", { name: "Photo viewer" });
		expect(container.contains(viewer)).toBe(false);
		const wheel = new WheelEvent("wheel", {
			deltaY: -100,
			cancelable: true,
			bubbles: true,
		});
		act(() => {
			viewer.dispatchEvent(wheel);
		});
		expect(wheel.defaultPrevented).toBe(true);
		expect(screen.getByText("120%")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Next photo" }));
		expect(screen.getByText("Photo 2 of 3 (Page 1 of 1)")).toBeInTheDocument();
	});

	it("shows the loaded thumbnail during original loading and retries a failed original", async () => {
		render(<FullPhotoGallery siteId="site-1" />);
		const thumbnail = await screen.findByAltText("First photo");
		fireEvent.load(thumbnail);
		fireEvent.click(thumbnail);
		const viewer = screen.getByRole("dialog", { name: "Photo viewer" });
		expect(viewer.querySelector('img[aria-hidden="true"]')).toBeInTheDocument();
		const original = within(viewer).getByAltText("First photo");
		fireEvent.error(original);
		expect(screen.getByRole("alert")).toHaveTextContent("Could not load photo");
		fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
		const retried = within(viewer).getByAltText("First photo");
		expect(retried).not.toBe(original);
		fireEvent.load(retried);
		expect(screen.queryByText("Ielādē foto...")).not.toBeInTheDocument();
	});

	it("ignores an old project response after switching projects", async () => {
		let resolveOld!: (response: Response) => void;
		global.fetch = jest
			.fn()
			.mockReturnValueOnce(
				new Promise((resolve) => {
					resolveOld = resolve;
				}),
			)
			.mockResolvedValueOnce(
				mockFetchResponse([
					{ ...pageOnePhotos[1], Comment: "New project photo" },
				]),
			);
		const { rerender } = render(<FullPhotoGallery siteId="old" />);
		rerender(<FullPhotoGallery siteId="new" />);
		expect(await screen.findByAltText("New project photo")).toBeInTheDocument();
		await act(async () => {
			resolveOld(mockFetchResponse());
		});
		expect(screen.queryByAltText("First photo")).not.toBeInTheDocument();
		expect(screen.getByAltText("New project photo")).toBeInTheDocument();
	});

	it("clears the viewer loading overlay after the selected image loads", async () => {
		render(<FullPhotoGallery siteId="site-1" />);

		fireEvent.click(await screen.findByAltText("First photo"));
		expect(screen.getByText("Ielādē foto...")).toBeInTheDocument();

		const expandedImage = screen.getAllByAltText("First photo").at(-1);
		expect(expandedImage).toBeDefined();
		fireEvent.load(expandedImage as HTMLElement);

		await waitFor(() => {
			expect(screen.queryByText("Ielādē foto...")).not.toBeInTheDocument();
		});
	});

	it("keeps pagination inside available page bounds", async () => {
		global.fetch = jest.fn(async (input: RequestInfo | URL) => {
			const url = String(input);
			const page = new URL(url, "http://localhost").searchParams.get("page");
			return mockFetchResponse(
				[
					{
						...pageOnePhotos[0],
						id: `photo-page-${page}`,
						Comment: `Page ${page} photo`,
					},
				],
				60,
			);
		});

		render(<FullPhotoGallery siteId="site-1" />);

		expect(
			await screen.findByText("Project Photo Gallery (60 Total Photos)"),
		).toBeInTheDocument();

		fireEvent.click(screen.getAllByLabelText("Go to previous page")[0]);
		expect(global.fetch).toHaveBeenCalledTimes(1);

		fireEvent.click(screen.getAllByLabelText("Go to next page")[0]);

		await waitFor(() => {
			expect(global.fetch).toHaveBeenCalledWith(
				"/api/sites/site-1/photos?page=2",
				expect.objectContaining({ signal: expect.any(AbortSignal) }),
			);
		});
		expect(await screen.findByAltText("Page 2 photo")).toBeInTheDocument();

		fireEvent.click(screen.getAllByLabelText("Go to next page")[0]);

		await waitFor(() => {
			expect(global.fetch).toHaveBeenCalledTimes(2);
			expect(global.fetch).not.toHaveBeenCalledWith(
				"/api/sites/site-1/photos?page=3",
				expect.anything(),
			);
		});
	});
});
