import { Reply, X } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { addOfferComment, useProjectDetails } from "./project";

const dateTime = new Intl.DateTimeFormat("lv-LV", {
	timeZone: "Europe/Riga",
	dateStyle: "short",
	timeStyle: "short",
});

export function OfferConversation() {
	const { comments, team } = useProjectDetails();
	const [authorId, setAuthorId] = useState("");
	const [text, setText] = useState("");
	const [error, setError] = useState("");
	const [replyId, setReplyId] = useState<string>();
	const input = useRef<HTMLTextAreaElement>(null);
	const list = useRef<HTMLOListElement>(null);
	const selected = team.find((person) => person.id === authorId) ?? team[0];
	const byId = new Map(comments.map((c) => [c.id, c]));
	const reply = replyId ? byId.get(replyId) : null;
	return (
		<div className="space-y-4 border-t pt-4 text-sm">
			<h3 className="font-semibold">Komentāri ({comments.length})</h3>
			<ol
				className="max-h-80 space-y-4 overflow-auto pr-2"
				ref={list}
				aria-live="polite"
			>
				{comments.map((comment) => {
					const source = comment.replyTo ? byId.get(comment.replyTo) : null;
					return (
						<li key={comment.id} className="flex items-start gap-3">
							<span
								aria-hidden="true"
								className="flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-medium text-emerald-800"
							>
								{comment.author
									.split(" ")
									.slice(0, 2)
									.map((p) => p[0])
									.join("")}
							</span>
							<div className="min-w-0 flex-1">
								<div className="flex flex-wrap items-center gap-x-3">
									<strong className="font-medium">{comment.author}</strong>
									<time
										className="text-xs text-muted-foreground"
										dateTime={comment.created}
									>
										{dateTime.format(new Date(comment.created))}
									</time>
									<button
										type="button"
										className="ml-auto flex items-center gap-1 text-xs text-emerald-700 hover:underline dark:text-emerald-300"
										onClick={() => {
											setReplyId(comment.id);
											input.current?.focus();
										}}
									>
										<Reply className="size-3" />
										Atbildēt
									</button>
								</div>
								{source && (
									<blockquote className="mt-2 truncate border-l-2 border-emerald-600 bg-muted/50 px-2 py-1 text-xs text-muted-foreground">
										{source.author} · {source.text}
									</blockquote>
								)}
								<p className="mt-1 whitespace-pre-wrap break-words">
									{comment.text}
								</p>
							</div>
						</li>
					);
				})}
			</ol>
			<form
				className="grid gap-2"
				onSubmit={(event) => {
					event.preventDefault();
					try {
						addOfferComment(selected?.id ?? "", text, reply?.id);
						setError("");
						setText("");
						setReplyId(undefined);
						requestAnimationFrame(() => {
							if (list.current)
								list.current.scrollTop = list.current.scrollHeight;
						});
					} catch (issue) {
						setError(
							issue instanceof Error && !(issue instanceof DOMException)
								? issue.message
								: "Neizdevās saglabāt komentāru.",
						);
					}
				}}
			>
				{reply && (
					<div className="flex min-w-0 items-center justify-between gap-2 rounded-md bg-muted px-3 py-1 text-xs">
						<span className="truncate">
							Atbilde {reply.author} · {reply.text}
						</span>
						<Button
							variant="ghost"
							size="icon"
							aria-label="Atcelt atbildi"
							type="button"
							onClick={() => setReplyId(undefined)}
						>
							<X />
						</Button>
					</div>
				)}
				<Textarea
					ref={input}
					aria-label="Jauns komentārs"
					value={text}
					onChange={(event) => setText(event.target.value)}
					placeholder="Rakstiet komentāru par piedāvājumu…"
					className="min-h-20"
					required
					maxLength={3000}
				/>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<label className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
						Autors
						<select
							value={selected?.id ?? ""}
							onChange={(event) => setAuthorId(event.target.value)}
							className="h-9 min-w-0 rounded-md border bg-background px-2 text-sm text-foreground"
							required
						>
							{team.map((person) => (
								<option key={person.id} value={person.id}>
									{person.name}
								</option>
							))}
						</select>
					</label>
					<Button size="sm" type="submit" disabled={!selected || !text.trim()}>
						{reply ? "Pievienot atbildi" : "Pievienot komentāru"}
					</Button>
				</div>
				{!selected && <p>Pievienojiet dalībnieku sadaļā Komanda.</p>}
				{error && (
					<p role="alert" className="text-destructive">
						{error}
					</p>
				)}
			</form>
		</div>
	);
}
