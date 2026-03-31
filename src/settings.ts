import { App, PluginSettingTab, Setting, Notice, requestUrl } from "obsidian";
import type ProjectManagerPlugin from "./main";
import { type StrategyId, STRATEGY_LABELS } from "./scheduler";

export interface ProjectManagerSettings {
	spoolmanUrl: string;
	cacheTtlSeconds: number;
	defaultDensity: number;
	defaultDiameter: number;
	kanbanColumn: string;
	kanbanDoneColumn: string;
	currency: string;
	scheduleStrategy: StrategyId;
	detailedScheduling: boolean;
	printStartHour: number;
	printEndHour: number;
	prePrintMinutes: number;
	postPrintMinutes: number;
}

export const DEFAULT_SETTINGS: ProjectManagerSettings = {
	spoolmanUrl: "http://192.168.178.250:7912",
	cacheTtlSeconds: 60,
	defaultDensity: 1.24,
	defaultDiameter: 1.75,
	kanbanColumn: "ToDo",
	kanbanDoneColumn: "Done",
	currency: "€",
	scheduleStrategy: "largest-first",
	detailedScheduling: false,
	printStartHour: 6,
	printEndHour: 22,
	prePrintMinutes: 15,
	postPrintMinutes: 15,
};

export class ProjectManagerSettingTab extends PluginSettingTab {
	plugin: ProjectManagerPlugin;

	constructor(app: App, plugin: ProjectManagerPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		containerEl.createEl("h2", { text: "Project Manager Settings" });

		// --- Spoolman ---
		containerEl.createEl("h3", { text: "Spoolman" });

		new Setting(containerEl)
			.setName("Spoolman URL")
			.setDesc("Base URL of your Spoolman instance")
			.addText((text) =>
				text
					.setPlaceholder("http://192.168.178.250:7912")
					.setValue(this.plugin.settings.spoolmanUrl)
					.onChange(async (value) => {
						const cleaned = value.replace(/\/$/, "");
						if (cleaned && !/^https?:\/\/.+/.test(cleaned)) return;
						this.plugin.settings.spoolmanUrl = cleaned;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Test Spoolman connection")
			.addButton((btn) =>
				btn.setButtonText("Test").onClick(async () => {
					try {
						const url = `${this.plugin.settings.spoolmanUrl}/api/v1/info`;
						await requestUrl({ url, method: "GET" });
						new Notice("Spoolman: Connection successful!");
					} catch {
						new Notice("Spoolman: Connection failed!");
					}
				})
			);

		// --- Cache ---
		containerEl.createEl("h3", { text: "Cache" });

		new Setting(containerEl)
			.setName("Cache TTL (seconds)")
			.setDesc("How long API responses are cached before re-fetching. Default: 60s.")
			.addSlider((slider) =>
				slider
					.setLimits(10, 300, 10)
					.setValue(this.plugin.settings.cacheTtlSeconds)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.cacheTtlSeconds = value;
						this.plugin.cache.setTtl(value);
						await this.plugin.saveSettings();
					})
			);

		// --- Filament Defaults ---
		containerEl.createEl("h3", { text: "Filament Defaults" });

		new Setting(containerEl)
			.setName("Default density (g/cm³)")
			.setDesc("Used when spool metadata is unavailable. PLA=1.24, PETG=1.27, ABS=1.04")
			.addText((text) =>
				text.setValue(String(this.plugin.settings.defaultDensity)).onChange(async (value) => {
					const num = parseFloat(value);
					if (!isNaN(num) && num > 0) {
						this.plugin.settings.defaultDensity = num;
						await this.plugin.saveSettings();
					}
				})
			);

		new Setting(containerEl)
			.setName("Default diameter (mm)")
			.setDesc("Filament diameter. Almost always 1.75mm.")
			.addText((text) =>
				text.setValue(String(this.plugin.settings.defaultDiameter)).onChange(async (value) => {
					const num = parseFloat(value);
					if (!isNaN(num) && num > 0) {
						this.plugin.settings.defaultDiameter = num;
						await this.plugin.saveSettings();
					}
				})
			);

		new Setting(containerEl)
			.setName("Currency symbol")
			.setDesc("Symbol used for price display (e.g. €, $, £)")
			.addText((text) =>
				text.setValue(this.plugin.settings.currency).onChange(async (value) => {
					this.plugin.settings.currency = value || "€";
					await this.plugin.saveSettings();
				})
			);

		// --- Print Scheduling ---
		containerEl.createEl("h3", { text: "Print Scheduling" });

		new Setting(containerEl)
			.setName("Print order strategy")
			.setDesc("How print jobs are ordered before being packed into days.")
			.addDropdown((drop) => {
				for (const [id, label] of Object.entries(STRATEGY_LABELS)) {
					drop.addOption(id, label);
				}
				drop.setValue(this.plugin.settings.scheduleStrategy);
				drop.onChange(async (value) => {
					this.plugin.settings.scheduleStrategy = value as StrategyId;
					await this.plugin.saveSettings();
				});
			});

		const windowStartSetting = new Setting(containerEl)
			.setName("Print window start")
			.setDesc("Earliest hour you start printing.")
			.addDropdown((drop) => {
				for (let h = 0; h <= 23; h++) {
					drop.addOption(String(h), `${h}:00`);
				}
				drop.setValue(String(this.plugin.settings.printStartHour));
				drop.onChange(async (value) => {
					this.plugin.settings.printStartHour = parseInt(value);
					await this.plugin.saveSettings();
				});
			});

		const windowEndSetting = new Setting(containerEl)
			.setName("Print window end")
			.setDesc("Latest hour printing must finish by.")
			.addDropdown((drop) => {
				for (let h = 1; h <= 24; h++) {
					drop.addOption(String(h), `${h}:00`);
				}
				drop.setValue(String(this.plugin.settings.printEndHour));
				drop.onChange(async (value) => {
					this.plugin.settings.printEndHour = parseInt(value);
					await this.plugin.saveSettings();
				});
			});

		const toggleWindowSettings = (detailed: boolean) => {
			windowStartSetting.settingEl.style.display = detailed ? "" : "none";
			windowEndSetting.settingEl.style.display = detailed ? "" : "none";
		};

		// Insert the toggle before the window settings
		const detailedSetting = new Setting(containerEl)
			.setName("Detailed scheduling")
			.setDesc("Show prints positioned on a 24h timeline with a work window. When off, shows a simple day-by-day overview.")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.detailedScheduling).onChange(async (value) => {
					this.plugin.settings.detailedScheduling = value;
					await this.plugin.saveSettings();
					toggleWindowSettings(value);
				})
			);
		// Move the toggle before the window dropdowns
		windowStartSetting.settingEl.parentElement?.insertBefore(detailedSetting.settingEl, windowStartSetting.settingEl);

		toggleWindowSettings(this.plugin.settings.detailedScheduling);

		new Setting(containerEl)
			.setName("Pre-print time (minutes)")
			.setDesc("Setup time before each print (e.g. heating, leveling, plate prep).")
			.addSlider((slider) =>
				slider
					.setLimits(0, 60, 5)
					.setValue(this.plugin.settings.prePrintMinutes)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.prePrintMinutes = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Post-print time (minutes)")
			.setDesc("Cooldown/removal time after each print (e.g. cooling, part removal, cleanup).")
			.addSlider((slider) =>
				slider
					.setLimits(0, 60, 5)
					.setValue(this.plugin.settings.postPrintMinutes)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.postPrintMinutes = value;
						await this.plugin.saveSettings();
					})
			);

		// --- Kanban ---
		containerEl.createEl("h3", { text: "Kanban Integration" });

		new Setting(containerEl)
			.setName("Target column")
			.setDesc("Column name where new cards are added. The board is auto-detected per project (looks for *Dashboard.md in the same folder).")
			.addText((text) =>
				text.setValue(this.plugin.settings.kanbanColumn).onChange(async (value) => {
					this.plugin.settings.kanbanColumn = value;
					await this.plugin.saveSettings();
				})
			);

		new Setting(containerEl)
			.setName("Done column")
			.setDesc("Column name that marks cards as fully completed.")
			.addText((text) =>
				text.setValue(this.plugin.settings.kanbanDoneColumn).onChange(async (value) => {
					this.plugin.settings.kanbanDoneColumn = value;
					await this.plugin.saveSettings();
				})
			);
	}
}
