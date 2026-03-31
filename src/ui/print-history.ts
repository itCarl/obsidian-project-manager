import { App } from "obsidian";
import type { ProjectManagerSettings } from "../settings";
import { findProjectDashboard, parseKanbanBoard, type PrintEvent } from "../kanban";

export async function processPrintHistory(
	source: string,
	el: HTMLElement,
	settings: ProjectManagerSettings,
	app: App,
	sourcePath: string
) {
	el.addClass("pm-block");
	const loading = el.createDiv({ cls: "pm-loading", text: "Loading print history..." });

	try {
		const dashboard = findProjectDashboard(app, sourcePath);
		if (!dashboard) {
			loading.remove();
			el.createDiv({ cls: "pm-empty", text: "No Kanban dashboard found." });
			return;
		}

		const cards = await parseKanbanBoard(app, dashboard);

		// Collect all print events
		const events: PrintEvent[] = [];
		for (const card of cards) {
			events.push(...card.prints);
		}

		if (!events.length) {
			loading.remove();
			el.createDiv({ cls: "pm-empty", text: "No completed prints with dates found." });
			return;
		}

		// Sort by date descending (newest first)
		events.sort((a, b) => b.date.localeCompare(a.date));

		// Group by date
		const byDate = new Map<string, PrintEvent[]>();
		for (const e of events) {
			const list = byDate.get(e.date) ?? [];
			list.push(e);
			byDate.set(e.date, list);
		}

		loading.remove();

		// Stats header
		const statsBar = el.createDiv({ cls: "pm-history-stats" });
		statsBar.createSpan({ text: `${events.length} prints completed` });

		const firstDate = events[events.length - 1].date;
		const lastDate = events[0].date;
		if (firstDate !== lastDate) {
			statsBar.createSpan({ text: ` · ${firstDate} — ${lastDate}` });
		}

		// Timeline
		const timeline = el.createDiv({ cls: "pm-history-timeline" });

		for (const [date, prints] of byDate) {
			const dayRow = timeline.createDiv({ cls: "pm-history-day" });

			const dateLabel = dayRow.createDiv({ cls: "pm-history-date" });
			dateLabel.setText(formatDateLabel(date));

			const entries = dayRow.createDiv({ cls: "pm-history-entries" });
			for (const p of prints) {
				const entry = entries.createDiv({ cls: "pm-history-entry" });
				const dot = entry.createSpan({ cls: "pm-history-dot" });
				if (p.type === "iteration") dot.addClass("pm-history-dot-iteration");
				entry.createSpan({ cls: "pm-history-part", text: p.partName });
				if (p.label) {
					entry.createSpan({ cls: "pm-history-label", text: p.label });
				}
			}
		}
	} catch (err) {
		loading.remove();
		const msg = err instanceof Error ? err.message : "Unknown error";
		el.createDiv({ cls: "pm-error", text: `Error loading print history: ${msg}` });
	}
}

function formatDateLabel(iso: string): string {
	const date = new Date(iso + "T00:00:00");
	const now = new Date();
	const diff = Math.floor((now.getTime() - date.getTime()) / 86400000);

	if (diff === 0) return "Today";
	if (diff === 1) return "Yesterday";
	if (diff < 7) return `${diff} days ago`;

	return date.toLocaleDateString(undefined, {
		weekday: "short",
		month: "short",
		day: "numeric",
	});
}
