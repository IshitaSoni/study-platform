/**
 * The student's choices on the plan preview, kept in the browser. Ticking sections or
 * picking a quick fix changes only this; the server rebuilds the plan when the student
 * presses "Update my plan" or "Start this plan".
 */

export interface PlanChoice {
  /** Indexes of the proposed sections left out, sorted. */
  skipped: number[];
  durationDays: number;
  dailyMinutes: number;
}

export function choiceOf(request: PlanChoice): PlanChoice {
  return { skipped: [...request.skipped].sort((a, b) => a - b), durationDays: request.durationDays, dailyMinutes: request.dailyMinutes };
}

export function sameChoice(a: PlanChoice, b: PlanChoice): boolean {
  return (
    a.durationDays === b.durationDays &&
    a.dailyMinutes === b.dailyMinutes &&
    a.skipped.length === b.skipped.length &&
    a.skipped.every((value, i) => value === b.skipped[i])
  );
}

/** Includes or leaves out one section. Indexes outside the list are ignored. */
export function toggleSection(skipped: number[], index: number, include: boolean, count: number): number[] {
  if (!Number.isInteger(index) || index < 0 || index >= count) return skipped;
  const next = new Set(skipped);
  if (include) next.delete(index);
  else next.add(index);
  return [...next].sort((a, b) => a - b);
}

export function selectAll(): number[] {
  return [];
}

export function clearAll(count: number): number[] {
  return Array.from({ length: count }, (_, i) => i);
}

/**
 * Only the newest request may update the screen. A slow older reply that arrives after a
 * newer one is dropped, so it cannot bring back an earlier choice.
 */
export function latestOnly() {
  let latest = 0;
  return {
    start(): number {
      latest += 1;
      return latest;
    },
    isLatest(ticket: number): boolean {
      return ticket === latest;
    },
  };
}
