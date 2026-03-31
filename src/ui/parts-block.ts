import { App, Notice } from "obsidian";
import type { SpoolmanClient } from "../spoolman";
import type { SpoolmanSpool } from "../spoolman";
import type { ProjectManagerSettings } from "../settings";
import {
	addCardToKanban,
	addSubTaskToCard,
	findProjectDashboard,
	parseKanbanBoard,
	getPartPrintedCount,
	getPartIterationCount,
	getPartVersion,
	getNextIterationLabel,
	type KanbanCardState,
} from "../kanban";
import { formatWeight, formatDuration } from "./format";
import { renderSpoolChip } from "./spool-chip";
import { showSpoolPopup } from "./hover-popup";

export function parseTimeToMinutes(val: string): number {
	let total = 0;
	let matched = false;
	const re = /(\d+(?:\.\d+)?)\s*(w|d|h|m)/gi;
	let match;
	while ((match = re.exec(val)) !== null) {
		matched = true;
		const n = parseFloat(match[1]);
		switch (match[2].toLowerCase()) {
			case "w": total += n * 7 * 24 * 60; break;
			case "d": total += n * 24 * 60; break;
			case "h": total += n * 60; break;
			case "m": total += n; break;
		}
	}
	if (matched) return total;
	// Bare number = minutes
	return parseFloat(val) || 0;
}

interface BudgetPart {
	name: string;
	count: number;
	weight: number;
	spool: number;
	time: number;
	printed: number;
	iterationCount: number;
	version: number;
}

export interface BudgetConfig {
	block: string;
	parts: { name: string; count: number; weight: number; spool: number; time: number }[];
}

export function parseBudgetConfig(source: string): BudgetConfig {
	const config: BudgetConfig = { block: "", parts: [] };
	let currentPart: { name?: string; count?: number; weight?: number; spool?: number; time?: number } | null = null;
	const lines = source.split("\n");

	for (const line of lines) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith("#")) continue;

		if (trimmed.startsWith("- name:")) {
			if (currentPart?.name) {
				config.parts.push({
					name: currentPart.name,
					count: currentPart.count ?? 1,
					weight: currentPart.weight ?? 0,
					spool: currentPart.spool ?? 0,
					time: currentPart.time ?? 0,
				});
			}
			currentPart = { name: trimmed.slice(7).trim() };
			continue;
		}

		if (currentPart && (line.startsWith("    ") || line.startsWith("\t"))) {
			const match = trimmed.match(/^(\w+):\s*(.+)/);
			if (match) {
				const key = match[1].toLowerCase();
				const val = match[2].trim();
				if (key === "count") currentPart.count = parseInt(val) || 1;
				if (key === "weight") currentPart.weight = parseFloat(val) || 0;
				if (key === "spool") currentPart.spool = parseInt(val) || 0;
				if (key === "time") currentPart.time = parseTimeToMinutes(val);
				if (key === "name") currentPart.name = val;
			}
			continue;
		}

		if (currentPart?.name) {
			config.parts.push({
				name: currentPart.name,
				count: currentPart.count ?? 1,
				weight: currentPart.weight ?? 0,
				spool: currentPart.spool ?? 0,
				time: currentPart.time ?? 0,
			});
			currentPart = null;
		}

		const colonIdx = trimmed.indexOf(":");
		if (colonIdx === -1) continue;
		const key = trimmed.slice(0, colonIdx).trim().toLowerCase();
		const val = trimmed.slice(colonIdx + 1).trim();

		if (key === "block") config.block = val;
	}

	if (currentPart?.name) {
		config.parts.push({
			name: currentPart.name,
			count: currentPart.count ?? 1,
			weight: currentPart.weight ?? 0,
			spool: currentPart.spool ?? 0,
			time: currentPart.time ?? 0,
		});
	}

	return config;
}

function renderBudgetTable(
	container: HTMLElement,
	data: { parts: BudgetPart[]; block: string; spools: Map<number, SpoolmanSpool> },
	settings: ProjectManagerSettings,
	spoolmanUrl: string,
	app: App,
	sourcePath: string,
	dashboard: import("obsidian").TFile | null,
	kanbanCards: KanbanCardState[]
) {
	const { parts, spools } = data;
	// Parts table
	const hasKanban = !!dashboard;
	const hasTime = parts.some((p) => p.time > 0);
	const columns = ["Part", "Progress"];
	if (hasKanban) columns.push("Version");
	columns.push("Est. Weight");
	if (hasTime) columns.push("Print Time");
	columns.push("Filament");
	if (hasKanban) columns.push("");

	const table = container.createEl("table", { cls: "pm-table" });
	const headRow = table.createEl("thead").createEl("tr");
	for (const col of columns) {
		headRow.createEl("th", { text: col });
	}

	const tbody = table.createEl("tbody");
	for (const part of parts) {
		const row = tbody.createEl("tr");
		const nameCell = row.createEl("td", { cls: "pm-filename" });
		const mdLink = part.name.match(/^\[(.+?)\]\((.+?)\)$/);
		if (mdLink) {
			nameCell.createEl("a", { text: mdLink[1], href: mdLink[2], cls: "external-link" });
		} else {
			nameCell.setText(part.name);
		}
		const progressCell = row.createEl("td", { cls: "pm-progress-cell" });
		const printed = Math.min(part.printed, part.count);
		if (printed >= part.count) {
			progressCell.createSpan({ cls: "pm-status-ok", text: `${printed}/${part.count} \u2713` });
		} else if (printed > 0) {
			progressCell.createSpan({ cls: "pm-status-partial", text: `${printed}/${part.count}` });
		} else {
			progressCell.createSpan({ cls: "pm-status-pending", text: `0/${part.count}` });
		}
		if (part.count > 1) {
			const pct = (printed / part.count) * 100;
			const miniBar = progressCell.createDiv({ cls: "pm-progress pm-mini-progress" });
			const fill = miniBar.createDiv({ cls: "pm-progress-fill" });
			fill.style.width = `${pct}%`;
			if (printed >= part.count) fill.addClass("pm-progress-green");
			else if (printed > 0) fill.addClass("pm-progress-yellow");
			else fill.addClass("pm-progress-red");
		}

		// Version + reprint/iteration badge
		if (hasKanban) {
			const versionCell = row.createEl("td", { cls: "pm-version-cell" });
			const displayName = mdLink ? mdLink[1] : part.name;
			const onBoard = kanbanCards.some(
				(c) => c.name.toLowerCase() === displayName.toLowerCase()
			);
			if (onBoard) {
				versionCell.createSpan({ cls: "pm-version-label", text: `v${part.version}` });
				if (part.iterationCount > 0) {
					versionCell.createSpan({ cls: "pm-iteration-badge", text: `${part.iterationCount}× 🔼` });
				}
			}
		}

		row.createEl("td", { text: formatWeight(part.weight) });

		// Print time column
		if (hasTime) {
			if (part.time > 0) {
				row.createEl("td", { text: formatDuration(part.time) });
			} else {
				row.createEl("td", { text: "—" });
			}
		}

		// Filament column — spool chip with hover popup
		const filCell = row.createEl("td");
		const spool = spools.get(part.spool);
		if (spool) {
			const chip = filCell.createSpan();
			renderSpoolChip(chip, spool);
			chip.addEventListener("mouseenter", (e) => {
				showSpoolPopup(spool, e, chip, spoolmanUrl);
			});
		} else if (part.spool) {
			filCell.setText(`spool:${part.spool}`);
		}

		// Kanban action buttons
		if (hasKanban) {
			const actionCell = row.createEl("td", { cls: "pm-action-cell" });
			const displayName = mdLink ? mdLink[1] : part.name;
			const onBoard = kanbanCards.some((c) => c.name.toLowerCase() === displayName.toLowerCase());

			if (onBoard) {
				// Part is on board: show iteration button
				const iterBtn = actionCell.createEl("button", {
					cls: "pm-kanban-add-btn pm-iteration-btn",
					attr: { "aria-label": `Iteration ${displayName}`, title: "Iteration (Designänderung)" },
					text: "🔼",
				});
				iterBtn.addEventListener("click", async () => {
					try {
						const freshCards = await parseKanbanBoard(app, dashboard!);
						const label = getNextIterationLabel(freshCards, displayName);
						const newVersion = getPartVersion(freshCards, displayName) + 1;
						await addSubTaskToCard(app, dashboard!.path, displayName, label);
						new Notice(`🔼 "${displayName}" → v${newVersion}`);
					} catch (err) {
						const msg = err instanceof Error ? err.message : "Unknown error";
						new Notice(`Error: ${msg}`);
					}
				});
			} else {
				// Part NOT on board: show "+" button
				const btn = actionCell.createEl("button", {
					cls: "pm-kanban-add-btn",
					attr: { "aria-label": `Add ${displayName} to print queue` },
					text: "+",
				});
				btn.addEventListener("click", async () => {
					try {
						const rem = part.count - part.printed;
						const noteBasename = sourcePath.replace(/\.md$/, "").split("/").pop() || "";
						const linkTarget = data.block
							? `${noteBasename}#^${data.block}`
							: noteBasename;
						await addCardToKanban(
							app,
							dashboard!.path,
							settings.kanbanColumn,
							{ name: displayName, count: rem, linkTarget }
						);
						new Notice(`Added "${displayName}" (${rem}x) to ${settings.kanbanColumn}`);
						btn.setText("\u2713");
						btn.addClass("pm-kanban-added");
						btn.disabled = true;
					} catch (err) {
						const msg = err instanceof Error ? err.message : "Unknown error";
						new Notice(`Error: ${msg}`);
					}
				});
			}
		}
	}

}

export async function processPartsBlock(
	source: string,
	el: HTMLElement,
	spoolman: SpoolmanClient,
	settings: ProjectManagerSettings,
	app: App,
	sourcePath: string
) {
	el.addClass("pm-block");
	const loading = el.createDiv({ cls: "pm-loading", text: "Loading parts..." });

	try {
		const config = parseBudgetConfig(source);

		if (!config.parts.length) {
			loading.remove();
			el.createDiv({ cls: "pm-error", text: "No parts defined." });
			return;
		}

		const dashboard = findProjectDashboard(app, sourcePath);

		// Resolve printed counts from Kanban board
		const kanbanCards = dashboard ? await parseKanbanBoard(app, dashboard) : [];
		const parts: BudgetPart[] = config.parts.map((p) => {
			const linkMatch = p.name.match(/^\[(.+?)\]\((.+?)\)$/);
			const displayName = linkMatch ? linkMatch[1] : p.name;
			return {
				...p,
				printed: dashboard
					? getPartPrintedCount(kanbanCards, displayName, settings.kanbanDoneColumn)
					: 0,
				iterationCount: dashboard ? getPartIterationCount(kanbanCards, displayName) : 0,
				version: dashboard ? getPartVersion(kanbanCards, displayName) : 1,
			};
		});

		// Fetch spool data for filament column
		const spoolIds = [...new Set(parts.map((p) => p.spool).filter((id) => id > 0))];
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

		loading.remove();

		if (offlineSpools.length > 0) {
			el.createDiv({
				cls: "pm-offline-banner",
				text: `\u26A0 Spoolman offline — spool${offlineSpools.length > 1 ? "s" : ""} ${offlineSpools.join(", ")} unavailable`,
			});
		}
		renderBudgetTable(el, { parts, block: config.block, spools }, settings, settings.spoolmanUrl, app, sourcePath, dashboard, kanbanCards);
	} catch (err) {
		loading.remove();
		const msg = err instanceof Error ? err.message : "Unknown error";
		el.createDiv({ cls: "pm-error", text: `Error loading parts: ${msg}` });
	}
}
