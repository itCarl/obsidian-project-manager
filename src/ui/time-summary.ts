import { App, TFile } from "obsidian";
import type { ProjectManagerSettings } from "../settings";
import { findProjectDashboard, parseKanbanBoard, getPartPrintedCount } from "../kanban";
import { parseBudgetConfig } from "./parts-block";
import { formatDuration } from "./format";
import { PrintScheduler } from "../scheduler";


export async function processTimeSummary(
	source: string,
	el: HTMLElement,
	settings: ProjectManagerSettings,
	app: App,
	sourcePath: string
) {
	el.addClass("pm-block");
	const loading = el.createDiv({ cls: "pm-loading", text: "Loading time estimate..." });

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
		const allParts: { name: string; count: number; weight: number; spool: number; time: number }[] = [];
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

		// Resolve kanban data
		const dashboard = findProjectDashboard(app, sourcePath);
		const kanbanCards = dashboard ? await parseKanbanBoard(app, dashboard) : [];

		// Calculate total remaining print time
		let totalMinutes = 0;
		for (const p of allParts) {
			if (p.time <= 0) continue;
			const linkMatch = p.name.match(/^\[(.+?)\]\((.+?)\)$/);
			const displayName = linkMatch ? linkMatch[1] : p.name;
			const printed = dashboard
				? getPartPrintedCount(kanbanCards, displayName, settings.kanbanDoneColumn)
				: 0;
			const remaining = Math.max(0, p.count - printed);
			totalMinutes += remaining * p.time;
		}

		loading.remove();

		if (totalMinutes <= 0) {
			el.createDiv({ cls: "pm-empty", text: "All parts printed or no time estimates set." });
			return;
		}

		// Build list of individual print jobs with names (can't pause mid-print)
		const printJobs: { name: string; time: number }[] = [];
		for (const p of allParts) {
			if (p.time <= 0) continue;
			const linkMatch = p.name.match(/^\[(.+?)\]\((.+?)\)$/);
			const displayName = linkMatch ? linkMatch[1] : p.name;
			const printed = dashboard
				? getPartPrintedCount(kanbanCards, displayName, settings.kanbanDoneColumn)
				: 0;
			const remaining = Math.max(0, p.count - printed);
			for (let i = 0; i < remaining; i++) {
				printJobs.push({ name: displayName, time: p.time });
			}
		}

		const scheduler = new PrintScheduler(
			settings.printStartHour ?? 6,
			settings.printEndHour ?? 22,
			settings.prePrintMinutes || 0,
			settings.postPrintMinutes || 0,
			settings.scheduleStrategy || "largest-first",
		);
		const { days, dailyCapacity } = scheduler.schedule(printJobs);

		const startHour = scheduler.startHour;
		const endHour = scheduler.endHour;
		const daysNeeded = days.length;
		const printWindow = `${startHour}:00–${endHour}:00`;
		const windowHours = scheduler.windowHours;
		const estDate = new Date();
		estDate.setDate(estDate.getDate() + daysNeeded);
		const estIso = estDate.toISOString().slice(0, 10);

		const detailed = !!settings.detailedScheduling;

		const summary = el.createDiv({ cls: "pm-time-summary" });
		summary.createDiv({ cls: "pm-time-row", text: `Total print time: ${formatDuration(totalMinutes)}` });
		if (detailed) {
			summary.createDiv({ cls: "pm-time-row", text: `Schedule: ${printWindow} (${windowHours}h/day) · ${daysNeeded} day${daysNeeded !== 1 ? "s" : ""}` });
		} else {
			summary.createDiv({ cls: "pm-time-row", text: `Schedule: ${windowHours}h/day · ${daysNeeded} day${daysNeeded !== 1 ? "s" : ""}` });
		}

		const estRow = summary.createDiv({ cls: "pm-time-row" });
		estRow.createSpan({ text: "Est. done: " });
		estRow.createSpan({ cls: "pm-estimate-date", text: estIso });

		// Timeline visualization
		const timeline = el.createDiv({ cls: "pm-timeline" });
		const calStartDate = new Date();

		if (detailed) {
			// ── Detailed mode: 24h bar with work window, ticks, overflow ──
			for (let d = 0; d < days.length; d++) {
				const day = days[d];
				const dayDate = new Date(calStartDate);
				dayDate.setDate(dayDate.getDate() + d + 1);
				const dateLabel = dayDate.toISOString().slice(5, 10);

				const row = timeline.createDiv({ cls: "pm-timeline-row" });
				row.createDiv({ cls: "pm-timeline-label", text: `Day ${d + 1}` });
				row.createDiv({ cls: "pm-timeline-date", text: dateLabel });

				const barWrap = row.createDiv({ cls: "pm-timeline-bar-wrap" });

				for (let h = 0; h <= 24; h += 6) {
					const pct = (h / 24) * 100;
					if (h > 0 && h < 24) {
						const tick = barWrap.createDiv({ cls: "pm-timeline-tick" });
						tick.style.left = `${pct}%`;
					}
					const tickLabel = barWrap.createDiv({ cls: "pm-timeline-tick-label" });
					tickLabel.style.left = `${pct}%`;
					tickLabel.setText(`${h}:00`);
				}

				const windowLeft = (startHour / 24) * 100;
				const windowWidth = ((endHour - startHour) / 24) * 100;
				const windowBg = barWrap.createDiv({ cls: "pm-timeline-work-window" });
				windowBg.style.left = `${windowLeft}%`;
				windowBg.style.width = `${windowWidth}%`;

				const bar = barWrap.createDiv({ cls: "pm-timeline-bar" });
				const endMin = endHour * 60;

				for (const job of day.jobs) {
					const jobStartMin = startHour * 60 + job.offset;

					const addSeg = (cls: string, left: number, width: number, label?: string, ariaLabel?: string) => {
						const seg = bar.createDiv({ cls: `pm-timeline-seg ${cls}` });
						seg.style.position = "absolute";
						seg.style.left = `${(left / 1440) * 100}%`;
						seg.style.width = `${(width / 1440) * 100}%`;
						if (ariaLabel) seg.setAttribute("aria-label", ariaLabel);
						if (label) seg.createSpan({ cls: "pm-seg-label", text: label });
					};

					let cursor = jobStartMin;

					if (job.pre > 0) {
						const preEnd = cursor + job.pre;
						if (preEnd <= endMin) {
							addSeg("pm-seg-pre", cursor, job.pre, undefined, `Pre: ${job.pre}m`);
						} else if (cursor < endMin) {
							addSeg("pm-seg-pre", cursor, endMin - cursor, undefined, `Pre: ${job.pre}m`);
							addSeg("pm-seg-overflow", endMin, preEnd - endMin, undefined, `Pre (overflow): ${preEnd - endMin}m`);
						} else {
							addSeg("pm-seg-overflow", cursor, job.pre, undefined, `Pre (overflow): ${job.pre}m`);
						}
						cursor = preEnd;
					}

					const printEnd = cursor + job.print;
					if (printEnd <= endMin) {
						addSeg("pm-seg-print", cursor, job.print, job.name, `${job.name}: ${formatDuration(job.print)}`);
					} else if (cursor < endMin) {
						const inWindow = endMin - cursor;
						addSeg("pm-seg-print", cursor, inWindow, job.name, `${job.name}: ${formatDuration(job.print)}`);
						addSeg("pm-seg-overflow", endMin, job.print - inWindow, undefined, `${job.name} (overflow): ${formatDuration(job.print - inWindow)}`);
					} else {
						addSeg("pm-seg-overflow", cursor, job.print, job.name, `${job.name} (overflow): ${formatDuration(job.print)}`);
					}
					cursor = printEnd;

					if (job.post > 0) {
						const postEnd = cursor + job.post;
						if (postEnd <= endMin) {
							addSeg("pm-seg-post", cursor, job.post, undefined, `Post: ${job.post}m`);
						} else if (cursor < endMin) {
							addSeg("pm-seg-post", cursor, endMin - cursor, undefined, `Post: ${job.post}m`);
							addSeg("pm-seg-overflow", endMin, postEnd - endMin, undefined, `Post (overflow): ${postEnd - endMin}m`);
						} else {
							addSeg("pm-seg-overflow", cursor, job.post, undefined, `Post (overflow): ${job.post}m`);
						}
					}
				}
			}

			const legend = timeline.createDiv({ cls: "pm-timeline-legend" });
			const hasOverflow = days.some((d) => d.jobs.some((j) => j.overflow));
			const legendItems: [string, string][] = [["pm-seg-pre", "Pre-print"], ["pm-seg-print", "Printing"], ["pm-seg-post", "Post-print"]];
			if (hasOverflow) legendItems.push(["pm-seg-overflow", "Overflow"]);
			for (const [cls, label] of legendItems) {
				const item = legend.createSpan({ cls: "pm-timeline-legend-item" });
				item.createSpan({ cls: `pm-timeline-legend-dot ${cls}` });
				item.createSpan({ text: label });
			}
		} else {
			// ── Simple mode: proportional bars relative to daily capacity ──
			for (let d = 0; d < days.length; d++) {
				const day = days[d];
				const dayDate = new Date(calStartDate);
				dayDate.setDate(dayDate.getDate() + d + 1);
				const dateLabel = dayDate.toISOString().slice(5, 10);

				const row = timeline.createDiv({ cls: "pm-timeline-row" });
				row.createDiv({ cls: "pm-timeline-label", text: `Day ${d + 1}` });
				row.createDiv({ cls: "pm-timeline-date", text: dateLabel });

				const barWrap = row.createDiv({ cls: "pm-timeline-bar-wrap" });
				const bar = barWrap.createDiv({ cls: "pm-timeline-bar" });

				for (const job of day.jobs) {
					if (job.pre > 0) {
						const preSeg = bar.createDiv({ cls: "pm-timeline-seg pm-seg-pre" });
						preSeg.style.width = `${(job.pre / dailyCapacity) * 100}%`;
						preSeg.setAttribute("aria-label", `Pre: ${job.pre}m`);
					}
					const printSeg = bar.createDiv({ cls: "pm-timeline-seg pm-seg-print" });
					printSeg.style.width = `${(job.print / dailyCapacity) * 100}%`;
					printSeg.setAttribute("aria-label", `${job.name}: ${formatDuration(job.print)}`);
					printSeg.createSpan({ cls: "pm-seg-label", text: job.name });
					if (job.post > 0) {
						const postSeg = bar.createDiv({ cls: "pm-timeline-seg pm-seg-post" });
						postSeg.style.width = `${(job.post / dailyCapacity) * 100}%`;
						postSeg.setAttribute("aria-label", `Post: ${job.post}m`);
					}
				}
			}

			const legend = timeline.createDiv({ cls: "pm-timeline-legend" });
			for (const [cls, label] of [["pm-seg-pre", "Pre-print"], ["pm-seg-print", "Printing"], ["pm-seg-post", "Post-print"]] as const) {
				const item = legend.createSpan({ cls: "pm-timeline-legend-item" });
				item.createSpan({ cls: `pm-timeline-legend-dot ${cls}` });
				item.createSpan({ text: label });
			}
		}
		// "Today" bar — what could still be printed from now
		const now = new Date();
		const nowMinutes = now.getHours() * 60 + now.getMinutes();
		const endMin24 = endHour * 60;
		const startMin24 = startHour * 60;
		const remainingToday = Math.max(0, endMin24 - Math.max(nowMinutes, startMin24));

		if (remainingToday > 0) {
			const preMin = settings.prePrintMinutes || 0;
			const postMin = settings.postPrintMinutes || 0;

			const todayJobs: { name: string; pre: number; print: number; post: number }[] = [];
			let todayUsed = 0;
			const candidates = [...printJobs].map(j => ({ ...j, total: preMin + j.time + postMin }));
			if (settings.scheduleStrategy === "smallest-first") {
				candidates.sort((a, b) => a.total - b.total);
			} else if (settings.scheduleStrategy !== "in-order") {
				candidates.sort((a, b) => b.total - a.total);
			}
			for (const c of candidates) {
				if (todayUsed + c.total <= remainingToday) {
					todayJobs.push({ name: c.name, pre: preMin, print: c.time, post: postMin });
					todayUsed += c.total;
				}
			}

			const todaySection = el.createDiv({ cls: "pm-today-section" });
			const nowH = String(now.getHours()).padStart(2, "0");
			const nowM = String(now.getMinutes()).padStart(2, "0");
			todaySection.createDiv({
				cls: "pm-today-header",
				text: `Today from ${nowH}:${nowM} — ${formatDuration(remainingToday)} available${todayJobs.length ? ` · ${todayJobs.length} print${todayJobs.length !== 1 ? "s" : ""} possible` : ""}`,
			});

			const todayBarWrap = todaySection.createDiv({ cls: "pm-timeline-bar-wrap" });

			if (detailed) {
				for (let h = 0; h <= 24; h += 6) {
					const pct = (h / 24) * 100;
					if (h > 0 && h < 24) {
						const tick = todayBarWrap.createDiv({ cls: "pm-timeline-tick" });
						tick.style.left = `${pct}%`;
					}
					const tickLabel = todayBarWrap.createDiv({ cls: "pm-timeline-tick-label" });
					tickLabel.style.left = `${pct}%`;
					tickLabel.setText(`${h}:00`);
				}

				const availLeft = (Math.max(nowMinutes, startMin24) / 1440) * 100;
				const availWidth = (remainingToday / 1440) * 100;
				const availBg = todayBarWrap.createDiv({ cls: "pm-timeline-work-window pm-today-avail" });
				availBg.style.left = `${availLeft}%`;
				availBg.style.width = `${availWidth}%`;

				const nowPct = (nowMinutes / 1440) * 100;
				const nowMarker = todayBarWrap.createDiv({ cls: "pm-today-now-marker" });
				nowMarker.style.left = `${nowPct}%`;

				const bar = todayBarWrap.createDiv({ cls: "pm-timeline-bar" });
				let cursor = Math.max(nowMinutes, startMin24);
				for (const job of todayJobs) {
					if (job.pre > 0) {
						const seg = bar.createDiv({ cls: "pm-timeline-seg pm-seg-pre" });
						seg.style.position = "absolute";
						seg.style.left = `${(cursor / 1440) * 100}%`;
						seg.style.width = `${(job.pre / 1440) * 100}%`;
						cursor += job.pre;
					}
					const seg = bar.createDiv({ cls: "pm-timeline-seg pm-seg-print" });
					seg.style.position = "absolute";
					seg.style.left = `${(cursor / 1440) * 100}%`;
					seg.style.width = `${(job.print / 1440) * 100}%`;
					seg.createSpan({ cls: "pm-seg-label", text: job.name });
					cursor += job.print;
					if (job.post > 0) {
						const postSeg = bar.createDiv({ cls: "pm-timeline-seg pm-seg-post" });
						postSeg.style.position = "absolute";
						postSeg.style.left = `${(cursor / 1440) * 100}%`;
						postSeg.style.width = `${(job.post / 1440) * 100}%`;
						cursor += job.post;
					}
				}
			} else {
				const bar = todayBarWrap.createDiv({ cls: "pm-timeline-bar" });
				for (const job of todayJobs) {
					if (job.pre > 0) {
						const seg = bar.createDiv({ cls: "pm-timeline-seg pm-seg-pre" });
						seg.style.width = `${(job.pre / remainingToday) * 100}%`;
					}
					const seg = bar.createDiv({ cls: "pm-timeline-seg pm-seg-print" });
					seg.style.width = `${(job.print / remainingToday) * 100}%`;
					seg.createSpan({ cls: "pm-seg-label", text: job.name });
					if (job.post > 0) {
						const postSeg = bar.createDiv({ cls: "pm-timeline-seg pm-seg-post" });
						postSeg.style.width = `${(job.post / remainingToday) * 100}%`;
					}
				}
			}
		}
	} catch (err) {
		loading.remove();
		const msg = err instanceof Error ? err.message : "Unknown error";
		el.createDiv({ cls: "pm-error", text: `Error loading time summary: ${msg}` });
	}
}
