---
name: excalidraw-diagram
description: 使用 Excalidraw 格式创建技术图表，默认输出手绘风格（可选简洁几何风格），生成 .excalidraw.png 文件（既可直接预览，又可在 VSCode Excalidraw 插件或 excalidraw.com 中编辑）。适用于架构图、流程图、系统设计图等需要后续编辑的场景。
---

# Excalidraw 图表生成 Skill

生成 `.excalidraw.png` 双重身份文件：标准高清 PNG + 嵌入 `tEXt` chunk（`application/vnd.excalidraw+json`）的 Excalidraw v2 场景数据。

## 生成流程

> 以下命令中的 `<skill-dir>` 指本 Skill 所在目录；在业务仓库中使用时请传入脚本绝对路径，不要假设脚本在当前目录。

### 1. 生成 Excalidraw v2 JSON

先规划阅读方向、分层与主路径，再生成完整场景 JSON（交付图片时不能只停留在 `.excalidraw` 文件）：

```json
{
  "type": "excalidraw",
  "version": 2,
  "source": "https://marketplace.visualstudio.com/items?itemName=pomdtr.excalidraw-editor",
  "elements": [],
  "appState": { "gridSize": null, "viewBackgroundColor": "#ffffff" },
  "files": {}
}
```

### 2. 渲染并自动嵌入元数据

`render-to-png.js` 会按内容包围盒自动裁切画布、渲染 PNG（默认 `sketch` 手绘风格、2× 分辨率），并同步风格到嵌入的 `tEXt` chunk，**无需再手动嵌入**：

```bash
# 默认：手绘风格（sketch），2× 分辨率
node <skill-dir>/render-to-png.js input.json output.excalidraw.png
# 简洁几何风格（clean）
node <skill-dir>/render-to-png.js input.json output.excalidraw.png --style=clean
# 指定分辨率（1-4×）与风格
node <skill-dir>/render-to-png.js input.json output.excalidraw.png 3 --style=sketch
```

可选风格（`--style`）：
- `sketch`（默认）：手绘双笔触边框、开放式手绘箭头、手写字体，并同步 `roughness: 1` / `fontFamily: 1` 到嵌入 JSON。
- `clean`：精确几何线条、实心三角箭头、无衬线字体，并同步 `roughness: 0` / `fontFamily: 2` 到嵌入 JSON。

### 3. 机器校验 + 视觉自审（强制）

交付前必须同时完成两项校验，任一项不通过则改 JSON 重渲染后再交付：

1. **元数据与引用校验**：
   ```bash
   node <skill-dir>/verify-png.js output.excalidraw.png
   ```
   确认元数据可解压、版本为 v2、无重复 ID、无悬空 `containerId` / `boundElements` / `startBinding` / `endBinding`。
2. **视觉检查**：用图片查看工具打开最终 `.excalidraw.png`（不要只看 JSON），确认：
   - 主路径一眼可读，阅读方向明确；
   - 同层节点对齐、间距均匀、四周留白均衡；
   - 文字深色清晰居中，无截断、不压边框或箭头；
   - 颜色克制有语义，箭头指向与标签位置清楚。
3. 在最终回复中简短记录输出路径、分辨率与自审结论。

## 支持的元素与绑定规范

渲染器支持 `rectangle`、`ellipse`、`diamond`、`arrow`、`line`、`text`，以及 `strokeStyle`（`solid` / `dashed` / `dotted`）、`roundness`、`startArrowhead` / `endArrowhead`、`textAlign`、`opacity`。

### 节点 + 居中文字（必须双向绑定）

节点内文字必须通过 `containerId` 指向容器，且容器的 `boundElements` 包含该文字，渲染器才会自动居中、VSCode 编辑时才会随节点移动：

```json
[
  {
    "id": "node_gateway_0001",
    "type": "rectangle",
    "x": 100, "y": 100, "width": 180, "height": 90,
    "strokeColor": "#1971c2", "backgroundColor": "#e7f5ff",
    "fillStyle": "solid", "strokeWidth": 2, "strokeStyle": "solid",
    "roughness": 1, "roundness": { "type": 3, "value": 8 },
    "boundElements": [{ "type": "text", "id": "text_gateway_0001" }]
  },
  {
    "id": "text_gateway_0001",
    "type": "text",
    "x": 120, "y": 133, "width": 140, "height": 24,
    "text": "API Gateway", "originalText": "API Gateway",
    "fontSize": 18, "fontFamily": 1, "lineHeight": 1.25,
    "textAlign": "center", "verticalAlign": "middle",
    "strokeColor": "#1e1e1e", "containerId": "node_gateway_0001"
  }
]
```

### 箭头（含绑定与可选标签）

```json
[
  {
    "id": "arrow_0001",
    "type": "arrow",
    "x": 280, "y": 145, "width": 140, "height": 0,
    "points": [[0, 0], [140, 0]],
    "strokeColor": "#1e1e1e", "strokeWidth": 2, "strokeStyle": "solid",
    "roughness": 1,
    "startBinding": { "elementId": "node_gateway_0001", "focus": 0, "gap": 1 },
    "endBinding": { "elementId": "node_service_0002", "focus": 0, "gap": 1 },
    "startArrowhead": null, "endArrowhead": "arrow",
    "boundElements": [{ "type": "text", "id": "label_0001" }]
  },
  {
    "id": "label_0001",
    "type": "text",
    "x": 310, "y": 118, "width": 80, "height": 22,
    "text": "HTTP", "originalText": "HTTP",
    "fontSize": 16, "fontFamily": 1, "lineHeight": 1.25,
    "textAlign": "center", "verticalAlign": "middle",
    "strokeColor": "#1e1e1e", "containerId": "arrow_0001"
  }
]
```

### 分组容器

用虚线矩形并**放在被包裹元素之前**（确保作为背景图层）：

```json
{
  "id": "group_storage_01",
  "type": "rectangle",
  "x": 60, "y": 60, "width": 480, "height": 260,
  "strokeStyle": "dashed", "strokeColor": "#868e96",
  "backgroundColor": "#f8f9fa", "strokeWidth": 2,
  "roughness": 1, "roundness": { "type": 3, "value": 10 }
}
```

## 布局与视觉规范

- **坐标与留白**：原点在左上角，所有坐标用正数；渲染器按内容包围盒自动裁切并保留 72px 留白，无需用固定大画布凑边距。
- **尺寸与间距**：标准矩形 180×90，小矩形 140×72，椭圆 120×80；横向间距 120-180px，纵向间距 80-140px，容器内边距 40px。
- **线条与风格**：默认 `sketch` 手绘风（`roughness: 1`、`strokeWidth: 2`、圆角 8-12px）；若用户需要严谨几何结构图，渲染时传 `--style=clean`（`roughness: 0`）。
- **文字**：节点文字默认 `#1e1e1e`（不要继承彩框颜色）、字号 18-22px，标题 28-32px；文字与边框至少留 24px，超过 20 字主动换行。
- **配色克制**：单图最多 3-4 种强调色，浅底实色填充 + 深色边框：
  - 默认：边框 `#1e1e1e`，底色 `#ffffff`，容器底 `#f8f9fa` / 虚线 `#868e96`
  - 蓝（流程/服务）：边框 `#1971c2`，底色 `#e7f5ff`
  - 绿（成功/存储）：边框 `#2f9e44`，底色 `#ebfbee`
  - 橙（警告/队列）：边框 `#f76707`，底色 `#fff4e6`
  - 红（异常/关键）：边框 `#e03131`，底色 `#fff5f5`
- **复杂度控制**：单图建议 ≤ 30 个元素，箭头 2-3 段以内，避免连线穿过节点或文字。

## 依赖安装

仅依赖 `@resvg/resvg-js`（纯原生 SVG→PNG 渲染，无需安装浏览器）。首次使用前在 `<skill-dir>` 执行：

```bash
npm install
```

> 若需单独给已有 PNG 嵌入元数据，直接调用 `<skill-dir>/png-metadata.js` 的 `embedExcalidrawData(pngBuffer, scene)`，不要用普通 JSON 覆盖 `tEXt`。
