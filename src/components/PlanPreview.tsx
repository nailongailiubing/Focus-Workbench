import { suggestPlan } from '../../core/plan';

export function PlanPreview({ minutes }: { minutes: number }) {
  if (!Number.isInteger(minutes) || minutes < 30 || minutes > 1440)
    return (
      <p role="alert">自动安排至少需要 30 分钟，最多 1440 分钟。短任务可取消勾选，手动设置。</p>
    );
  const { focus, breaks, work, rest } = suggestPlan(minutes);
  return (
    <div className="plan-preview" aria-live="polite">
      <div className="plan-summary">
        <strong>{focus.length} 轮专注</strong>
        <span>
          专注 {work} 分钟 · 休息 {rest} 分钟
        </span>
      </div>
      <div className="plan-steps">
        {focus.map((duration, i) => (
          <div key={i}>
            <span>专注 {duration} 分</span>
            {breaks[i] && (
              <span className="plan-rest">
                {breaks[i] === 15 ? '长休息' : '休息'} {breaks[i]} 分
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
