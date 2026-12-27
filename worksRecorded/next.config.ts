import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { withWorkflow } from "workflow/next";

// const { PrismaPlugin } = require("@prisma/nextjs-monorepo-workaround-plugin");
// const withBundleAnalyzer = require("@next/bundle-analyzer")({
//
//
//   //comment this in for bundle analyzer---------------
//   enabled: process.env.ANALYZE === "true",
// });
// //------------------------------

const nextConfig: NextConfig = {
	serverExternalPackages: ["@napi-rs/canvas", "pdfjs-dist", "@embedpdf/pdfium"],
	outputFileTracingIncludes: {
		"/api/demo/bis": ["./public/demo/*.webp", "./public/demo/*.jpg"],
		"/api/demo/bis/warehouse": [
			"./public/demo/material-invoice-*.pdf",
			"./public/demo/ozolu-parauga-rekins.pdf",
			"./public/demo/ozolu-materialu-papildpiegade.pdf",
		],
		"/api/uploadthing": [
			"./node_modules/@embedpdf/pdfium/dist/pdfium.wasm",
			"./node_modules/pdfjs-dist/standard_fonts/**",
			"./node_modules/pdfjs-dist/cmaps/**",
			"./node_modules/pdfjs-dist/wasm/**",
			"./node_modules/@napi-rs/canvas-*/**/*.node",
		],
		"/api/sites/*/sbstomme/reports/client-weekly/pdf": [
			"./node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf",
			"./node_modules/pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf",
			"./public/sb-stomme-logo.png",
		],
		"/api/sites/*/sbstomme/reports/client-additional/export": [
			"./node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf",
			"./node_modules/pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf",
			"./public/sb-stomme-logo.png",
		],
		"/api/sites/*/sbstomme/deviations/*/export": [
			"./node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf",
			"./node_modules/pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf",
			"./public/sb-stomme-logo.png",
		],
		"/api/sites/*/visual/section-drawing": [
			"./assets/visual-sections/ar-701/*.png",
			"./assets/visual-sections/hipokratu-newcom-1-3/*.png",
			"./assets/visual-sections/hipokratu-upb-bp8/*.png",
			"./assets/visual-sections/raudas-16/*.png",
			"./assets/visual-sections/siguldas-24/*.png",
		],
		"/api/sites/*/visual/planning-share": [
			"./assets/visual-sections/ar-701/*.png",
			"./assets/visual-sections/hipokratu-newcom-1-3/*.png",
			"./assets/visual-sections/hipokratu-upb-bp8/*.png",
			"./assets/visual-sections/raudas-16/*.png",
			"./assets/visual-sections/siguldas-24/*.png",
		],
	},
	turbopack: {
		root: process.cwd(),
	},
	images: {
		qualities: [75, 90],
		remotePatterns: [
			{
				protocol: "https",
				hostname: "utfs.io",
				port: "",
			},
			{
				protocol: "https",
				hostname: "*.ufs.sh",
			},
			{
				protocol: "https",
				hostname: "ufs.sh",
			},
		],
	},

	typescript: {
		ignoreBuildErrors: true,
	},
};

//   webpack: (config, { isServer }) => {
//     if (isServer) {
//       config.plugins.push(new PrismaPlugin());
//     }
//     return config;
//   },
// };

//comment this in for bundle analyzer
// export default withBundleAnalyzer(nextConfig);

//------------------------------

//Comment this in for production
const withNextIntl = createNextIntlPlugin();
export default withWorkflow(withNextIntl(nextConfig));
