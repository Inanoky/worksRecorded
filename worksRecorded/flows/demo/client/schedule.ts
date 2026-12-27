import type { Task } from "@/flows/default-construction/planner/schedule";
import type { LocalData } from "./store";

export {
	day,
	iso,
	type Links,
	type ScheduleEdit,
	schedule,
	type Task,
} from "@/flows/default-construction/planner/schedule";

export function tasksOf(data: LocalData): Task[] {
	return data.snapshot.drawings
		.flatMap(
			(drawing: { planning: { plans: Task[] } }) => drawing.planning.plans,
		)
		.filter((task: Task) => !task.archivedAt);
}
