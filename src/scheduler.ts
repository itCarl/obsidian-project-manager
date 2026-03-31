export interface PrintJob {
	name: string;
	time: number;
}

export interface ScheduledJob {
	name: string;
	pre: number;
	print: number;
	post: number;
	offset: number;
	overflow: boolean;
}

export interface ScheduleDay {
	jobs: ScheduledJob[];
	used: number;
}

export interface ScheduleResult {
	days: ScheduleDay[];
	dailyCapacity: number;
}

// --- Strategy interface ---

export interface ScheduleStrategy {
	/** Order fitting jobs before they are placed into day bins. */
	order(jobs: { name: string; time: number; total: number }[]): void;
}

// --- Strategies ---

/** Largest jobs first — best gap filling (First Fit Decreasing bin packing). */
export class LargestFirstStrategy implements ScheduleStrategy {
	order(jobs: { total: number }[]) {
		jobs.sort((a, b) => b.total - a.total);
	}
}

/** Smallest jobs first — groups small prints together. */
export class SmallestFirstStrategy implements ScheduleStrategy {
	order(jobs: { total: number }[]) {
		jobs.sort((a, b) => a.total - b.total);
	}
}

/** Keep the original order from the parts blocks. */
export class InOrderStrategy implements ScheduleStrategy {
	order() { /* no-op */ }
}

// --- Registry ---

export type StrategyId = "largest-first" | "smallest-first" | "in-order";

export const STRATEGY_LABELS: Record<StrategyId, string> = {
	"largest-first": "Largest first (best packing)",
	"smallest-first": "Smallest first",
	"in-order": "As defined",
};

const STRATEGIES: Record<StrategyId, ScheduleStrategy> = {
	"largest-first": new LargestFirstStrategy(),
	"smallest-first": new SmallestFirstStrategy(),
	"in-order": new InOrderStrategy(),
};

// --- Scheduler ---

export class PrintScheduler {
	private readonly dailyCapacity: number;
	private readonly preMin: number;
	private readonly postMin: number;
	private readonly strategy: ScheduleStrategy;

	constructor(
		public readonly startHour: number,
		public readonly endHour: number,
		prePrintMinutes: number,
		postPrintMinutes: number,
		strategyId: StrategyId = "largest-first",
	) {
		this.dailyCapacity = (endHour - startHour) * 60;
		this.preMin = prePrintMinutes;
		this.postMin = postPrintMinutes;
		this.strategy = STRATEGIES[strategyId];
	}

	get windowHours(): number {
		return this.endHour - this.startHour;
	}

	schedule(jobs: PrintJob[]): ScheduleResult {
		const fitting: { name: string; time: number; total: number }[] = [];
		const oversized: PrintJob[] = [];

		for (const job of jobs) {
			const total = this.preMin + job.time + this.postMin;
			if (total > this.dailyCapacity) {
				oversized.push(job);
			} else {
				fitting.push({ ...job, total });
			}
		}

		this.strategy.order(fitting);

		const days: ScheduleDay[] = [];
		for (const job of fitting) {
			let placed = false;
			for (const day of days) {
				if (day.used + job.total <= this.dailyCapacity) {
					day.jobs.push(this.makeJob(job, day.used, false));
					day.used += job.total;
					placed = true;
					break;
				}
			}
			if (!placed) {
				const day: ScheduleDay = { jobs: [], used: 0 };
				day.jobs.push(this.makeJob(job, 0, false));
				day.used = job.total;
				days.push(day);
			}
		}

		if (days.length === 0) days.push({ jobs: [], used: 0 });

		for (const job of oversized) {
			const total = this.preMin + job.time + this.postMin;
			const day: ScheduleDay = { jobs: [], used: 0 };
			day.jobs.push(this.makeJob(job, 0, true));
			day.used = total;
			days.push(day);
		}

		return { days, dailyCapacity: this.dailyCapacity };
	}

	private makeJob(job: { name: string; time: number }, offset: number, overflow: boolean): ScheduledJob {
		return {
			name: job.name,
			pre: this.preMin,
			print: job.time,
			post: this.postMin,
			offset,
			overflow,
		};
	}
}
