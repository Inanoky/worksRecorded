const { createDefaultPreset } = require("ts-jest");

const tsJestTransformCfg = createDefaultPreset({
	tsconfig: "tsconfig.jest.json",
}).transform;

/** @type {import("jest").Config} **/
module.exports = {
	testEnvironment: "jsdom",
	transform: {
		...tsJestTransformCfg,
	},
	setupFilesAfterEnv: ["./jest.setup.ts"],
	testPathIgnorePatterns: [
		"/node_modules/",
		"<rootDir>/test/e2e/.*\\.spec\\.ts$",
		"<rootDir>/test/meta-image-.*\\.test\\.ts$",
	],

	moduleNameMapper: {
		"^server-only$":
			"<rootDir>/node_modules/next/dist/compiled/server-only/empty.js",
		// 👇 match SVGs FIRST so alias doesn't short-circuit
		"^.+\\.svg$": "<rootDir>/__mocks__/svgMock.ts",
		// keep other static assets
		"\\.(png|jpe?g|gif|webp|avif|ico|bmp)$": "<rootDir>/__mocks__/fileMock.js",
		"\\.(css|scss|sass)$": "<rootDir>/__mocks__/styleMock.js",
		// 👇 alias AFTER the svg rule
		"^@/(.*)$": "<rootDir>/$1",
	},
};
