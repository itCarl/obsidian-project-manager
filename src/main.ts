import { Plugin, Notice } from "obsidian";
import { DEFAULT_SETTINGS, ProjectManagerSettingTab, type ProjectManagerSettings } from "./settings";
import { ApiCache } from "./cache";
import { SpoolmanClient } from "./spoolman";
import { processInlineSpools } from "./ui/inline-spool";
import { processPartsBlock, parseBudgetConfig } from "./ui/parts-block";
import { processFilamentSummary } from "./ui/filament-summary";
import { processTimeSummary } from "./ui/time-summary";
import { processPrintHistory } from "./ui/print-history";
import { AddToPrintQueueModal } from "./ui/kanban-modal";
import { SpoolSuggest } from "./ui/spool-suggest";

export default class ProjectManagerPlugin extends Plugin {
	settings: ProjectManagerSettings = DEFAULT_SETTINGS;
	cache: ApiCache = new ApiCache(DEFAULT_SETTINGS.cacheTtlSeconds);
	spoolman: SpoolmanClient = new SpoolmanClient("", this.cache);

	async onload() {
		await this.loadSettings();

		this.cache = new ApiCache(this.settings.cacheTtlSeconds);
		this.spoolman = new SpoolmanClient(this.settings.spoolmanUrl, this.cache);

		this.registerMarkdownPostProcessor((el, ctx) => {
			processInlineSpools(el, this.spoolman, this.settings.spoolmanUrl);
		});

		this.registerMarkdownCodeBlockProcessor("pm-parts", (source, el, ctx) => {
			processPartsBlock(source, el, this.spoolman, this.settings, this.app, ctx.sourcePath);
		});

		this.registerMarkdownCodeBlockProcessor("pm-filament-summary", (source, el, ctx) => {
			processFilamentSummary(source, el, this.spoolman, this.settings, this.app, ctx.sourcePath);
		});

		this.registerMarkdownCodeBlockProcessor("pm-time-summary", (source, el, ctx) => {
			processTimeSummary(source, el, this.settings, this.app, ctx.sourcePath);
		});

		this.registerMarkdownCodeBlockProcessor("pm-print-history", (source, el, ctx) => {
			processPrintHistory(source, el, this.settings, this.app, ctx.sourcePath);
		});

		this.addCommand({
			id: "clear-cache",
			name: "Clear API cache",
			callback: () => {
				this.cache.clear();
				new Notice("Project Manager: Cache cleared");
			},
		});

		this.addCommand({
			id: "export-parts-csv",
			name: "Export parts list as CSV",
			callback: async () => {
				const file = this.app.workspace.getActiveFile();
				if (!file) { new Notice("No active file"); return; }
				const content = await this.app.vault.read(file);
				const blockRegex = /```pm-parts\n([\s\S]*?)```/g;
				const rows: string[] = ["Part,Count,Weight (g),Spool ID"];
				let match;
				while ((match = blockRegex.exec(content)) !== null) {
					const config = parseBudgetConfig(match[1]);
					for (const p of config.parts) {
						rows.push(`"${p.name}",${p.count},${p.weight},${p.spool}`);
					}
				}
				if (rows.length === 1) { new Notice("No pm-parts blocks found"); return; }
				const csv = rows.join("\n");
				const csvPath = file.path.replace(/\.md$/, "_parts.csv");
				await this.app.vault.create(csvPath, csv);
				new Notice(`Exported to ${csvPath}`);
			},
		});

		this.addCommand({
			id: "add-to-print-queue",
			name: "Add to print queue",
			callback: () => {
				const activeFile = this.app.workspace.getActiveFile();
				new AddToPrintQueueModal(this.app, {
					targetColumn: this.settings.kanbanColumn,
					currentFilePath: activeFile?.path,
				}).open();
			},
		});

		this.registerEditorSuggest(new SpoolSuggest(this.app, this.spoolman));

		this.addSettingTab(new ProjectManagerSettingTab(this.app, this));
	}

	onunload() {
		this.cache.clear();
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
		this.spoolman = new SpoolmanClient(this.settings.spoolmanUrl, this.cache);
		this.cache.clear();
	}
}
