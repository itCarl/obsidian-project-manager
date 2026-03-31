import { App, Modal, Setting, Notice } from "obsidian";
import { addCardToKanban, findProjectDashboard } from "../kanban";

interface KanbanModalOptions {
	defaultName?: string;
	defaultCount?: number;
	targetColumn: string;
	linkTarget?: string;
	currentFilePath?: string;
}

export class AddToPrintQueueModal extends Modal {
	private partName: string;
	private count: number;
	private targetColumn: string;
	private linkTarget: string;
	private currentFilePath: string;

	constructor(app: App, opts: KanbanModalOptions) {
		super(app);
		this.partName = opts.defaultName ?? "";
		this.count = opts.defaultCount ?? 1;
		this.targetColumn = opts.targetColumn;
		this.linkTarget = opts.linkTarget ?? "";
		this.currentFilePath = opts.currentFilePath ?? "";
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("h3", { text: "Add to Print Queue" });

		const dashboard = this.currentFilePath
			? findProjectDashboard(this.app, this.currentFilePath)
			: null;

		if (dashboard) {
			new Setting(contentEl)
				.setName("Board")
				.addText((text) => text.setValue(dashboard.basename).setDisabled(true));
		} else {
			contentEl.createDiv({
				cls: "tdp-error",
				text: "No Dashboard found in this project folder.",
			});
		}

		new Setting(contentEl)
			.setName("Column")
			.addText((text) =>
				text.setValue(this.targetColumn).onChange((val) => (this.targetColumn = val))
			);

		new Setting(contentEl)
			.setName("Part name")
			.addText((text) =>
				text
					.setPlaceholder("e.g. Fuss")
					.setValue(this.partName)
					.onChange((val) => (this.partName = val))
			);

		new Setting(contentEl)
			.setName("Count")
			.addText((text) =>
				text.setValue(String(this.count)).onChange((val) => {
					const n = parseInt(val);
					if (!isNaN(n) && n > 0) this.count = n;
				})
			);

		new Setting(contentEl)
			.setName("Link to note (optional)")
			.setDesc("Wiki-link target, e.g. My Note 3DP#^abc123")
			.addText((text) =>
				text.setValue(this.linkTarget).onChange((val) => (this.linkTarget = val))
			);

		new Setting(contentEl).addButton((btn) =>
			btn
				.setButtonText("Add to board")
				.setCta()
				.onClick(async () => {
					if (!this.partName.trim()) {
						new Notice("Part name is required");
						return;
					}
					if (!dashboard) {
						new Notice("No Dashboard found in this project folder");
						return;
					}
					try {
						await addCardToKanban(this.app, dashboard.path, this.targetColumn, {
							name: this.partName.trim(),
							count: this.count,
							linkTarget: this.linkTarget.trim() || undefined,
						});
						new Notice(`Added "${this.partName}" to ${this.targetColumn}`);
						this.close();
					} catch (err) {
						const msg = err instanceof Error ? err.message : "Unknown error";
						new Notice(`Error: ${msg}`);
					}
				})
		);
	}

	onClose() {
		this.contentEl.empty();
	}
}
