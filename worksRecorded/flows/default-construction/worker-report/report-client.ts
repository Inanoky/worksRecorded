import type { Catalog, Floor, Frame, Plan } from "./report";

const endpoint = "/api/public/limeni-pilot?";
const prefix = "limeni-worker-v2:";
const sessionKey = "limeni-worker-link-v2";

export function readToken() {
	const value = location.hash.slice(1);
	if (value) history.replaceState(history.state, "", location.pathname);
	try {
		if (value) sessionStorage.setItem(sessionKey, value);
		return value || sessionStorage.getItem(sessionKey) || "";
	} catch {
		return value;
	}
}

export function stored<T>(key: string): T | undefined {
	try {
		const raw = localStorage.getItem(key);
		if (raw) {
			const { data, until } = JSON.parse(raw);
			if (Date.now() < until) return data;
			localStorage.removeItem(key);
		}
	} catch {}
}
export function keep(key: string, data: unknown, until: number) {
	try {
		localStorage.setItem(key, JSON.stringify({ data, until }));
	} catch {}
}

export function searchKey(text: string) {
	return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}
export function orderProjects(items: Catalog["projects"], recent: string[]) {
	const rank = (id: string) =>
		recent.indexOf(id) < 0 ? Infinity : recent.indexOf(id);
	return [...items].sort(
		(a, b) =>
			Number(b.hasPlans) - Number(a.hasPlans) ||
			rank(a.id) - rank(b.id) ||
			a.name.localeCompare(b.name, "lv", { numeric: true }),
	);
}

export type Tile = {
	id: string;
	x: number;
	y: number;
	width: number;
	height: number;
};
export function visibleTiles(
	floor: Floor,
	levels: Plan["levels"],
	frame: Frame,
	outputWidth: number,
): Tile[] {
	const required = (outputWidth * floor.width) / frame.width;
	const overviewWidth = Math.min(
		1600,
		Math.floor(Math.sqrt((2_000_000 * floor.width) / floor.height)),
	);
	if (required <= overviewWidth || !levels.length) return [];
	let i = levels.findIndex((l) => l.width >= required);
	if (i === -1) i = levels.length - 1;
	const level = levels[i];
	const cols = Math.ceil(level.width / 1024);
	const sx = floor.width / level.width,
		sy = floor.height / level.height;
	const startX = Math.max(0, Math.floor(frame.x / (1024 * sx)));
	const startY = Math.max(0, Math.floor(frame.y / (1024 * sy)));
	const endX = Math.min(cols, Math.ceil((frame.x + frame.width) / (1024 * sx)));
	const endY = Math.min(
		Math.ceil(level.height / 1024),
		Math.ceil((frame.y + frame.height) / (1024 * sy)),
	);
	const result: Tile[] = [];
	for (let row = startY; row < endY; row++)
		for (let col = startX; col < endX; col++) {
			result.push({
				id: `${i}.${row * cols + col}`,
				x: col * 1024 * sx,
				y: row * 1024 * sy,
				width: Math.min(1024, level.width - col * 1024) * sx,
				height: Math.min(1024, level.height - row * 1024) * sy,
			});
		}
	return result;
}

export type Assets = {
	levels: Plan["levels"];
	load: (tile?: string) => Promise<Blob>;
};
export class ReportClient {
	private pending = new Map<string, Promise<Blob>>();
	private cache?: Promise<Cache | undefined>;
	private expiry = 0;
	private constructor(
		private token: string,
		private cacheKey: string,
	) {}
	get scope() {
		return this.cacheKey;
	}
	static async open(token: string) {
		if (!token) return new ReportClient("", "");
		if (!/^[\w-]{43}$/.test(token))
			throw Error("Noskenējiet jauno atskaites QR kodu.");
		const digest = await crypto.subtle.digest(
			"SHA-256",
			new TextEncoder().encode(token),
		);
		return new ReportClient(
			token,
			prefix +
				Array.from(new Uint8Array(digest).slice(0, 12), (b) =>
					b.toString(16).padStart(2, "0"),
				).join(""),
		);
	}
	private async request(params: Record<string, string>, signal?: AbortSignal) {
		const res = await fetch(endpoint + new URLSearchParams(params), {
			headers: this.token ? { authorization: `Bearer ${this.token}` } : {},
			cache: "no-store",
			mode: "same-origin",
			redirect: "error",
			credentials: "same-origin",
			signal,
		});
		if (res.status === 403) {
			this.clear();
			throw new AccessError(
				"Atveriet jauno testa saiti vai noskenējiet QR kodu.",
			);
		}
		if (!res.ok) throw Error("Neizdevās ielādēt datus.");
		return res;
	}
	clear() {
		this.expiry = 0;
		if (!this.scope) return;
		try {
			if (this.token && sessionStorage.getItem(sessionKey) === this.token)
				sessionStorage.removeItem(sessionKey);
		} catch {}
		try {
			for (const k of Object.keys(localStorage))
				if (k.startsWith(this.scope)) localStorage.removeItem(k);
		} catch {}
		try {
			void caches.delete(this.scope).catch(() => {});
		} catch {}
	}
	async catalog(signal: AbortSignal): Promise<Catalog> {
		const response = await this.request({ action: "load" }, signal);
		const data: Catalog = await response.json();
		if (!this.scope) {
			const scope = response.headers.get("X-Report-Scope");
			if (!scope || !/^[a-f0-9]{24}$/.test(scope))
				throw new AccessError("Noskenējiet jauno atskaites QR kodu.");
			this.cacheKey = prefix + scope;
		}
		this.expiry = data.until;
		keep(this.scope, data, Math.min(data.until, Date.now() + 86400000));
		return data;
	}
	async plans(site: string, signal: AbortSignal): Promise<Plan[]> {
		const plans: Plan[] = await (
			await this.request({ action: "plans", site }, signal)
		).json();
		keep(
			this.scope + site,
			plans,
			Math.min(this.expiry, Date.now() + 86400000),
		);
		return plans;
	}
	assets(site: string, plan: Plan): Assets {
		return {
			levels: plan.levels,
			load: (tile?: string) => {
				const key = `/shared/work/report/cached/${plan.key}/${tile ?? "preview"}`;
				const existing = this.pending.get(key);
				if (existing) return existing;
				const job = this.image(key, {
					action: "asset",
					site,
					key: plan.key,
					...(tile ? { tile } : {}),
				}).finally(() => this.pending.delete(key));
				this.pending.set(key, job);
				return job;
			},
		};
	}
	private async image(key: string, params: Record<string, string>) {
		if (Date.now() >= this.expiry)
			throw new AccessError("Testa saites termiņš ir beidzies.");
		this.cache ??=
			typeof caches === "undefined"
				? Promise.resolve(undefined)
				: caches.open(this.scope).catch(() => undefined);
		const cache = await this.cache;
		const hit = await cache?.match(key).catch(() => undefined);
		if (hit) return hit.blob();
		const result = await this.request(params, AbortSignal.timeout(20000));
		const blob = await result.blob();
		if (!/^image\/(webp|jpeg|png)$/.test(blob.type))
			throw Error("Neizdevās ielādēt plānu.");
		if (cache) void rememberImage(cache, key, blob).catch(() => {});
		return blob;
	}
}
export class AccessError extends Error {}
async function rememberImage(cache: Cache, key: string, blob: Blob) {
	await cache.put(key, new Response(blob));
	const keys = await cache.keys();
	for (const stale of keys.slice(0, Math.max(0, keys.length - 60)))
		await cache.delete(stale);
}
