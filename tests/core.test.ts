import { suggestPlan } from '../core/plan';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Engine } from '../core/engine';
import { State, initialState, elapsed, localDate, stateSchema } from '../core/model';
import { Store, parseState, csv } from '../core/store';
import { durationIn, dayBounds, summary, actualMs, categoryStats } from '../core/stats';
function setup() {
  let now = +new Date('2026-11-10T09:00:00');
  const engine = new Engine(initialState(), () => now);
  engine.act('task.save', {
    data: {
      title: '概率论复习',
      notes: '第三章',
      categoryId: 'study',
      priority: 'high',
      planDate: localDate(new Date(now)),
      dueDate: null,
      estimateMinutes: 50,
      status: 'todo',
    },
  });
  const id = engine.state.tasks[0].id;
  return {
    engine,
    id,
    add: (ms: number) => (now += ms),
    now: () => now,
    set: (n: number) => (now = n),
  };
}
test('任务完成、重新打开、修改和软删除', () => {
  const { engine, id } = setup();
  engine.act('task.toggle', id);
  assert.equal(engine.state.tasks[0].status, 'done');
  assert.ok(engine.state.tasks[0].completedAt);
  engine.act('task.toggle', id);
  assert.equal(engine.state.tasks[0].completedAt, null);
  engine.act('task.save', {
    id,
    data: {
      title: '新任务名',
      notes: '更新',
      categoryId: null,
      priority: 'low',
      planDate: engine.state.tasks[0].planDate,
      dueDate: null,
      estimateMinutes: 5,
      status: 'doing',
    },
  });
  assert.equal(engine.state.tasks[0].title, '新任务名');
  engine.act('task.delete', id);
  assert.ok(engine.state.tasks[0].deletedAt);
});
test('自定义分类增改删与任务迁移', () => {
  const { engine, id } = setup();
  engine.act('category.save', { id: 'custom', name: '离散数学', color: '#123456' });
  engine.act('category.save', { id: 'custom', name: '数学', color: '#345678' });
  assert.equal(engine.state.categories.at(-1)?.name, '数学');
  engine.act('category.delete', 'study');
  assert.equal(engine.state.tasks[0].categoryId, null);
  assert.throws(() => engine.act('category.save', { id: 'new', name: '数学', color: '#123456' }));
});
test('开始、暂停、恢复：暂停时间不计入', () => {
  const { engine, id, add, now } = setup();
  engine.act('timer.start', id);
  add(60000);
  engine.act('timer.pause', null);
  add(120000);
  assert.equal(elapsed(engine.state.timer!, now()), 60000);
  engine.act('timer.resume', null);
  add(90000);
  engine.act('timer.stop', null);
  assert.equal(engine.state.records[0].durationMs, 150000);
  assert.equal(engine.state.records[0].completed, false);
  assert.equal(actualMs(engine.state, id), 150000);
  assert.equal(engine.state.timer, null);
});
test('完整专注只结算一次，延迟回调不多算', () => {
  const { engine, id, add } = setup();
  engine.act('timer.start', id);
  add(25 * 60000 + 8000);
  const effects = engine.advance();
  assert.equal(effects[0].type, 'focus-end');
  assert.equal(engine.state.records[0].durationMs, 25 * 60000);
  assert.equal(engine.state.timer?.phase, 'short');
  engine.advance();
  assert.equal(engine.state.records.length, 1);
  assert.equal(engine.state.records[0].completed, true);
});
test('4 个完整周期后长休息，休息不计入实际耗时', () => {
  const { engine, id, add } = setup();
  engine.act('timer.start', id);
  for (let n = 0; n < 4; n++) {
    add(25 * 60000);
    engine.advance();
    assert.equal(engine.state.timer?.phase, n === 3 ? 'long' : 'short');
    if (n < 3) {
      engine.act('timer.skip', null);
      engine.act('timer.resume', null);
    }
  }
  assert.equal(engine.state.records.length, 4);
  assert.equal(actualMs(engine.state, id), 100 * 60000);
});
test('休息结束默认等待确认，自动模式按设置启动', () => {
  const { engine, id, add } = setup();
  engine.act('timer.start', id);
  add(25 * 60000);
  engine.advance();
  add(5 * 60000);
  engine.advance();
  assert.equal(engine.state.timer?.status, 'ready');
  engine.act('settings.save', { ...engine.state.settings, autoFocus: true });
  engine.act('timer.resume', null);
  add(25 * 60000);
  engine.advance();
  add(5 * 60000);
  engine.advance();
  assert.equal(engine.state.timer?.status, 'running');
});
test('异常重启只恢复检查点之前时间，并暂停', () => {
  const { engine, id, add, now } = setup();
  engine.act('timer.start', id);
  add(48000);
  engine.checkpoint();
  const saved = structuredClone(engine.state);
  add(5 * 3600000);
  const restored = new Engine(saved, now);
  assert.equal(restored.recover(), true);
  assert.equal(restored.state.timer?.status, 'paused');
  assert.equal(elapsed(restored.state.timer!, now()), 48000);
  restored.act('timer.resume', null);
  add(12000);
  restored.act('timer.stop', null);
  assert.equal(restored.state.records[0].durationMs, 60000);
});
test('正常退出暂停状态重启，保留已专注秒数', () => {
  const { engine, id, add, now } = setup();
  engine.act('timer.start', id);
  add(33000);
  engine.pause();
  const restored = new Engine(structuredClone(engine.state), now);
  add(86400000);
  assert.equal(restored.recover(), false);
  assert.equal(elapsed(restored.state.timer!, now()), 33000);
});
test('专注中禁止删除、完成或开启另一个任务', () => {
  const { engine, id } = setup();
  engine.act('timer.start', id);
  assert.throws(() => engine.act('task.delete', id));
  assert.throws(() => engine.act('task.toggle', id));
  assert.throws(() => engine.act('timer.start', id));
  assert.equal(engine.state.records.length, 0);
});
test('分类/任务改名不改写既有专注快照', () => {
  const { engine, id, add } = setup();
  engine.act('timer.start', id);
  engine.act('category.save', { id: 'study', name: '新分类', color: '#123456' });
  engine.act('category.delete', 'study');
  add(5000);
  engine.act('timer.stop', null);
  assert.equal(engine.state.records[0].categoryName, '学习');
  engine.act('task.delete', id);
  assert.equal(actualMs(engine.state, id), 5000);
  assert.equal(engine.state.records.length, 1);
});
test('跨午夜时长分配；暂停跨日不计入', () => {
  const { engine, id, set, add } = setup();
  set(+new Date('2026-11-10T23:59:00'));
  engine.act('timer.start', id);
  add(30000);
  engine.act('timer.pause', null);
  add(120000);
  engine.act('timer.resume', null);
  add(90000);
  engine.act('timer.stop', null);
  assert.equal(durationIn(engine.state.records, ...dayBounds('2026-11-10')), 30000);
  assert.equal(durationIn(engine.state.records, ...dayBounds('2026-11-11')), 90000);
  assert.equal(summary(engine.state, ...dayBounds('2026-11-11')).interrupted, 1);
});
test('统计区分计划完成与实际完成、分类占比', () => {
  const { engine, id, add } = setup();
  engine.act('timer.start', id);
  add(25 * 60000);
  engine.advance();
  engine.act('timer.stop', null);
  engine.act('task.toggle', id);
  const s = summary(engine.state, ...dayBounds('2026-11-10'));
  assert.equal(s.durationMs, 1500000);
  assert.equal(s.pomodoros, 1);
  assert.equal(s.completedTasks, 1);
  assert.equal(s.donePlanned, 1);
  assert.equal(categoryStats(engine.state.records, ...dayBounds('2026-11-10'))[0].ms, 1500000);
});
test('损坏备份、伪造引用、无效日期与时长被拒绝', () => {
  const { engine } = setup();
  assert.throws(() => parseState('{'));
  assert.throws(() => parseState(JSON.stringify({ ...engine.state, schemaVersion: 99 })));
  const s = structuredClone(engine.state);
  s.tasks[0].categoryId = 'missing';
  assert.throws(() => stateSchema.parse(s));
  s.tasks[0].categoryId = null;
  s.tasks[0].planDate = '2026-02-31';
  assert.throws(() => stateSchema.parse(s));
  assert.throws(() => engine.act('settings.save', { ...engine.state.settings, focusMinutes: 0 }));
});
test('原子持久化、重启读取、损坏文件从备份恢复', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-store-'));
  try {
    const store = new Store(dir),
      { engine, id } = setup();
    store.save(engine.state);
    engine.act('task.toggle', id);
    store.save(engine.state);
    assert.equal(new Store(dir).load().tasks[0].status, 'done');
    fs.writeFileSync(store.file, 'broken');
    const restored = new Store(dir);
    assert.equal(restored.load().tasks[0].status, 'todo');
    assert.ok(restored.warning);
    assert.ok(fs.readdirSync(dir).some((f) => f.includes('damaged')));
    assert.equal(fs.existsSync(store.file + '.tmp'), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test('两份数据均损坏时拒绝静默重置', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-store-'));
  try {
    const store = new Store(dir);
    fs.writeFileSync(store.file, 'bad');
    fs.writeFileSync(store.file + '.bak', 'bad');
    assert.throws(() => store.load());
    assert.equal(fs.readFileSync(store.file, 'utf8'), 'bad');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test('备份恢复与 CSV 中文、公式注入和引号转义', () => {
  const { engine } = setup();
  const restored = parseState(JSON.stringify(engine.state));
  assert.deepEqual(restored, engine.state);
  const out = csv([['中文', '=1+1', 'a"b', '多\n行']]);
  assert.ok(out.startsWith('\uFEFF'));
  assert.ok(out.includes("'=1+1"));
  assert.ok(out.includes('a""b'));
});
test('系统时钟后退不会生成负时长', () => {
  const { engine, id, add, set, now } = setup();
  engine.act('timer.start', id);
  add(5000);
  engine.checkpoint();
  set(now() - 10000);
  engine.advance();
  assert.equal(engine.state.timer?.status, 'paused');
  assert.equal(elapsed(engine.state.timer!, now()), 5000);
  assert.ok(engine.state.timer!.segments.every((s) => s.end >= s.start));
});
test('历史记录时间段不允许重叠或伪造累计时长', () => {
  const { engine, id, add } = setup();
  engine.act('timer.start', id);
  add(10000);
  engine.act('timer.stop', null);
  const wrong = structuredClone(engine.state);
  wrong.records[0].durationMs = 1;
  assert.throws(() => stateSchema.parse(wrong));
});
test('排序交换后顺序可靠保存', () => {
  const { engine, id } = setup();
  engine.act('task.save', {
    data: {
      title: '第二项',
      notes: '',
      categoryId: null,
      priority: 'medium',
      planDate: engine.state.tasks[0].planDate,
      dueDate: null,
      estimateMinutes: 0,
      status: 'todo',
    },
  });
  const second = engine.state.tasks[1];
  engine.act('task.reorder', { id, otherId: second.id });
  assert.ok(second.order < engine.state.tasks[0].order);
});
test('时钟回拨后恢复被明确拒绝，仍可安全结束记录', () => {
  const { engine, id, add, set, now } = setup();
  engine.act('timer.start', id);
  add(6000);
  engine.checkpoint();
  set(now() - 10000);
  engine.advance();
  assert.throws(() => engine.act('timer.resume', null), /回拨/);
  engine.act('timer.stop', null);
  assert.equal(engine.state.records[0].durationMs, 6000);
  stateSchema.parse(engine.state);
});

test('所有合法总时长精确分配且无末尾休息，非法输入被拒绝', () => {
  for (let total = 30; total <= 1440; total++) {
    const { focus, breaks } = suggestPlan(total);
    assert.equal(focus.length, breaks.length + 1);
    assert.equal(
      [...focus, ...breaks].reduce((a, b) => a + b, 0),
      total,
    );
    assert.ok(focus.every((v) => Number.isInteger(v) && v >= 30 && v <= 64));
  }
  for (const value of [0, 1, 29, -1, 1441, 37.5, NaN]) assert.throws(() => suggestPlan(value));
  assert.deepEqual(suggestPlan(255).breaks, [5, 5, 5, 15]);
  assert.deepEqual(suggestPlan(60).focus, [60]);
  assert.deepEqual(suggestPlan(65).focus, [30, 30]);
  assert.deepEqual(suggestPlan(150).focus, [47, 47, 46]);
});

test('90 分钟自动计划：暂停、修改任务和恢复不改变本次分段，结算 85 分钟', () => {
  const { engine, id, add, now } = setup();
  Object.assign(engine.state.tasks[0], { autoPlan: true, estimateMinutes: 90 });
  engine.act('timer.start', id);
  add(11 * 60000);
  engine.act('timer.pause', null);
  add(3 * 60000);
  engine.state.tasks[0].estimateMinutes = 150;
  engine.act('timer.resume', null);
  add(32 * 60000);
  engine.advance();
  assert.equal(engine.state.timer?.phase, 'short');
  const copy = new Engine(parseState(JSON.stringify(engine.state)), now);
  add(5 * 60000);
  copy.advance();
  assert.equal(copy.state.timer?.status, 'ready');
  assert.equal(copy.state.timer?.targetMs, 42 * 60000);
  add(2 * 60000);
  copy.act('timer.resume', null);
  add(42 * 60000);
  copy.advance();
  assert.equal(copy.state.timer, null);
  assert.equal(actualMs(copy.state, id), 85 * 60000);
  assert.deepEqual(
    copy.state.records.map((r) => r.durationMs / 60000),
    [43, 42],
  );
  assert.equal(copy.state.tasks[0].status, 'doing');
});
test('自动继续、跳过长休息和最后一轮停止', () => {
  const { engine, id, add } = setup();
  Object.assign(engine.state.tasks[0], { autoPlan: true, estimateMinutes: 255 });
  engine.state.settings.autoFocus = true;
  engine.act('timer.start', id);
  for (let i = 0; i < 4; i++) {
    add(45 * 60000);
    engine.advance();
    if (i === 3) break;
    add(5 * 60000);
    engine.advance();
    assert.equal(engine.state.timer?.status, 'running');
  }
  assert.equal(engine.state.timer?.phase, 'long');
  assert.equal(engine.state.timer?.targetMs, 15 * 60000);
  engine.act('timer.skip', null);
  engine.act('timer.resume', null);
  add(45 * 60000);
  engine.advance();
  assert.equal(engine.state.timer, null);
  assert.equal(actualMs(engine.state, id), 225 * 60000);
});
test('日历拒绝过去与空日期，历史任务仍可编辑并改到明天', () => {
  const { engine, id, add } = setup();
  const data = {
    title: '日历任务',
    notes: '',
    categoryId: null,
    priority: 'low',
    dueDate: null,
    estimateMinutes: 60,
    autoPlan: true,
    status: 'todo',
  };
  for (const planDate of [null, '2026-11-09']) {
    assert.throws(() => engine.act('task.save', { data: { ...data, planDate } }), /今天/);
    assert.throws(() => engine.act('task.save', { id, data: { ...data, planDate } }), /今天/);
  }
  add(86400000);
  engine.act('task.save', { id, data: { ...data, planDate: '2026-11-10' } });
  engine.act('task.save', { id, data: { ...data, planDate: '2026-11-12' } });
  assert.equal(engine.state.tasks[0].planDate, '2026-11-12');
});
test('旧版数据载入保留记录、计时与自定义时长，补齐标准字号', () => {
  const { engine, id, add } = setup();
  engine.state.settings.focusMinutes = 45;
  engine.act('timer.start', id);
  add(90000);
  engine.act('timer.stop', null);
  engine.act('timer.start', id);
  const saved = JSON.parse(JSON.stringify(engine.state));
  delete saved.settings.fontSize;
  const next = parseState(JSON.stringify(saved));
  assert.equal(next.settings.fontSize, 16);
  assert.equal(next.timer?.targetMs, 45 * 60000);
  assert.equal(next.tasks[0].autoPlan, undefined);
  assert.equal(actualMs(next, id), 90000);
});

test('升级后可继续 1.3 中途暂停的旧计划，再次启动采用新规则', () => {
  const { engine, id, now, add } = setup();
  Object.assign(engine.state.tasks[0], { autoPlan: true, estimateMinutes: 60 });
  engine.act('timer.start', id);
  add(60000);
  engine.act('timer.pause', null);
  const legacy = JSON.parse(JSON.stringify(engine.state));
  delete legacy.settings.clockStyle;
  delete legacy.timer.planVersion;
  legacy.timer.targetMs = 28 * 60000;
  const restored = new Engine(parseState(JSON.stringify(legacy)), now);
  assert.equal(restored.state.settings.clockStyle, 'digital');
  restored.act('timer.resume', null);
  add(27 * 60000);
  restored.advance();
  assert.equal(restored.state.records[0].durationMs, 28 * 60000);
  restored.act('timer.stop', null);
  restored.act('timer.start', id);
  assert.equal(restored.state.timer?.targetMs, 60 * 60000);
});

test('手动节奏仅用于本任务，编辑和恢复不改变正在运行的阶段', () => {
  const { engine, id, add, now } = setup();
  const data = {
    title: '手动',
    categoryId: null,
    priority: 'low',
    status: 'todo',
    notes: '',
    planDate: localDate(new Date(now())),
    dueDate: null,
    autoPlan: false,
    estimateMinutes: 150,
    rhythm: { focusMinutes: 45, shortMinutes: 7, longMinutes: 16, longEvery: 2 },
  };
  engine.act('task.save', { id, data });
  engine.act('timer.start', id);
  assert.equal(engine.state.timer?.targetMs, 45 * 60000);
  engine.act('task.save', { id, data: { ...data, rhythm: { ...data.rhythm, focusMinutes: 50 } } });
  add(45 * 60000);
  engine.advance();
  assert.equal(engine.state.timer?.targetMs, 7 * 60000);
  const copy = new Engine(parseState(JSON.stringify(engine.state)), now);
  copy.act('timer.skip', null);
  copy.act('timer.resume', null);
  add(45 * 60000);
  copy.advance();
  assert.equal(copy.state.timer?.phase, 'long');
  assert.equal(copy.state.timer?.targetMs, 16 * 60000);
  copy.act('timer.stop', null);
  copy.act('timer.start', id);
  assert.equal(copy.state.timer?.targetMs, 50 * 60000);
  assert.equal(copy.state.settings.focusMinutes, 25);
  assert.throws(() =>
    copy.act('task.save', { id, data: { ...data, rhythm: { ...data.rhythm, focusMinutes: 0 } } }),
  );
  assert.throws(() =>
    copy.act('task.save', { id, data: { ...data, autoPlan: true, estimateMinutes: 29 } }),
  );
});
