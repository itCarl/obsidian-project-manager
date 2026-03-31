import type { SpoolmanClient } from "../spoolman";
import { renderSpoolChip, renderSpoolChipLoading, renderSpoolChipOffline } from "./spool-chip";
import { showSpoolPopup } from "./hover-popup";

const SPOOL_REGEX = /^spool:(\d+)$/;

export function processInlineSpools(el: HTMLElement, spoolman: SpoolmanClient, spoolmanUrl?: string) {
	const codeElements = el.querySelectorAll("code");

	for (const code of Array.from(codeElements)) {
		const match = code.textContent?.trim().match(SPOOL_REGEX);
		if (!match) continue;

		const spoolId = parseInt(match[1]);
		const chip = document.createElement("span");
		renderSpoolChipLoading(chip);
		code.replaceWith(chip);

		spoolman.getSpool(spoolId).then((spool) => {
			renderSpoolChip(chip, spool);
			chip.addEventListener("mouseenter", (e) => {
				showSpoolPopup(spool, e, chip, spoolmanUrl);
			});
		}).catch(() => {
			renderSpoolChipOffline(chip, spoolId);
		});
	}
}
