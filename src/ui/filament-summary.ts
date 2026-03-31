import { App, TFile } from "obsidian";
import { type SpoolmanClient, type SpoolmanSpool, getSpoolPrice } from "../spoolman";
import type { ProjectManagerSettings } from "../settings";
import { findProjectDashboard, parseKanbanBoard, getPartPrintedCount } from "../kanban";
import { parseBudgetConfig } from "./parts-block";
import { formatWeight, percentage } from "./format";

function formatPrice(value: number, currency: string): string {
	return `${value.toFixed(2)} ${currency}`;
}

function pricePerGram(spool: SpoolmanSpool): number {
	const price = getSpoolPrice(spool);
	if (!price) return 0;
	const total = spool.initial_weight ?? spool.filament.weight ?? 1000;
	return total > 0 ? price / total : 0;
}

interface SpoolSummary {
	spool: SpoolmanSpool;
	parts: { name: string; count: number; weight: number; spool: number }[];
	totalNeeded: number;
	totalPrinted: number;
	remaining: number;
	enough: boolean;
	cost: number;
}

export async function processFilamentSummary(
	source: string,
	el: HTMLElement,
	spoolman: SpoolmanClient,
	settings: ProjectManagerSettings,
	app: App,
	sourcePath: string
) {
	el.addClass("pm-block");
	const loading = el.createDiv({ cls: "pm-loading", text: "Loading filament overview..." });

	try {
		const file = app.vault.getAbstractFileByPath(sourcePath);
		if (!(file instanceof TFile)) {
			loading.remove();
			el.createDiv({ cls: "pm-error", text: "Could not read current note." });
			return;
		}

		const noteContent = await app.vault.read(file);

		// Extract all pm-parts code block contents
		const blockRegex = /```pm-parts\n([\s\S]*?)```/g;
		const allParts: { name: string; count: number; weight: number; spool: number }[] = [];
		let match;
		while ((match = blockRegex.exec(noteContent)) !== null) {
			const config = parseBudgetConfig(match[1]);
			allParts.push(...config.parts);
		}

		if (!allParts.length) {
			loading.remove();
			el.createDiv({ cls: "pm-empty", text: "No pm-parts blocks found on this page." });
			return;
		}

		// Group by spool ID
		const bySpoolId = new Map<number, typeof allParts>();
		for (const part of allParts) {
			const list = bySpoolId.get(part.spool) ?? [];
			list.push(part);
			bySpoolId.set(part.spool, list);
		}

		// Fetch all spools
		const spoolIds = [...bySpoolId.keys()].filter((id) => id > 0);
		const spools = new Map<number, SpoolmanSpool>();
		const offlineSpools: number[] = [];
		await Promise.all(
			spoolIds.map(async (id) => {
				try {
					spools.set(id, await spoolman.getSpool(id));
				} catch {
					offlineSpools.push(id);
				}
			})
		);

		// Resolve kanban data
		const dashboard = findProjectDashboard(app, sourcePath);
		const kanbanCards = dashboard ? await parseKanbanBoard(app, dashboard) : [];

		loading.remove();

		if (offlineSpools.length > 0) {
			el.createDiv({
				cls: "pm-offline-banner",
				text: `\u26A0 Spoolman offline — spool${offlineSpools.length > 1 ? "s" : ""} ${offlineSpools.join(", ")} unavailable`,
			});
		}

		// Calculate per-spool summaries
		const summaries: SpoolSummary[] = [];

		for (const [spoolId, parts] of bySpoolId) {
			const spool = spools.get(spoolId);
			if (!spool) continue;

			const totalNeeded = parts.reduce((s, p) => s + p.count * p.weight, 0);
			const totalPrinted = parts.reduce((s, p) => {
				const printed = dashboard
					? Math.min(getPartPrintedCount(kanbanCards, p.name, settings.kanbanDoneColumn), p.count)
					: 0;
				return s + printed * p.weight;
			}, 0);
			const remaining = totalNeeded - totalPrinted;
			const enough = (spool.remaining_weight ?? 0) >= remaining;
			const cost = remaining * pricePerGram(spool);

			summaries.push({ spool, parts, totalNeeded, totalPrinted, remaining, enough, cost });
		}

		// Render spool cards
		const grid = el.createDiv({ cls: "pm-overview-grid" });

		for (const s of summaries) {
			const available = s.spool.remaining_weight ?? 0;
			const total = s.spool.initial_weight ?? s.spool.filament.weight ?? 1000;
			const pct = percentage(available, total);
			const ppg = pricePerGram(s.spool);

			const card = grid.createDiv({ cls: "pm-overview-card" });

			// Card color accent
			if (s.spool.filament.color_hex) {
				card.style.borderLeftColor = `#${s.spool.filament.color_hex}`;
			}

			// Header
			const header = card.createDiv({ cls: "pm-overview-card-header" });
			const dot = header.createSpan({ cls: "pm-spool-color-dot" });
			if (s.spool.filament.color_hex) {
				dot.style.backgroundColor = `#${s.spool.filament.color_hex}`;
			}
			const name = s.spool.filament.name || `Spool #${s.spool.id}`;
			header.createSpan({ cls: "pm-overview-card-title", text: name });
			if (s.spool.filament.material) {
				header.createSpan({ cls: "pm-overview-card-vendor", text: s.spool.filament.material });
			}

			// Progress bar with "still to print" overlay
			const barWrap = card.createDiv({ cls: "pm-parts-spool-bar" });
			const barTrack = barWrap.createDiv({ cls: "pm-progress pm-progress-layered" });

			const afterPrint = Math.max(0, available - s.remaining);
			const afterPct = percentage(afterPrint, total);
			const usePct = percentage(Math.min(s.remaining, available), total);

			// Bottom layer: full spool remaining (faded)
			const barTotal = barTrack.createDiv({ cls: "pm-progress-fill pm-progress-use" });
			barTotal.style.width = `${pct}%`;

			// Top layer: what will remain after printing (solid)
			const barKeep = barTrack.createDiv({ cls: "pm-progress-fill pm-progress-keep" });
			barKeep.style.width = `${afterPct}%`;
			if (afterPct > 20) barKeep.addClass("pm-progress-green");
			else if (afterPct > 5) barKeep.addClass("pm-progress-yellow");
			else barKeep.addClass("pm-progress-red");

			barWrap.createDiv({
				cls: "pm-parts-spool-label",
				text: `${formatWeight(afterPrint)} / ${formatWeight(Math.min(s.remaining, available))} / ${formatWeight(available)}`,
				attr: { title: "will remain / will be used / total on roll" },
			});

			// Stats rows
			const stats = card.createDiv({ cls: "pm-overview-stats" });
			const addStat = (container: HTMLElement, label: string, value: string, title?: string) => {
				const row = container.createDiv({ cls: "pm-overview-stat-row" });
				if (title) row.setAttribute("title", title);
				row.createSpan({ cls: "pm-overview-stat-label", text: label });
				row.createSpan({ cls: "pm-overview-stat-value", text: value });
			};

			addStat(stats, "Planned", formatWeight(s.totalNeeded), "Total weight of all parts for this spool");
			addStat(stats, "Price/g", getSpoolPrice(s.spool) ? `${ppg.toFixed(3)} ${settings.currency}` : "—", "Cost per gram based on spool price");
			addStat(stats, "Est. cost", getSpoolPrice(s.spool) ? formatPrice(s.cost, settings.currency) : "—", `Estimated cost for remaining ${formatWeight(s.remaining)} to print`);

			// Remaining — always pinned to bottom
			const footer = card.createDiv({ cls: "pm-overview-card-footer" });
			addStat(footer, "Still to print", formatWeight(s.remaining), "Filament weight still needed for unprinted parts");

			// Verdict
			const verdict = card.createDiv({ cls: "pm-verdict-subtle" });
			if (s.enough) {
				verdict.addClass("pm-verdict-ok-subtle");
				verdict.setText(`${formatWeight(available - s.remaining)} will remain`);
			} else {
				verdict.addClass("pm-verdict-warn-subtle");
				verdict.setText(`${formatWeight(s.remaining - available)} short`);
			}
		}

		// Total summary (only if multiple spools)
		if (summaries.length > 1) {
			const totalWeight = summaries.reduce((s, c) => s + c.totalNeeded, 0);
			const totalPrinted = summaries.reduce((s, c) => s + c.totalPrinted, 0);
			const totalRemaining = summaries.reduce((s, c) => s + c.remaining, 0);
			const totalCost = summaries.reduce((s, c) => s + c.cost, 0);
			const allEnough = summaries.every((s) => s.enough);

			const totalCard = el.createDiv({ cls: "pm-overview-total" });
			totalCard.createDiv({ cls: "pm-overview-total-title", text: "Total" });

			const progressPct = totalWeight > 0 ? Math.round((totalPrinted / totalWeight) * 100) : 0;

			const stats = totalCard.createDiv({ cls: "pm-overview-total-stats" });
			stats.createSpan({ text: `${progressPct}% printed` });
			stats.createSpan({ text: `Planned: ${formatWeight(totalWeight)}` });
			stats.createSpan({ text: `Remaining: ${formatWeight(totalRemaining)}` });
			if (totalCost > 0) {
				stats.createSpan({ text: `Est. cost: ${formatPrice(totalCost, settings.currency)}` });
			}

			const verdict = totalCard.createDiv({ cls: "pm-verdict-subtle" });
			if (allEnough) {
				verdict.addClass("pm-verdict-ok-subtle");
				verdict.setText("All spools have enough filament");
			} else {
				const short = summaries.filter((s) => !s.enough);
				verdict.addClass("pm-verdict-warn-subtle");
				verdict.setText(`${short.length} spool${short.length > 1 ? "s" : ""} running short`);
			}
		}
	} catch (err) {
		loading.remove();
		const msg = err instanceof Error ? err.message : "Unknown error";
		el.createDiv({ cls: "pm-error", text: `Error loading filament overview: ${msg}` });
	}
}
