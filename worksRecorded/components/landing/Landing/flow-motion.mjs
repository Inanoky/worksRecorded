/** @param {HTMLElement} map */
export function mountFlowDiagram(map) {
	const svg = map.querySelector("svg.wr-wires");
	const lines = svg.querySelector(".wr-wire-lines");
	const particles = svg.querySelector(".wr-particles");
	const hub = map.querySelector(".wr-hub");
	const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
	const mobile = matchMedia("(max-width: 880px)");
	const ns = "http://www.w3.org/2000/svg";
	const duration = 4600;
	let routes = [];
	let frame = 0;
	let startTime;
	let visible = false;
	let finished = false;
	let disposed = false;

	function curve(start, end, { vertical = false, bend = 0.5 } = {}) {
		if (vertical) {
			const m = (start.y + end.y) / 2;
			return `M${start.x} ${start.y} C${start.x} ${m} ${end.x} ${m} ${end.x} ${end.y}`;
		}
		const handle = (end.x - start.x) * bend;
		return `M${start.x} ${start.y} C${start.x + handle} ${start.y} ${end.x - handle} ${end.y} ${end.x} ${end.y}`;
	}
	function addRoute(d, outgoing, index) {
		const path = document.createElementNS(ns, "path");
		path.setAttribute("d", d);
		path.setAttribute("class", `wr-wire${outgoing ? " is-out" : ""}`);
		lines.append(path);
		const dot = document.createElementNS(ns, "circle");
		dot.setAttribute("r", "2.5");
		dot.setAttribute("class", "wr-particle");
		particles.append(dot);
		routes.push({
			path,
			dot,
			length: path.getTotalLength(),
			offset: index * 0.21 + (outgoing ? 0.9 : 0),
		});
	}
	function draw() {
		const bounds = map.getBoundingClientRect();
		const h = hub.getBoundingClientRect();
		if (!bounds.width || !bounds.height) return;
		svg.setAttribute("viewBox", `0 0 ${bounds.width} ${bounds.height}`);
		lines.replaceChildren();
		particles.replaceChildren();
		routes = [];
		if (mobile.matches) {
			const source = map.querySelector(".wr-sources").getBoundingClientRect();
			const result = map.querySelector(".wr-results").getBoundingClientRect();
			const center = bounds.width / 2;
			addRoute(
				curve(
					{ x: center, y: source.bottom - bounds.top + 4 },
					{ x: center, y: h.top - bounds.top },
					{ vertical: true },
				),
				false,
				0,
			);
			addRoute(
				curve(
					{ x: center, y: h.bottom - bounds.top },
					{ x: center, y: result.top - bounds.top - 4 },
					{ vertical: true },
				),
				true,
				1,
			);
		} else {
			const label = map
				.querySelector(".wr-source .wr-title-4")
				.getBoundingClientRect();
			addRoute(
				curve(
					{
						x: label.right - bounds.left + 16,
						y: label.top + label.height / 2 - bounds.top,
					},
					{ x: h.left - bounds.left, y: h.top + h.height / 2 - bounds.top },
				),
				false,
				0,
			);
			const outputs = [...map.querySelectorAll(".wr-output")];
			const outputPortInset = 24;
			const outputPortSpan = h.height - outputPortInset * 2;
			outputs.forEach((element, index) => {
				const row = element.getBoundingClientRect();
				addRoute(
					curve(
						{
							x: h.right - bounds.left,
							y:
								h.top -
								bounds.top +
								outputPortInset +
								(index * outputPortSpan) / (outputs.length - 1),
						},
						{
							x: row.left - bounds.left - 8,
							y: row.top + row.height / 2 - bounds.top,
						},
						{ bend: 0.34 },
					),
					true,
					index,
				);
			});
		}
	}
	function stopMotion() {
		cancelAnimationFrame(frame);
		frame = 0;
		startTime = undefined;
		routes.forEach(({ dot }) => {
			dot.style.opacity = "0";
		});
	}

	function tick(now) {
		startTime ??= now;
		const elapsed = now - startTime;
		if (elapsed >= duration) {
			finished = true;
			stopMotion();
			return;
		}

		for (const route of routes) {
			const t = ((elapsed / 1000 + route.offset) % 4.8) / 4.8;
			const progress = 1 - (1 - t) ** 2.4;
			const point = route.path.getPointAtLength(progress * route.length);
			route.dot.setAttribute("transform", `translate(${point.x} ${point.y})`);
			route.dot.style.opacity = String(
				Math.min(1, t * 12, (1 - t) * 7, (duration - elapsed) / 300) * 0.95,
			);
		}
		frame = requestAnimationFrame(tick);
	}

	function syncMotion() {
		if (disposed) return;
		if (reducedMotion.matches || !visible || document.hidden) {
			if (frame) stopMotion();
			return;
		}
		if (!finished && !frame) frame = requestAnimationFrame(tick);
	}

	function redraw() {
		if (!disposed) draw();
	}

	const resizeObserver = new ResizeObserver(redraw);
	resizeObserver.observe(map);
	const visibilityObserver = new IntersectionObserver(
		([entry]) => {
			const viewportHeight = entry.rootBounds?.height ?? window.innerHeight;
			const viewableHeight = Math.min(
				entry.boundingClientRect.height,
				viewportHeight,
			);
			visible =
				entry.isIntersecting &&
				entry.intersectionRect.height >= viewableHeight / 3;
			if (!entry.isIntersecting) finished = false;
			syncMotion();
		},
		{ threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5] },
	);
	visibilityObserver.observe(map);

	document.addEventListener("visibilitychange", syncMotion);
	reducedMotion.addEventListener("change", syncMotion);
	mobile.addEventListener("change", redraw);
	document.fonts.ready.then(redraw);
	redraw();

	return {
		redraw,
		destroy() {
			disposed = true;
			stopMotion();
			resizeObserver.disconnect();
			visibilityObserver.disconnect();
			document.removeEventListener("visibilitychange", syncMotion);
			reducedMotion.removeEventListener("change", syncMotion);
			mobile.removeEventListener("change", redraw);
			lines.replaceChildren();
			particles.replaceChildren();
		},
	};
}
