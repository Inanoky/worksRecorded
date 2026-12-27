import Image from "next/image";

export function SbStommeSuiteLogo({ sidebar = false }: { sidebar?: boolean }) {
	return (
		<span className="flex items-center gap-2.5 font-sans">
			{!sidebar && (
				<span className="hidden border-r border-border pr-3 text-2xl font-semibold tracking-tight xl:inline">
					Works
					<span className="text-[#54595f] dark:text-primary">Recorded</span>
				</span>
			)}
			<Image
				src="/sb-stomme-logo.png"
				alt="SB STOMME AB"
				width={1086}
				height={924}
				sizes="(min-width: 640px) 52px, 47px"
				className="h-10 w-auto rounded-sm sm:h-11"
				priority
			/>
			{sidebar ? (
				<span className="text-base font-bold tracking-tight">SB STOMME</span>
			) : (
				<span className="hidden w-min text-[10px] font-medium uppercase leading-tight tracking-[0.14em] text-muted-foreground sm:inline">
					business suite
				</span>
			)}
		</span>
	);
}
