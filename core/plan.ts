// Only breaks between rounds count toward the budget. No trailing break.
function split(total: number, count: number) {
  const breaks = Array.from({ length: count - 1 }, (_, i) => ((i + 1) % 4 === 0 ? 15 : 5));
  const rest = breaks.reduce<number>((sum, v) => sum + v, 0);
  const work = total - rest;
  const focus = Array.from(
    { length: count },
    (_, i) => Math.floor(work / count) + (i < work % count ? 1 : 0),
  );
  return { focus, breaks, work, rest };
}
export function suggestPlan(total: number) {
  if (!Number.isInteger(total) || total < 30 || total > 1440)
    throw Error('自动安排需要 30 至 1440 分钟');
  let best = split(total, 1);
  let score = Math.abs(total - 45);
  for (let count = 2; count * 30 <= total; count++) {
    const next = split(total, count);
    if (next.work < count * 30) break;
    const delta = Math.abs(next.work / count - 45);
    if (delta < score) {
      best = next;
      score = delta;
    }
  }
  return best;
}
// v1.3 sessions have no algorithm flag. Preserve their original target on resume.
export function runningPlan(timer: { planMinutes?: number; planVersion?: 2 }) {
  const total = timer.planMinutes;
  if (!total) return undefined;
  if (timer.planVersion === 2) return suggestPlan(total);
  return split(total, total <= 35 ? 1 : Math.max(2, Math.round(total / 30)));
}
