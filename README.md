# dev-skills

A personal collection of development workflows and AI Agent Skills.

## Skills

| Name | Description | Entry | Install |
| :--- | :--- | :--- | :--- |
| `ai-sdlc` | Versioned development workflow (`Intent → Spec → Plan → Build → Report`) for projects, with all artifacts under `ai-sdlc-docs/`. | [SKILL.md](skills/ai-sdlc/SKILL.md) | `npx skills add otamot93/dev-skills --skill ai-sdlc` |
| `excalidraw-diagram` | Generates `.excalidraw.png` technical diagrams (hand-drawn style by default, `--style=clean` for geometric), previewable and editable in VSCode / excalidraw.com. | [SKILL.md](skills/excalidraw-diagram/SKILL.md) | `npx skills add otamot93/dev-skills --skill excalidraw-diagram` |
| `plantuml` | Draws PlantUML diagrams (flowcharts, sequence, class, state diagrams, etc.) with built-in Chinese font and style configuration. | [SKILL.md](skills/plantuml/SKILL.md) | `npx skills add otamot93/dev-skills --skill plantuml` |

## Installation

Install a single skill with the [`skills`](https://skills.sh) CLI:

```bash
npx skills add otamot93/dev-skills --skill <skill-name>
```

Add `-g` to install globally (available in all projects), or `-a claude-code` to target a specific agent.

Alternatively, copy or symlink the `skills/<skill-name>` directory into your agent's skills directory.

> `excalidraw-diagram` requires `npm install` in `skills/excalidraw-diagram/` on first use.
