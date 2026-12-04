//C:\Users\user\MainProjects\Buvconsult-deploy\buvconsult\app\layout.tsx
import "@/app/globals.css";

import HeaderDesktop from "@/components/landing/HeaderDesktop";
import HeaderMobile from "@/components/landing/HeaderMobile";
import LandingFooter from "@/components/landing/LandingFooter";

export default function LandingLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<div className="landing-tactile overflow-x-hidden antialiased">
			<div className="landing-page-header">
				<div className="md:hidden">
					<HeaderMobile />
				</div>
				<div className="hidden md:block">
					<HeaderDesktop />
				</div>
			</div>
			{children}
			<LandingFooter />
		</div>
	);
}
