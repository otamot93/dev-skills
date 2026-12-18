---
name: ai-sdlc
description: "Use when starting feature work or a bug fix for a versioned iteration (V{ver}) in a repo with ai-sdlc-docs/, when drafting/updating intent.md, spec.md, plan.md, features/index.md or report/V{ver}_changes.md, or when asked what remains unfinished in a version. 按版本推进 Intent → Spec → Plan → Build → Report。"
---

# ai-sdlc

面向所有项目的通用版本化开发工作流（`Intent → Spec → Plan → Build → Report`），产物统一落在仓库根 `ai-sdlc-docs/`。


## 目录结构与职责边界（SSOT）

每类信息只存一处，严禁在多个文档间重复抄写明细：

```
ai-sdlc-docs/
└── versions/
    └── V{ver}/                         # 例：V1.7.7（先定版本号再落盘）
        ├── features/
        │   ├── index.md                # [L0] 轻量路由表 + 版本级全局约定（≤ 100 行 / 8 KB）
        │   └── <feature-id>/           # 小写+下划线；一目录一需求或一批关联项
        │       ├── intent.md           # 为什么做、边界与待决问题
        │       ├── spec.md             # 规格与设计（最终口径）
        │       ├── plan.md             # 实施步骤、验证与交付摘要
        │       ├── notes.md            # 可选：复杂需求的联调/压测/过程流水（隔离在本目录）
        │       └── *.*                 # 可选：设计附件（.puml/.mmd/图等），与 spec 平级
        └── report/
            ├── V{ver}_changes.md       # [L1] 版本共享账本：跨 feature 变更 + 活跃 TODO/RISK（≤ 200 行 / 15 KB）
            └── V{ver}_log.md           # [L3] 可选，只写里程碑流水（禁止开工通读）
```

| 产物 | 唯一职责（SSOT） | 维护方式 |
| :--- | :--- | :--- |
| `features/index.md` | Feature 状态总表 + 版本级全局约定 | **覆写态**；不展开单 feature 的 `[TODO]/[RISK]` 明细 |
| `report/V{ver}_changes.md` | 跨 feature 共享契约（DB / 接口 / 配置与权限）+ **未闭环** `[TODO]`/`[RISK]` | **覆写态**；只保留当前有效与 Open 项 |
| `features/<id>/*` | 单 feature 的设计、实现、验证记录与局部风险 | 隔离在自身目录，过程细节不上浮到版本级文档 |
| `report/V{ver}_log.md`（可选） | 版本级里程碑事件（需求定版、提测、部署、回滚），单条 ≤ 5 行 | **只写归档**；详细评审/走查另建独立文件并外链 |

## 上下文加载协议（核心，防上下文膨胀）

开工前**按需分层加载**，严禁无差别通读版本历史：

1. **L0（必读）**：读 `features/index.md`，确认版本全局约定、feature 状态与依赖关系。
2. **L1（条件读）**：仅在以下场景读 `report/V{ver}_changes.md`（优先按关键词/章节定向读取）：
   - 当前任务涉及共享表、共享接口、公共配置/权限或跨 feature 依赖；
   - 进入 `Report` / 提测阶段，或回答“本版本还剩什么未完成”。
3. **L2（隔离读）**：只读当前目标 `features/<feature-id>/` 及 `index.md` 中声明的 `depends_on` 关联 feature。
4. **L3（禁读红线）**：**禁止在单个 feature 开发前全量读取 `report/V{ver}_log.md`**（仅当用户显式要求回顾版本历史、排查跨需求回归或生成发版总结时按需检索）。
5. **按阶段裁剪**：`Build` 阶段只需聚焦当前 `spec.md` + `plan.md` + 代码，不重读版本级报告。

## 工作规则（必须）

1. **先定版本号与 feature-id**：未给出 `V{ver}` 先向用户确认；跨模块/服务同一功能共用同一 `feature-id`；批量 bug 可用 `<tracker>_<id1>_<id2>` 或项目约定命名。
2. **先读局部规范**：改动代码前，遵循仓库根及目标模块/服务根目录的 `AGENTS.md`（测试、契约同步、发版等均以其为准）。
3. **覆写态优先于追加态**：Markdown 只记录**当前有效真相**，演进历史交给 Git。决策推翻时直接改写为最终口径，删除作废方案。
4. **闭环即裁剪**：`[TODO]` 完成后直接从活跃账本删除（**禁止留 `[DONE]` 尸体**）；已消除或已接受的 `[RISK]` 移出活跃账本（已接受风险仅在对应 `spec.md` 留一句结论）。
5. **过程流水禁入版本文档**：严禁将单测红绿条数、lint 计数、压测原始轮次、逐屏走查细节、构建号纠偏写入 `index.md` 或 `V{ver}_changes.md`；需要留档的过程证据放 `features/<id>/notes.md` 或项目测试产物目录，版本文档只写结论或外链。
6. **防重复段落**：更新已有条目必须定位原行/原标题原地修改，不得在末尾追加同名条目。

## 推进顺序与状态流转

```
0. 定标   → 确认 V{ver} + feature-id；按 L0→L1→L2 加载上下文
1. Intent → 明确问题、目标与待决项（draft → confirmed，人确认）
2. Spec   → 规格与设计，可同目录附设计图（draft → confirmed，人审核）
3. Plan   → 实施与验证计划（draft → approved，人批准后再写代码）
4. Build  → 按 plan 与项目 AGENTS.md 实施、测试与契约同步（spec: implementing / plan: in-progress）
5. Report → 收口状态（spec: done / plan: done），更新 index.md 与 V{ver}_changes.md
```

- **复杂度裁剪（轻量模式）**：小 bug 或影响面单一的小改动，无需强填所有空章节；可精简 `spec`/`plan` 为最小必要节，或经用户同意跳过独立 `intent.md` 并在 `spec.md` 开头写明问题与目标。
- **避免层层复述**：`spec` 不复述 `intent` 背景，`plan` 不复述 `spec` 规格，`changes.md` 只抽共享事实。
- **状态权威口径**：`intent` 终态为 `confirmed`；`spec` / `plan` 终态为 `done`。`index.md` 取 `plan > spec > intent` 的最新状态。

## 批量需求 / Bug 约定

- `intent`：按条分节（如 `## Bug <id>｜<标题>` 或 `## <功能名>`）。
- `spec` / `plan`：按条分节；涉及多模块时节内再按模块分。
- 单条进度标在节标题（`[TODO]` / `[DONE]` / `[跳过]`），文件头 `status` 反映整批状态。
- 某条挪到其他版本：移至目标版本 feature，原处仅留一行去向。

## 回答“本版本还剩什么未完成”

仅读取以下两处即可准确作答，**不要翻全量历史日志**：
1. `features/index.md` 中状态非 `done` / `跳过` 的 feature；
2. `report/V{ver}_changes.md` 中未闭环的 `[TODO]` / `[RISK]` 及待执行变更表。

---

## 文档骨架（按需裁剪空节）

### 1. `features/index.md`（L0 路由，≤ 100 行 / 8 KB）

```markdown
# V{ver} 意图汇总

> 更新：YYYY-MM-DD｜状态取各 feature 最新文件头（plan > spec > intent）｜共享变更与活跃待办见 `report/V{ver}_changes.md`。

- 需求来源：<链接或说明>
- 全局约定：<仅写跨 feature 生效的统一口径，无则略>

## 状态总表

| feature-id | 标题 | 状态 | 范围/依赖 | 一句话现状（≤40字） |
| --- | --- | --- | --- | --- |
```

### 2. `report/V{ver}_changes.md`（L1 共享账本，≤ 200 行 / 15 KB）

```markdown
# V{ver} 共享变更与活跃台账

> 仅保留当前有效变更与未闭环项；已关闭项直接删除（历史见 Git）。

## 数据库变更
| 表 | 变更摘要 | 来源 feature | 执行态（Dev/Test/Prod） |
| --- | --- | --- | --- |

## 接口与契约变更
| 接口/契约 | 变更摘要 | 文档/ID | 来源 feature |
| --- | --- | --- | --- |

## 配置、权限与定时任务
| 类型 | 键/名称 | 变更摘要 | 来源 feature |
| --- | --- | --- | --- |

## 活跃 [TODO] / [RISK]
| 类型 | 级别 | 内容 | 来源 feature |
| --- | --- | --- | --- |
```

### 3. `intent.md`

```markdown
---
version: V{ver}
feature-id:
status: draft        # draft | confirmed
source:
depends_on: []
---

# <简短标题>

## Problem
## Proposed outcome
## Scope & constraints
## Open questions
```

### 4. `spec.md`

```markdown
---
version: V{ver}
feature-id:
status: draft        # draft | confirmed | implementing | done
source-intent: ./intent.md
scope: []            # 涉及模块/服务/核心表，便于检索冲突
---

# V{ver} Spec：<标题>

## 1. 背景与现状
## 2. 目标与非目标
## 3. 已确认决策与开放问题
## 4. 规格与设计（多模块时按模块分节）
## 5. 异常、边界与兼容性
## 6. 风险与验证策略
```

规范词：`必须` / `不得` / `仅允许` 为强制；`[TODO]` / `[RISK]` / `[待决策]` 标未决状态。

### 5. `plan.md`

```markdown
---
version: V{ver}
feature-id:
status: draft        # draft | approved | in-progress | done
source-spec: ./spec.md
---

# V{ver} Plan：<标题>

## 1. 实施边界与前置依赖
## 2. 分步计划（按项目 AGENTS.md 执行测试与契约同步）
## 3. 风险与回退
## 4. 验收与交付摘要（仅记结论与证据路径，不贴过程流水）
```

## 完成检查

- [ ] `V{ver}` 与 `feature-id` 明确，未违规通读全量历史日志
- [ ] 状态已闭环：`intent=confirmed`、`spec=done`、`plan=done`
- [ ] `features/index.md` 已覆写更新且在预算内（≤ 100 行，无底部展开明细）
- [ ] 跨 feature 变更与活跃 `[TODO]/[RISK]` 已覆写至 `report/V{ver}_changes.md`，已闭环项已删除
- [ ] 过程流水/测试明细留在单 feature 目录或测试资产目录，未污染版本级文档
