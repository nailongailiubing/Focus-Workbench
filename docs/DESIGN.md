# 产品与技术设计

## 第一阶段：范围与页面

Focus 的主线是“收集任务 → 安排日期 → 选任务专注 → 自动记录 → 完成任务 → 回顾投入”。导航采用六个固定入口；首页左侧放任务计划，右侧放计时与目标；页面采用本机系统字体、低饱和蓝灰色、浅/深主题。

新任务统一由日历发起，选中今天或未来的日期后打开详细表单。主进程在写入时重新校验本地日期。旧版未安排日期的任务放在全部任务中，不自动强行加入今日计划。首版顺序调整用明确的上下箭头，避免拖拽与滚动冲突。

## 第二阶段：核心模型

| 实体        | 主要字段                                                                                                                     | 约束                                                 |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Task        | id、title、notes、categoryId、priority、createdAt、planDate、dueDate、autoPlan、estimateMinutes、status、completedAt、order、deletedAt | 标题必填；状态与完成时间一致；软删除保留记录引用     |
| Category    | id、name、color                                                                                                              | 用户可完全管理；名称不能重复；删除后任务置为未分类   |
| Timer       | taskId、phase、status、targetMs、startedAt、segments、anchor、checkpoint、cycle、planMinutes、分类与名称快照                              | 最多一个；只关联有效未完成任务；运行中必须有时间锚点 |
| FocusRecord | id、taskId、名称/分类快照、startedAt、endedAt、durationMs、completed、segments                                               | 每轮 ID 唯一；时间段不重叠；时长等于时间段之和       |
| Settings    | theme、fontSize、focusMinutes、shortMinutes、longMinutes、longEvery、dailyGoalMinutes、通知与托盘选项                                  | 主进程验证范围；修改不改变当前轮目标                 |

任务实际耗时由记录求和得到，不另存一个可能失步的计数器。任务删除只标记 `deletedAt`；分类记录保留历史快照。任务本身完成与番茄钟完成分开，防止时间到就误判任务完成。

运行时：`已累计片段 + max(0,当前时间 - anchor)`，最多到本轮目标。暂停时封存当前片段；恢复时创建新锚点。阶段结束时记录、任务耗时来源和新阶段在同一状态快照中提交，失败回滚。

除自动方案的最后一轮外，自然完成进入休息；休息结束默认进入待开始的下一轮，也提供用户显式开启的自动开始。不会在回调延迟时补造多轮历史。

自动安排由 core/plan.ts 计算。任务启用 autoPlan 后，estimateMinutes 是包含休息的总预算。启动时锁定 timer.planMinutes，和已完成轮次 cycle 一起确定后续阶段的分钟数。状态校验与前端预览也使用同一计算规则。旧数据无可选字段时维持原循环逻辑，字号默认标准。新自动计时保存 planVersion=2，旧计时未标版本时按 v1.3 规则恢复。手动任务只在单独设置时长后保存 rhythm，启动时快照到 timer；无 rhythm 的循环按全局设置运行。clockStyle 保存在 settings，浮窗通过有限的切换命令同步样式，不接收任意配置写入。

## 第三阶段：日历、统计、数据管理

月视图使用周一至周日的 42 格，周视图显示 7 天，点击今天或未来的日期查看完整任务列表。日历按计划日期展示，截止日期只用于逾期标记。

统计通过半开时间区间 `[start,end)` 计算。每段专注与周期求交集，支持跨午夜，避免按整个会话开始日粗略归类。周从周一开始；月按自然月。所有时间显示与归属使用运行电脑本地时区。

备份和恢复复用同一 Schema，拒绝未来未知版本、断裂引用、重复 ID、不一致时长等。恢复前保存旧版本，不能覆盖正在计时的数据。CSV 区分显示导出与恢复格式。

## 第四阶段：可靠性和安全

主进程是唯一写入者。一次命令先克隆旧状态，校验操作和完整状态，再持久化；失败恢复旧状态。保存采用同步短事务，临时文件写入/fsync 后 rename；旧状态单独保存为 `.bak`。

活跃计时每约 10 秒检查点。正常退出、睡眠时暂停；异常重启按最后检查点恢复并暂停。磁盘写入异常给出提示并暂停，不静默丢弃数据。单实例锁防止两窗口分别覆盖文件。

Electron：隔离上下文、渲染沙箱、禁用 Node 集成、固定 IPC 白名单、发送来源检查、CSP、不加载远程页面、不开放任意文件读写桥。原生文件对话框只返回主进程处理的路径，渲染器不能指定备份读取路径。

## 第五阶段：交付与后续

Windows x64 程序由 electron-builder 打包；定制 NSIS 脚本直接生成安装与卸载逻辑，不依赖在构建机执行 Windows uninstaller stub。图标/版本资源通过 resedit 更新。卸载文件清单由构建输出生成，只删除应用拥有的文件，不递归删除用户数据。

安装器按当前用户安装，生成桌面和开始菜单快捷方式并设置 AppUserModelID。应用没有更新服务器；后续版本手动下载后安装，个人数据独立于安装目录。

扩展点：任务生成接收 `TaskInput`；智能计划变更 `planDate/order`；小组件通过同一受限命令接口读取快照。需要 SQLite 时替换 Store 并做 schemaVersion 迁移，而不是让渲染组件访问数据库。

参考官方资料：

- https://www.electronjs.org/docs/latest/tutorial/security
- https://www.electronjs.org/docs/latest/tutorial/context-isolation
- https://www.electron.build/docs/features/multi-platform-build/
- https://www.electron.build/nsis/


## 1.5 每日任务与外观

core/repeat.ts 使用本地日历日期投影每日任务。首日为原任务，后续日期以「首日 ID@日期」标识，完成、编辑、计时或删除时才持久化独立实例。单日删除保留例外；停止系列更新 repeatUntil 并标记后续实例，历史计时数据独立保留。日历和统计按所查区间投影，不生成无限记录。备份包含系列规则及例外，CSV 仅用于查看。配色保存在 settings 中，位置及大小保存在 floating-clock.json 中。浮窗仅能通过受限 IPC 调整自身大小，主进程校验尺寸并限制范围。


## 1.6 按星期和日期排期

schedule.week 从周一到周日，0 表示当天不安排，null 表示继承，正数为该日时长。schedule.dates 的单日安排优先，空时长采用任务默认时长。无 schedule 的 daily 任务继续每天执行。previousRules 存储变更前的规则及截止日期，以免更改周安排影响历史计划数。日历、统计和启动计时统一使用 core/repeat.ts。单独操作过的日期继续以已保存的实例为准。

旧设置在读取时移除 accentColor，将旧背景色迁移到 clockBackground。背景颜色只发送到浮窗供显示。core/clock-size.ts 保留 1.4.0 的两套原始比例，主进程校验右下角手柄请求并约束 Windows 原生边缘缩放。宽高为整数像素，按最近像素取整。

## 1.7 悬浮窗口与长期任务

关闭原生可调整边框，取消 will-resize 里反复 preventDefault/setBounds。四边四角的指针捕获共用一条 IPC；主进程在开始时锁定原始窗口、样式和工作区。四角位移投影到该样式的对角线，边缘位移只取相应轴。按初始对角点计算位置，宽高最后才取整。渲染进程每帧最多发一次，至多一个未返回的请求；相同边界不重绘。换样式、显示器改变、关闭时清除旧锚点。

日历继续使用 1.6 的 week + dates，不需要数据库迁移。日期键取本地日期，未填时长存 null。保存前沿用 scheduleError，历史数据、单日例外、备份导入导出沿用原逻辑。
