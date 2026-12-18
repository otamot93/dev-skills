# dev-skills

个人开发工作流与常用 AI Agent Skills 集合。

## Skills

| 名称 | 说明 | 入口 |
| :--- | :--- | :--- |
| `ai-sdlc` | 面向项目的版本化开发工作流（`Intent → Spec → Plan → Build → Report`），产物统一落在 `ai-sdlc-docs/`。 | [SKILL.md](skills/ai-sdlc/SKILL.md) |
| `excalidraw-diagram` | 生成 `.excalidraw.png` 技术图表（默认手绘风，可选 `--style=clean` 几何风），既可预览又可在 VSCode / excalidraw.com 中编辑。 | [SKILL.md](skills/excalidraw-diagram/SKILL.md) |
| `plantuml` | 绘制 UML 流程图、时序图、类图、状态图等 PlantUML 图表，内置中文字体与常用样式配置。 | [SKILL.md](skills/plantuml/SKILL.md) |

## 使用方式

将 `skills/<skill-name>` 目录复制或软链接到你所用 Agent 的 skills 目录即可使用。

> `excalidraw-diagram` 首次使用需在 `skills/excalidraw-diagram/` 下执行 `npm install`。

## 目录结构

```text
.
├── README.md
└── skills/
    ├── ai-sdlc/SKILL.md
    ├── excalidraw-diagram/        # SKILL.md + 渲染/校验脚本与测试
    └── plantuml/SKILL.md
```
