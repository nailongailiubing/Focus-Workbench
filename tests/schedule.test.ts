import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../core/engine';
import { initialState, type TaskInput, type Schedule } from '../core/model';
import { tasksOn, firstPlanned } from '../core/repeat';
import { summary, dayBounds } from '../core/stats';
import { parseState } from '../core/store';
import { original, scaleClock, resizeClock, edges } from '../core/clock-size';
const mon = '2027-01-04',
  tue = '2027-01-05',
  wed = '2027-01-06',
  fri = '2027-01-08',
  sun = '2027-01-10';
function series(schedule?: Schedule, autoPlan = true) {
  const e = new Engine(initialState(), () => +new Date(mon + 'T08:00:00'));
  const data: TaskInput = {
    planDate: mon,
    categoryId: null,
    notes: '',
    status: 'todo',
    estimateMinutes: 45,
    autoPlan,
    priority: 'medium',
    title: '阅读',
    dueDate: null,
    daily: true,
    schedule,
  };
  e.act('task.save', { data });
  const get = (day: string) => tasksOn(e.state, [day]).find((t) => t.planDate === day);
  return { e, get, data };
}
test('周一、三、五分配时长；指定日期优先、默认值回退及统计一致', () => {
  const { e, get } = series({
    week: [65, 0, null, 0, 90, 0, 0],
    dates: [
      { day: mon, minutes: 35 },
      { day: tue, minutes: null },
      { day: fri, minutes: 125 },
    ],
  });
  assert.equal(get(mon)?.estimateMinutes, 35);
  assert.equal(get(tue)?.estimateMinutes, 45);
  assert.equal(get(wed)?.estimateMinutes, 45);
  assert.equal(get(fri)?.estimateMinutes, 125);
  assert.equal(get(sun), undefined);
  assert.equal(summary(e.state, dayBounds(mon)[0], dayBounds(sun)[1]).planned, 4);
  e.act('timer.start', get(mon)!.id);
  assert.equal(e.state.timer?.targetMs, 35 * 60000);
  e.act('timer.stop', null);
  e.act('timer.start', get(fri)!.id);
  assert.equal(e.state.timer?.planMinutes, 125);
  e.state = parseState(JSON.stringify(e.state));
  assert.equal(get('2027-01-11')?.estimateMinutes, 65);
  assert.equal(get('2027-01-15')?.estimateMinutes, 90);
});
test('只指定日期，从未选中的开始日进入正确日历，跳过未安排日', () => {
  const { e, get, data } = series({
    week: Array(7).fill(0),
    dates: [
      { day: fri, minutes: 60 },
      { day: wed, minutes: null },
    ],
  });
  assert.equal(firstPlanned(data), wed);
  assert.equal(get(mon), undefined);
  assert.throws(() => e.act('timer.start', e.state.tasks[0].id));
  assert.equal(get(wed)?.estimateMinutes, 45);
  assert.equal(get('2027-01-13'), undefined);
  e.act('task.deleteFuture', get(fri)!.id);
  assert.equal(get(fri), undefined);
  assert.equal(get(wed)?.estimateMinutes, 45);
});
test('手动模式覆盖每轮专注且保留休息节奏', () => {
  const { e, get } = series({ week: [null, 0, 20, null, null, null, null], dates: [] }, false);
  e.act('timer.start', get(wed)!.id);
  assert.equal(e.state.timer?.targetMs, 20 * 60000);
  assert.equal(e.state.timer?.rhythm?.shortMinutes, 5);
});
test('无有效日期、重复日期或不符合自动最短时长的计划均不能保存', () => {
  assert.throws(() => series({ week: Array(7).fill(0), dates: [] }));
  assert.throws(() => series({ week: Array(7).fill(null), dates: [{ day: tue, minutes: 29 }] }));
  assert.throws(() =>
    series({
      week: Array(7).fill(null),
      dates: [
        { day: tue, minutes: null },
        { day: tue, minutes: 45 },
      ],
    }),
  );
});
test('两种窗口按原始比例缩放，横拖、竖拖和屏幕边界均生效', () => {
  const area = { width: 1366, height: 768 };
  for (const style of ['digital', 'dial'] as const) {
    const size = original[style];
    for (const width of [1, 172, 199, 224, 312, 666, 10000]) {
      const out = scaleClock(style, width, area);
      assert.ok(out.width <= area.width && out.height <= area.height);
      assert.ok(Math.abs(out.height - (out.width * size.height) / size.width) <= 0.5);
    }
    const bounds = { x: 500, y: 200, ...size };
    const anchor = { style, bounds, area: { x: 0, y: 0, ...area } };
    assert.equal(resizeClock(anchor, { edge: 's', dx: 0, dy: size.height }).width, size.width * 2);
    assert.equal(resizeClock(anchor, { edge: 'e', dx: size.width, dy: 0 }).width, size.width * 2);
    for (const edge of edges) {
      let width = 0;
      for (let i = -120; i < 720; i++) {
        const r = resizeClock(anchor, {
          edge,
          dx: edge.includes('w') ? -i : i,
          dy: edge.includes('n') ? -i : i,
        });
        assert.ok(
          r.width >= width &&
            r.x >= 0 &&
            r.y >= 0 &&
            r.x + r.width <= area.width &&
            r.y + r.height <= area.height,
        );
        assert.ok(Math.abs(r.height - (r.width * size.height) / size.width) <= 0.5);
        assert.equal(
          r.x + (edge.includes('w') ? r.width : 0),
          bounds.x + (edge.includes('w') ? bounds.width : 0),
        );
        assert.equal(
          r.y + (edge.includes('n') ? r.height : 0),
          bounds.y + (edge.includes('n') ? bounds.height : 0),
        );
        width = r.width;
      }
      assert.deepEqual(resizeClock(anchor, { edge, dx: 0, dy: 0 }), bounds);
    }
  }
});

test('修改整个系列的星期安排不会改变之前的统计', () => {
  const { e, data } = series();
  const original = e.state.tasks[0];
  const engine = new Engine(e.state, () => +new Date(wed + 'T09:00:00'));
  engine.act('task.save', {
    id: original.id,
    data: { ...data, schedule: { week: [0, 0, 0, 0, null, 0, 0], dates: [] } },
  });
  const after = parseState(JSON.stringify(engine.state));
  assert.equal(summary(after, dayBounds(mon)[0], dayBounds(sun)[1]).planned, 3);
  assert.equal(summary(after, ...dayBounds(mon)).planned, 1);
  assert.equal(summary(after, ...dayBounds(wed)).planned, 0);
});
