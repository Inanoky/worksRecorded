import { render, screen } from "@testing-library/react";
import OwnerLoading from "@/app/dashboard/owner/loading";
import DiaryLoading from "@/app/dashboard/sites/[siteId]/dashboard/loading";
import DeviationsLoading from "@/app/dashboard/sites/[siteId]/deviations/loading";
import InspectionsLoading from "@/app/dashboard/sites/[siteId]/inspections/loading";
import ProjectLoading from "@/app/dashboard/sites/[siteId]/loading";
import ProjectOwnerLoading from "@/app/dashboard/sites/[siteId]/owner/loading";
import CalendarLoading from "@/app/dashboard/sites/[siteId]/siteDiary/loading";
import ProjectsLoading from "@/app/dashboard/sites/loading";
import { ProjectPreparationScope } from "./ProjectLoadingProgressProvider";

let ready = false;
jest.mock("@/flows/default-construction/frontend/RetainedLimeniDiary", () => ({
	useRetainedDiaryReady: () => ready,
}));
beforeEach(() => {
	ready = false;
});
it.each([ProjectLoading, ProjectsLoading])(
	"shows a project loading screen",
	(Component) => {
		render(<Component />);
		expect(
			screen.getByRole("status", { name: "Ielādē projektu…" }),
		).toBeInTheDocument();
	},
);
it.each([DiaryLoading, CalendarLoading])(
	"shows a diary loading screen",
	(Component) => {
		render(<Component />);
		expect(
			screen.getByRole("status", { name: "Ielādē būvdarbu žurnālu…" }),
		).toBeInTheDocument();
	},
);
it.each([ProjectLoading, DiaryLoading])(
	"does not cover a retained diary that is already ready",
	(Component) => {
		ready = true;
		render(<Component />);
		expect(screen.queryByRole("status")).toBeNull();
	},
);

it.each([
	{ Loading: DeviationsLoading, label: "Ielādē darbu žurnālu" },
	{ Loading: InspectionsLoading, label: "Ielādē pieņemšanas kontroli…" },
	{ Loading: OwnerLoading, label: "Ielādē kopsavilkumu…" },
	{ Loading: ProjectOwnerLoading, label: "Ielādē kopsavilkumu…" },
])(
	"shows $label when opening the route from the retained diary",
	({ Loading, label }) => {
		ready = true;
		render(
			<ProjectPreparationScope siteId="project" managed>
				<Loading />
			</ProjectPreparationScope>,
		);

		expect(screen.getByRole("status", { name: label })).toBeVisible();
	},
);
