"use client";

import { useLayoutEffect } from "react";

export function SbStommeSuiteTheme() {
	useLayoutEffect(() => {
		document.documentElement.dataset.sbStommeSuite = "true";
		return () => {
			delete document.documentElement.dataset.sbStommeSuite;
		};
	}, []);
	return null;
}
