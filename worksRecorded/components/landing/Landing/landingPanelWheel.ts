export function bindLandingPanelWheel(main: HTMLElement) {
	const landing = main.parentElement;
	const header = landing?.querySelector(":scope > .landing-page-header");
	if (!landing || !header) return;

	const panels = Array.from(
		landing.querySelectorAll(
			":scope > .landing-panels > section, :scope > footer",
		),
	);
	const scrollRoot = document.documentElement;
	let lastWheelTime = -Infinity;
	let advancing = false;

	const onWheel = (event: WheelEvent) => {
		if (
			event.defaultPrevented ||
			!event.cancelable ||
			event.ctrlKey ||
			event.shiftKey ||
			Math.abs(event.deltaY) <= Math.abs(event.deltaX) ||
			getComputedStyle(scrollRoot).scrollSnapType !== "y mandatory"
		) {
			return;
		}

		const sameGesture = event.timeStamp - lastWheelTime < 180;
		lastWheelTime = event.timeStamp;
		if (advancing && sameGesture) {
			event.preventDefault();
			return;
		}
		advancing = false;

		const headerBottom = header.getBoundingClientRect().bottom;
		const viewportBottom = scrollRoot.clientHeight;
		const viewportCenter = (headerBottom + viewportBottom) / 2;
		const direction = Math.sign(event.deltaY);

		const currentIndex = panels.findIndex((panel) => {
			const { top, bottom } = panel.getBoundingClientRect();
			return top <= viewportCenter && bottom > viewportCenter;
		});
		const current = panels[currentIndex];
		const next = panels[currentIndex + direction];
		if (!current || !next) return;

		const { top, bottom } = current.getBoundingClientRect();
		const atPanelEdge =
			direction > 0 ? bottom <= viewportBottom + 2 : top >= headerBottom - 2;
		if (!atPanelEdge) return;

		event.preventDefault();
		advancing = true;
		next.scrollIntoView({ block: "start", behavior: "smooth" });
	};

	landing.addEventListener("wheel", onWheel, { passive: false });
	return () => landing.removeEventListener("wheel", onWheel);
}
