import {
	mergeZtcComparisonResult,
	ZTC_PROJECT_COMPARISON_VERSION,
	type ZtcComparisonData,
	type ZtcComparisonResult,
} from "./ztc-project-comparison";

type Storage = {
	read: () => Promise<ZtcComparisonData | null | undefined>;
	write: (data: ZtcComparisonData | null) => Promise<void>;
};

export class ZtcComparisonResource {
	private state = {
		data: null as ZtcComparisonData | null,
		loading: true,
		refreshing: false,
		denied: false,
		error: null as string | null,
	};
	private listeners = new Set<() => void>();
	private hydration: Promise<void> | null = null;
	private request: Promise<void> | null = null;
	private generation = 0;
	private writes = Promise.resolve();

	constructor(
		private scope: string,
		private storage: Storage,
		private load: (
			known: Record<string, string>,
		) => Promise<ZtcComparisonResult>,
	) {}

	getSnapshot = () => this.state;
	subscribe = (listener: () => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};
	private publish(patch: Partial<typeof this.state>) {
		this.state = { ...this.state, ...patch };
		for (const listener of this.listeners) listener();
	}
	private persist(data: ZtcComparisonData | null) {
		const generation = this.generation;
		this.writes = this.writes
			.catch(() => {})
			.then(() =>
				generation === this.generation ? this.storage.write(data) : undefined,
			);
		void this.writes.catch(() => {});
	}
	hydrate() {
		if (this.hydration) return this.hydration;
		const generation = this.generation;
		this.hydration = this.storage
			.read()
			.then((data) => {
				if (
					generation !== this.generation ||
					this.state.data ||
					this.state.denied
				)
					return;
				if (
					data?.version === ZTC_PROJECT_COMPARISON_VERSION &&
					data.scope === this.scope &&
					Array.isArray(data.sites)
				)
					this.publish({ data });
			})
			.catch(() => {})
			.finally(() => {
				if (generation === this.generation) this.publish({ loading: false });
			});
		return this.hydration;
	}
	refresh = (): Promise<void> => {
		if (this.request) return this.request;
		const generation = this.generation;
		this.publish({ refreshing: true, error: null });
		const request = Promise.resolve()
			.then(async () => {
				await this.hydrate();
				if (generation !== this.generation) return;
				const known = Object.fromEntries(
					this.state.data?.sites.map((site) => [site.siteId, site.revision]) ??
						[],
				);
				try {
					const result = await this.load(known);
					if (generation !== this.generation) return;
					if (result.status === "denied" || result.scope !== this.scope) {
						this.generation++;
						this.persist(null);
						this.publish({ data: null, denied: true, loading: false });
						return;
					}
					const data = mergeZtcComparisonResult(this.state.data, result);
					this.publish({ data, denied: false });
					this.persist(data);
				} catch {
					if (generation === this.generation)
						this.publish({
							error:
								"Neizdevās atjaunot projektu salīdzinājumu. Pārbaudiet savienojumu un mēģiniet vēlreiz.",
						});
				}
			})
			.finally(() => {
				if (this.request === request) {
					this.request = null;
					this.publish({ refreshing: false, loading: false });
				}
			});
		this.request = request;
		return request;
	};
	release = () => {
		this.generation++;
		this.request = null;
		this.hydration = null;
	};
}
