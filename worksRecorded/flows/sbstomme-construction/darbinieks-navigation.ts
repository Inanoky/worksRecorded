type Content = {
	title: string;
	description?: string;
	metadata?: string;
};

type Destination = {
	screen: string;
	data: Record<string, unknown>;
};

export function localItem(
	id: string,
	content: Content,
	destination: Destination,
) {
	return {
		id,
		"main-content": content,
		"on-click-action": {
			name: "navigate" as const,
			next: { type: "screen" as const, name: destination.screen },
			payload: destination.data,
		},
	};
}

export function pageItem(id: string, title: string) {
	return {
		id,
		"main-content": { title },
		"on-click-action": {
			name: "data_exchange" as const,
			payload: { choice: id },
		},
	};
}

export function legacyItems(
	items: (ReturnType<typeof localItem> | ReturnType<typeof pageItem>)[],
) {
	return items.map(({ id, "main-content": content }) => ({
		id,
		"main-content": content,
	}));
}
