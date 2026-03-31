import { App, TFile, TFolder } from "obsidian";

export interface KanbanCard {
	name: string;
	count: number;
	linkTarget?: string;
}

function buildCardMarkdown(card: KanbanCard): string {
	const label = card.linkTarget
		? `[[${card.linkTarget}|${card.name}]]`
		: card.name;

	const lines = [`- [ ] ${label}`];
	for (let i = 1; i <= card.count; i++) {
		lines.push(`\t- [ ] Print ${i}`);
	}
	return lines.join("\n");
}

export function findProjectDashboard(app: App, currentFilePath: string): TFile | null {
	let folderPath = currentFilePath.substring(0, currentFilePath.lastIndexOf("/"));

	// Search current folder, then walk up to find a Dashboard
	while (folderPath) {
		const folder = app.vault.getAbstractFileByPath(folderPath);
		if (folder instanceof TFolder) {
			for (const child of folder.children) {
				if (
					child instanceof TFile &&
					child.extension === "md" &&
					(child.basename.endsWith("Dashboard") || child.basename.endsWith("Kanban"))
				) {
					const cache = app.metadataCache.getFileCache(child);
					if (cache?.frontmatter?.["kanban-plugin"] === "board") {
						return child;
					}
				}
			}
		}
		const parent = folderPath.substring(0, folderPath.lastIndexOf("/"));
		if (parent === folderPath) break;
		folderPath = parent;
	}
	return null;
}

export interface PrintEvent {
	partName: string;
	label: string;
	date: string;
	column: string;
	type?: "normal" | "iteration";
}

export interface KanbanCardState {
	name: string;
	column: string;
	cardChecked: boolean;
	checked: number;
	total: number;
	prints: PrintEvent[];
	iterationCount: number;
}

const CARD_NAME_RE = /^- \[([ xX])\] (?:\[\[.*?\|(.+?)\]\].*|(.+))$/;
const META_SUFFIX_RE = /\s*·\s*.+$/;
const SUB_TASK_RE = /^[\t ]+[-*] \[([ xX])\]\s*(.*)/;
const DATE_RE = /✅\s*(\d{4}-\d{2}-\d{2})/;
const ITERATION_RE = /^🔼/;

function isChecked(ch: string): boolean {
	return ch === "x" || ch === "X";
}

export async function parseKanbanBoard(app: App, boardFile: TFile): Promise<KanbanCardState[]> {
	const content = await app.vault.read(boardFile);
	const lines = content.split("\n");
	const cards: KanbanCardState[] = [];

	let currentColumn = "";
	let currentCard: KanbanCardState | null = null;

	for (const line of lines) {
		const trimmed = line.trim();

		// End of board content
		if (trimmed === "***" || trimmed.startsWith("%% kanban")) {
			if (currentCard) cards.push(currentCard);
			currentCard = null;
			currentColumn = "";
			continue;
		}

		// Column header
		if (trimmed.startsWith("## ")) {
			if (currentCard) cards.push(currentCard);
			currentCard = null;
			currentColumn = trimmed.slice(3).trim();
			continue;
		}

		if (!currentColumn) continue;

		// Sub-task line (must check BEFORE card — indented lines are sub-tasks)
		if (currentCard && (line.startsWith("\t") || line.startsWith("    "))) {
			const subMatch = line.match(SUB_TASK_RE);
			if (subMatch) {
				const labelText = (subMatch[2] || "").trim();
				const isIteration = ITERATION_RE.test(labelText);

				if (isIteration) currentCard.iterationCount++;

				// Only count toward progress if not an iteration
				if (!isIteration) {
					currentCard.total++;
					if (isChecked(subMatch[1])) {
						currentCard.checked++;
					}
				}

				// Record completed prints for history (all types)
				if (isChecked(subMatch[1])) {
					const dateMatch = labelText.match(DATE_RE);
					if (dateMatch) {
						currentCard.prints.push({
							partName: currentCard.name,
							label: labelText.replace(DATE_RE, "").replace(/✅/g, "").trim(),
							date: dateMatch[1],
							column: currentColumn,
							type: isIteration ? "iteration" : "normal",
						});
					}
				}
			}
			continue;
		}

		// Card line (non-indented)
		const cardMatch = trimmed.match(CARD_NAME_RE);
		if (cardMatch) {
			if (currentCard) cards.push(currentCard);
			const rawName = cardMatch[2] || cardMatch[3];
			currentCard = {
				name: rawName.replace(META_SUFFIX_RE, "").trim(),
				column: currentColumn,
				cardChecked: isChecked(cardMatch[1]),
				checked: 0,
				total: 0,
				prints: [],
				iterationCount: 0,
			};
			continue;
		}
	}

	if (currentCard) cards.push(currentCard);
	return cards;
}

export function getPartPrintedCount(
	cards: KanbanCardState[],
	partName: string,
	doneColumn: string
): number {
	let printed = 0;
	for (const card of cards) {
		if (card.name.toLowerCase() !== partName.toLowerCase()) continue;

		if (card.column === doneColumn) {
			// Done column: all sub-tasks count as printed
			printed += card.total > 0 ? card.total : 1;
		} else if (card.total > 0) {
			// Has sub-tasks: count checked ones
			printed += card.checked;
		} else if (card.cardChecked) {
			// No sub-tasks, card itself checked: counts as 1
			printed += 1;
		}
	}
	return printed;
}

export async function addCardToKanban(
	app: App,
	boardPath: string,
	column: string,
	card: KanbanCard
): Promise<void> {
	const file = app.vault.getAbstractFileByPath(boardPath);
	if (!(file instanceof TFile)) {
		throw new Error(`Kanban board not found: ${boardPath}`);
	}

	const content = await app.vault.read(file);
	const lines = content.split("\n");
	const columnHeader = `## ${column}`;

	let insertIdx = -1;
	let inColumn = false;

	for (let i = 0; i < lines.length; i++) {
		const trimmed = lines[i].trim();

		if (trimmed === columnHeader) {
			inColumn = true;
			insertIdx = i + 1;
			continue;
		}

		if (inColumn) {
			if (trimmed.startsWith("## ") || trimmed === "***" || trimmed.startsWith("%% kanban")) {
				break;
			}
			if (/^- \[[ xX]\]/.test(trimmed)) {
				insertIdx = i + 1;
				while (
					insertIdx < lines.length &&
					(lines[insertIdx].startsWith("\t") || lines[insertIdx].startsWith("    ")) &&
					lines[insertIdx].trim().startsWith("- [")
				) {
					insertIdx++;
				}
			}
		}
	}

	if (insertIdx === -1) {
		throw new Error(`Column "${column}" not found in Kanban board`);
	}

	const cardMd = buildCardMarkdown(card);
	lines.splice(insertIdx, 0, cardMd);

	await app.vault.modify(file, lines.join("\n"));
}

export async function addSubTaskToCard(
	app: App,
	boardPath: string,
	cardName: string,
	subTaskText: string
): Promise<void> {
	const file = app.vault.getAbstractFileByPath(boardPath);
	if (!(file instanceof TFile)) {
		throw new Error(`Kanban board not found: ${boardPath}`);
	}

	const content = await app.vault.read(file);
	const lines = content.split("\n");

	let cardLineIdx = -1;
	for (let i = 0; i < lines.length; i++) {
		const trimmed = lines[i].trim();
		const cardMatch = trimmed.match(CARD_NAME_RE);
		if (cardMatch) {
			const rawName = cardMatch[2] || cardMatch[3];
			const name = rawName.replace(META_SUFFIX_RE, "").trim();
			if (name.toLowerCase() === cardName.toLowerCase()) {
				cardLineIdx = i;
				break;
			}
		}
	}

	if (cardLineIdx === -1) {
		throw new Error(`Card "${cardName}" not found on Kanban board`);
	}

	// Find insertion point after last sub-task of this card
	let insertIdx = cardLineIdx + 1;
	while (
		insertIdx < lines.length &&
		(lines[insertIdx].startsWith("\t") || lines[insertIdx].startsWith("    ")) &&
		lines[insertIdx].trim().startsWith("- [")
	) {
		insertIdx++;
	}

	lines.splice(insertIdx, 0, `\t- [ ] ${subTaskText}`);
	await app.vault.modify(file, lines.join("\n"));
}

export function getPartIterationCount(cards: KanbanCardState[], partName: string): number {
	return cards
		.filter(c => c.name.toLowerCase() === partName.toLowerCase())
		.reduce((sum, c) => sum + c.iterationCount, 0);
}

export function getPartVersion(cards: KanbanCardState[], partName: string): number {
	return 1 + getPartIterationCount(cards, partName);
}

export function getNextIterationLabel(cards: KanbanCardState[], partName: string): string {
	const version = getPartVersion(cards, partName) + 1;
	return `🔼 v${version} Print 1`;
}
