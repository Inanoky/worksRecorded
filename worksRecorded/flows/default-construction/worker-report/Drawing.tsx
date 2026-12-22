import { Focus, Minus, Plus, Trash2, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { insertVisualPlanVertex } from "../visual/planning-geometry";
import {
	camera,
	clamp,
	type Floor,
	type Frame,
	type Point,
	planPoint,
	viewPoint,
	type Zone,
	zoneFrame,
} from "./report";
import { type Assets, type Tile, visibleTiles } from "./report-client";

const center = { x: 0.5, y: 0.5 };
const midpoint = (a: Point, b: Point) => ({
	x: (a.x + b.x) / 2,
	y: (a.y + b.y) / 2,
});
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function DetailTile({ tile, assets }: { tile: Tile; assets: Assets }) {
	const [url, setUrl] = useState("");
	useEffect(() => {
		let href = "",
			cancelled = false;
		const timer = setTimeout(() => {
			void assets
				.load(tile.id)
				.then((blob) => {
					if (cancelled) return;
					href = URL.createObjectURL(blob);
					setUrl(href);
				})
				.catch(() => {});
		}, 130);
		return () => {
			clearTimeout(timer);
			cancelled = true;
			if (href) URL.revokeObjectURL(href);
		};
	}, [assets, tile.id]);
	if (!url) return null;
	return (
		<image
			href={url}
			x={tile.x}
			y={tile.y}
			width={tile.width}
			height={tile.height}
			preserveAspectRatio="none"
		/>
	);
}
type DrawingProps = {
	assets?: Assets;
	outputWidth?: number;
	floor: Floor;
	done: Zone;
	planned?: Zone;
	view: Frame;
	points?: Point[];
	invalid?: boolean;
};
export function Drawing({
	floor,
	done,
	planned = [],
	view,
	points = [],
	invalid = false,
	assets,
	outputWidth = 0,
}: DrawingProps) {
	const coords = (ps: Point[]) =>
		ps.map((p) => [p.x * floor.width, p.y * floor.height].join(",")).join(" ");
	const unit = view.width / 360;
	const tint = invalid ? "#cf3333" : "#008664";
	return (
		<svg
			role="img"
			aria-label="Stāva plāns ar darba zonu"
			viewBox={[view.x, view.y, view.width, view.height].join(" ")}
			preserveAspectRatio="none"
			width="100%"
			height="100%"
		>
			<image
				href={floor.image}
				width={floor.width}
				height={floor.height}
				preserveAspectRatio="none"
			/>
			{assets &&
				visibleTiles(floor, assets.levels, view, outputWidth).map((tile) => (
					<DetailTile key={tile.id} assets={assets} tile={tile} />
				))}
			{planned.map((p) => (
				<polygon
					key={coords(p)}
					points={coords(p)}
					fill="#ff842c"
					fillOpacity={0.12}
					stroke="#bb5300"
					strokeWidth={2.5 * unit}
					strokeDasharray={`${6 * unit} ${4 * unit}`}
				/>
			))}
			{done.map((p) => (
				<polygon
					key={coords(p)}
					points={coords(p)}
					fill="#04b77d"
					fillOpacity={0.37}
					stroke="#008264"
					strokeWidth={2.5 * unit}
					strokeLinejoin="round"
				/>
			))}
			{points.length >= 2 && (
				<polyline
					points={coords(points.length > 2 ? [...points, points[0]] : points)}
					fill="none"
					stroke={tint}
					strokeWidth={2 * unit}
					strokeDasharray={invalid ? unit * 4 : undefined}
				/>
			)}
			{points.map((p, i) => (
				<g key={`${p.x}-${p.y}`}>
					<circle
						cx={p.x * floor.width}
						cy={p.y * floor.height}
						r={7 * unit}
						fill="white"
						stroke={tint}
						strokeWidth={2.6 * unit}
					/>
					{i === 0 && (
						<circle
							cx={p.x * floor.width}
							cy={p.y * floor.height}
							r={3 * unit}
							fill={tint}
						/>
					)}
				</g>
			))}
		</svg>
	);
}

const maxCorners = 100;
const handleSize = 44;

function edgeHandles(
	floor: Floor,
	view: Frame,
	points: Point[],
	width: number,
) {
	if (points.length < 3 || points.length >= maxCorners) return [];
	const height = (width * view.height) / view.width;
	const corners = points.map((point) => viewPoint(floor, view, point));
	const visible: { edge: number; position: Point }[] = [];
	for (const [edge, corner] of corners.entries()) {
		const position = midpoint(corner, corners[(edge + 1) % corners.length]);
		if (position.x < 0 || position.x > 1 || position.y < 0 || position.y > 1)
			continue;
		const overlaps = (p: Point) =>
			Math.hypot((position.x - p.x) * width, (position.y - p.y) * height) <
			handleSize;
		if (
			corners.some(overlaps) ||
			visible.some((other) => overlaps(other.position))
		)
			continue;
		visible.push({ edge, position });
	}
	return visible;
}

function insertCorner(points: Point[], edge: number) {
	return insertVisualPlanVertex(
		{ id: "report", page: 1, polygon: points },
		edge,
	).polygon;
}

type Gesture = {
	origin: Point;
	view: Frame;
	index: number;
	points: Point[];
	spread?: number;
	insertion?: { before: Point[]; next: Point[] };
	dragged: boolean;
};
type EditorProps = {
	assets: Assets;
	floor: Floor;
	planned: Zone;
	done: Zone;
	points: Point[];
	invalid: boolean;
	onEdit: (next: Point[], initial?: Point[]) => void;
	onUndo: () => void;
	canUndo: boolean;
};
export function Editor({
	assets,
	floor,
	planned,
	done,
	points,
	invalid,
	onEdit,
	onUndo,
	canUndo,
}: EditorProps) {
	const opening = useRef(points.length ? [points] : planned);
	const container = useRef<HTMLDivElement>(null);
	const [width, setWidth] = useState(360);
	const [view, setView] = useState(() =>
		zoneFrame(floor, points.length ? [points] : planned, 0.93, 1.42),
	);
	useEffect(() => {
		const node = container.current;
		if (!node || typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(([entry]) => {
			const { width: w, height: h } = entry.contentRect;
			if (!w || !h) return;
			setWidth(w);
			setView(zoneFrame(floor, opening.current, w / h, 1.42));
		});
		observer.observe(node);
		return () => observer.disconnect();
	}, [floor]);
	const fingers = useRef(new Map<number, Point>());
	const state = useRef<Gesture | null>(null);
	const local = (event: React.PointerEvent<HTMLDivElement>) => {
		const r = event.currentTarget.getBoundingClientRect();
		return {
			x: (event.clientX - r.left) / r.width,
			y: (event.clientY - r.top) / r.height,
		};
	};
	function begin(e: React.PointerEvent<HTMLDivElement>) {
		if (e.button !== 0 || fingers.current.size >= 2) return;
		const pos = local(e);
		e.currentTarget.setPointerCapture(e.pointerId);
		fingers.current.set(e.pointerId, pos);
		const [a, b] = Array.from(fingers.current.values());
		if (b) {
			const pending = state.current;
			if (pending?.insertion && pending.dragged)
				onEdit(pending.insertion.before);
			state.current = {
				origin: midpoint(a, b),
				view,
				index: -1,
				points,
				spread: Math.max(distance(a, b), 0.005),
				dragged: true,
			};
			return;
		}
		const handle =
			e.target instanceof Element
				? e.target.closest<HTMLButtonElement>("[data-wr-edge]")
				: null;
		if (handle) {
			const edge = Number(handle.dataset.wrEdge);
			const next = insertCorner(points, edge);
			state.current = {
				origin: pos,
				view,
				index: edge + 1,
				points: next,
				insertion: { before: points, next },
				dragged: false,
			};
			return;
		}
		const rect = e.currentTarget.getBoundingClientRect();
		let index = -1,
			nearest = 19;
		points.forEach((p, i) => {
			const screen = viewPoint(floor, view, p);
			const d = Math.hypot(
				(pos.x - screen.x) * rect.width,
				(pos.y - screen.y) * rect.height,
			);
			if (d < nearest) {
				nearest = d;
				index = i;
			}
		});
		state.current = { origin: pos, view, index, points, dragged: false };
	}
	function move(e: React.PointerEvent<HTMLDivElement>) {
		const g = state.current;
		if (!g || !fingers.current.has(e.pointerId)) return;
		const pos = local(e);
		fingers.current.set(e.pointerId, pos);
		const [a, b] = Array.from(fingers.current.values());
		if (g.spread) {
			if (b)
				setView(
					camera(
						floor,
						g.view,
						g.origin,
						midpoint(a, b),
						distance(a, b) / g.spread,
					),
				);
			return;
		}
		if (!g.dragged && distance(pos, g.origin) < 0.013) return;
		if (g.index >= 0) {
			const old = g.points[g.index];
			const p = {
				x: clamp(
					old.x + ((pos.x - g.origin.x) * g.view.width) / floor.width,
					0,
					1,
				),
				y: clamp(
					old.y + ((pos.y - g.origin.y) * g.view.height) / floor.height,
					0,
					1,
				),
			};
			const next = g.points.map((v, i) => (i === g.index ? p : v));
			if (g.insertion) g.insertion.next = next;
			onEdit(next, g.dragged || g.insertion ? undefined : g.points);
		} else {
			setView(camera(floor, g.view, g.origin, pos, 1));
		}
		g.dragged = true;
	}
	function end(e: React.PointerEvent<HTMLDivElement>) {
		if (!fingers.current.delete(e.pointerId)) return;
		const g = state.current;
		if (g?.insertion) {
			if (e.type === "pointerup") onEdit(g.insertion.next, g.insertion.before);
			else if (g.dragged) onEdit(g.insertion.before);
		} else if (
			g &&
			!g.dragged &&
			g.index < 0 &&
			e.type === "pointerup" &&
			points.length < maxCorners
		) {
			const p = planPoint(floor, g.view, g.origin);
			if (p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)
				onEdit([...points, p], points);
		}
		state.current = null;
	}
	function zoom(factor: number) {
		setView((v) => camera(floor, v, center, center, factor));
	}
	return (
		<>
			<div className="wr-editor" ref={container}>
				<div
					role="application"
					aria-label="Zīmēt paveikto zonu"
					className="wr-canvas"
					onPointerDown={begin}
					onPointerMove={move}
					onPointerUp={end}
					onPointerCancel={end}
					onLostPointerCapture={end}
				>
					<Drawing
						floor={floor}
						planned={planned}
						assets={assets}
						outputWidth={width * Math.min(2, window.devicePixelRatio || 1)}
						done={done}
						points={points}
						view={view}
						invalid={invalid}
					/>
					{edgeHandles(floor, view, points, width).map(({ edge, position }) => (
						<button
							key={`edge-${edge}`}
							type="button"
							aria-label={`Pievienot stūri pie malas ${edge + 1}`}
							className="wr-midpoint"
							data-wr-edge={edge}
							style={{
								left: `${position.x * 100}%`,
								top: `${position.y * 100}%`,
								width: handleSize,
								height: handleSize,
							}}
							onClick={(event) => {
								if (event.detail === 0)
									onEdit(insertCorner(points, edge), points);
							}}
						>
							<Plus aria-hidden="true" />
						</button>
					))}
				</div>
				<div className="wr-zoom">
					<button type="button" aria-label="Tuvināt" onClick={() => zoom(1.6)}>
						<Plus />
					</button>
					<button
						type="button"
						aria-label="Tālināt"
						onClick={() => zoom(1 / 1.6)}
					>
						<Minus />
					</button>
					<button
						type="button"
						aria-label="Ietilpināt plānu"
						onClick={() =>
							setView(zoneFrame(floor, [], view.width / view.height))
						}
					>
						<Focus />
					</button>
				</div>
			</div>
			<div className="wr-tools">
				<button type="button" onClick={onUndo} disabled={!canUndo}>
					<Undo2 /> Atsaukt
				</button>
				<button
					type="button"
					onClick={() => onEdit([], points)}
					disabled={!points.length}
				>
					<Trash2 /> Sākt no jauna
				</button>
			</div>
		</>
	);
}
