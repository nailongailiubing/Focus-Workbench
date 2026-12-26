import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../core/engine';
import { initialState, type TaskSort } from '../core/model';
import { parseState } from '../core/store';
import { taskGroups } from '../core/task-list';

const today = '2027-01-01';
function setup() {
  let n = 0;
  const e = new Engine(initialState(), () => Date.parse(today + 'T12:00:00') + n++);
  const dates = ['2027-02-02', '2027-01-02', '2027-01-03', '2027-01-04'];
  ['作业10', '作业2', '作业6', '已完成'].forEach((title, i) =>
    e.act('task.save', {
      data: {
        title,
        priority: [undefined, 'low', 'high', 'medium'][i],
        categoryId: null,
        notes: '',
        estimateMinutes: 45,
        planDate: dates[i],
        dueDate: [null, dates[3], dates[2], null][i],
        status: i === 3 ? 'done' : 'todo',
      },
    }),
  );
  return e;
}
const filters = { query: '', category: '', status: '', priority: '' };
test('排序仅改变分组内的顺序；无截止、无优先级置后，名称按自然数排序', () => {
  const e = setup();
  const s = e.state;
  const cases: [TaskSort, number[]][] = [
    ['plan', [1, 2, 0]],
    ['planDesc', [0, 2, 1]],
    ['due', [2, 1, 0]],
    ['oldest', [0, 1, 2]],
    ['newest', [2, 1, 0]],
    ['priority', [2, 1, 0]],
    ['title', [1, 2, 0]],
    ['manual', [0, 1, 2]],
  ];
  const saved = structuredClone(s.tasks);
  for (const [mode, order] of cases) {
    e.act('tasks.sort', mode);
    const g = taskGroups(s, s.tasks, today, filters);
    assert.deepEqual(
      g.open,
      order.map((i) => saved[i]),
    );
    assert.deepEqual(g.done, [saved[3]]);
  }
  assert.deepEqual(s.tasks, saved);
  assert.throws(() => e.act('tasks.sort', 'unknown'));
});
test('旧设置和优先级可恢复；关闭优先级移除隐式筛选，未设置单独可查', () => {
  const e = setup();
  const v = JSON.parse(JSON.stringify(e.state));
  delete v.settings.taskSort;
  delete v.settings.showPriority;
  const restored = parseState(JSON.stringify(v));
  assert.equal(restored.settings.showPriority, true);
  assert.equal(restored.tasks[0].priority, null);
  const s = e.state;
  e.act('tasks.sort', 'priority');
  assert.deepEqual(taskGroups(s, s.tasks, today, { ...filters, priority: 'none' }).open, [
    s.tasks[0],
  ]);
  e.act('settings.save', { ...s.settings, showPriority: false });
  assert.equal(s.settings.taskSort, 'plan');
  assert.throws(() => e.act('tasks.sort', 'priority'));
  assert.equal(taskGroups(s, s.tasks, today, { ...filters, priority: 'low' }).open.length, 3);
  assert.equal(parseState(JSON.stringify(s)).tasks[2].priority, 'high');
});
