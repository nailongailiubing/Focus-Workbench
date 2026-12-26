import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../core/engine';
import { initialState, stateSchema, TaskInput } from '../core/model';
import { tasksOn } from '../core/repeat';
import { dayBounds, summary, actualMs } from '../core/stats';
import { parseState } from '../core/store';
import { readable } from '../src/theme';
const day = '2028-02-28',
  leap = '2028-02-29',
  next = '2028-03-01';
function sample(until: string | null = null) {
  let now = +new Date(day + 'T09:00:00');
  const e = new Engine(initialState(), () => now);
  const data: TaskInput = {
    title: '每日复习',
    planDate: day,
    dueDate: null,
    repeatUntil: until,
    daily: true,
    categoryId: 'study',
    notes: '',
    priority: 'medium',
    estimateMinutes: 35,
    autoPlan: true,
    status: 'todo',
  };
  e.act('task.save', { data });
  const item = (d: string) => tasksOn(e.state, [d]).find((t) => t.planDate === d)!;
  return { e, item, data, advance: (ms: number) => (now += ms) };
}
test('从起始日到结束日，跨闰日独立完成和统计', () => {
  const { e, item } = sample(next);
  e.act('task.toggle', item(day).id);
  assert.equal(item(leap).status, 'todo');
  assert.equal(item(next).status, 'todo');
  assert.equal(item('2028-03-02'), undefined);
  assert.equal(item('2028-02-27'), undefined);
  assert.equal(summary(e.state, dayBounds(day)[0], dayBounds(next)[1]).planned, 3);
  assert.equal(summary(e.state, ...dayBounds(day)).donePlanned, 1);
  assert.equal(summary(e.state, ...dayBounds(leap)).donePlanned, 0);
  assert.equal(e.state.tasks.length, 1);
});
test('跨日后开始专注、暂停、恢复备份，耗时仅记在当天', () => {
  const { e, item, advance } = sample();
  advance(86400000);
  const id = item(leap).id;
  e.act('timer.start', id);
  advance(70000);
  e.act('timer.pause', null);
  e.state = parseState(JSON.stringify(e.state));
  advance(60000);
  e.act('timer.resume', null);
  advance(30000);
  e.act('timer.stop', null);
  assert.equal(actualMs(e.state, id), 100000);
  assert.equal(actualMs(e.state, item(day).id), 0);
  assert.equal(item(next).status, 'todo');
  assert.equal(tasksOn(e.state, [leap]).length, 2);
});
test('仅删除首次和某日，重启后不会重建，停止重复保留过去记录', () => {
  const { e, item } = sample();
  e.act('task.delete', item(day).id);
  e.act('task.delete', item(next).id);
  e.act('task.toggle', item(leap).id);
  e.state = parseState(JSON.stringify(e.state));
  assert.equal(item(day), undefined);
  assert.equal(item(next), undefined);
  e.act('task.deleteFuture', item('2028-03-02').id);
  assert.equal(item('2028-03-02'), undefined);
  assert.equal(item('2031-12-01'), undefined);
  assert.equal(item(leap).status, 'done');
});
test('可编辑单日并阻止取消正在计时的后续任务', () => {
  const { e, item, data } = sample();
  e.act('task.save', { id: item(leap).id, data: { ...data, planDate: leap, title: '单次调整' } });
  assert.equal(item(next).title, '每日复习');
  e.act('timer.start', item(next).id);
  assert.throws(() => e.act('task.deleteFuture', item(leap).id));
  assert.equal(item(leap).title, '单次调整');
  assert.throws(() => e.act('task.save', { data: { ...data, repeatUntil: '2027-11-30' } }));
});
test('兼容旧版设置和一次性任务，颜色备份只接受六位 RGB', () => {
  const { e, data } = sample();
  const { daily, repeatUntil, ...single } = data;
  const legacy = new Engine(initialState(), () => +new Date(day + 'T08:00:00'));
  legacy.act('task.save', { data: single });
  assert.equal(tasksOn(parseState(JSON.stringify(legacy.state)), [next]).length, 1);
  e.act('settings.save', {
    ...e.state.settings,
    accentColor: '#ff9e38',
    backgroundColor: '#010101',
  });
  assert.equal(parseState(JSON.stringify(e.state)).settings.clockBackground, '#010101');
  e.state.settings.clockBackground = 'url(test)';
  assert.throws(() => stateSchema.parse(e.state));
  assert.equal(readable('#ffffff'), '#000000');
  assert.equal(readable('#101115'), '#ffffff');
  assert.notEqual(readable('#111111', '#101010', 3), '#101010');
});
