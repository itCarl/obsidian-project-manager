import {
	Editor,
	EditorPosition,
	EditorSuggest,
	EditorSuggestContext,
	EditorSuggestTriggerInfo,
	TFile,
} from "obsidian";
import type { SpoolmanClient, SpoolmanSpool } from "../spoolman";

export class SpoolSuggest extends EditorSuggest<SpoolmanSpool> {
	private spoolman: SpoolmanClient;

	constructor(app: import("obsidian").App, spoolman: SpoolmanClient) {
		super(app);
		this.spoolman = spoolman;
	}

	onTrigger(cursor: EditorPosition, editor: Editor, file: TFile | null): EditorSuggestTriggerInfo | null {
		const line = editor.getLine(cursor.line);
		const match = line.slice(0, cursor.ch).match(/spool:\s*(.*)$/);
		if (!match) return null;

		return {
			start: { line: cursor.line, ch: cursor.ch - match[1].length },
			end: cursor,
			query: match[1].trim(),
		};
	}

	async getSuggestions(context: EditorSuggestContext): Promise<SpoolmanSpool[]> {
		try {
			const spools = await this.spoolman.listSpools();
			const query = context.query.toLowerCase();
			if (!query) return spools;
			return spools.filter((s) => {
				const haystack = [
					String(s.id),
					s.filament.name ?? "",
					s.filament.material ?? "",
					s.filament.vendor?.name ?? "",
					s.filament.color_hex ?? "",
				].join(" ").toLowerCase();
				return haystack.includes(query);
			});
		} catch {
			return [];
		}
	}

	renderSuggestion(spool: SpoolmanSpool, el: HTMLElement): void {
		const wrapper = el.createDiv({ cls: "pm-suggest-item" });

		const dot = wrapper.createSpan({ cls: "pm-spool-color-dot" });
		if (spool.filament.color_hex) {
			dot.style.backgroundColor = `#${spool.filament.color_hex}`;
		}

		const info = wrapper.createDiv({ cls: "pm-suggest-info" });
		const name = spool.filament.name || spool.filament.material || `Spool #${spool.id}`;
		const label = spool.filament.material && spool.filament.name
			? `${spool.filament.material} · ${spool.filament.name}`
			: name;
		info.createDiv({ cls: "pm-suggest-name", text: `#${spool.id} — ${label}` });

		const details: string[] = [];
		if (spool.filament.vendor) details.push(spool.filament.vendor.name);
		if (spool.remaining_weight != null) {
			const total = spool.initial_weight ?? spool.filament.weight ?? 1000;
			details.push(`${Math.round(spool.remaining_weight)}g / ${Math.round(total)}g`);
		}
		if (details.length) {
			info.createDiv({ cls: "pm-suggest-detail", text: details.join(" · ") });
		}
	}

	selectSuggestion(spool: SpoolmanSpool): void {
		if (!this.context) return;
		const { editor, start, end } = this.context;
		editor.replaceRange(String(spool.id), start, end);
	}
}
