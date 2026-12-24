import type { ChangeEventHandler, ComponentType, ReactNode, Ref } from "react";
import type { FimaDiaryFilters } from "@/lib/fima/diary-filters";

export type DiaryView = "list" | "calendar" | "gallery";

export interface DiaryToolbarProps {
	title: string;
	view: DiaryView;
	onViewChange: (view: DiaryView) => void;
	search: {
		inputRef: Ref<HTMLInputElement>;
		value: string;
		onChange: ChangeEventHandler<HTMLInputElement>;
	};
	filters: {
		open: boolean;
		toggle: () => void;
		clear: () => void;
		from: Date | null;
		to: Date | null;
		work: string;
		location: string;
		removeFrom: () => void;
		removeTo: () => void;
		removeWork: () => void;
		removeLocation: () => void;
		bis?: FimaDiaryFilters;
		setBis: (value: FimaDiaryFilters) => void;
	};
	register: ReactNode;
	exports: ReactNode;
	tools: ReactNode;
	refresh: ReactNode;
}

export type DiaryLayout = {
	Toolbar: ComponentType<DiaryToolbarProps>;
	DayActions: ComponentType<{ label: string; children: ReactNode }>;
};
