#!/usr/bin/env node

/**
 * Excalidraw PNG 渲染器
 * 将 Excalidraw v2 JSON 渲染为高清 PNG，并在 tEXt chunk 中嵌入可编辑场景数据。
 * 支持 --style=sketch（默认，手绘风）与 --style=clean（简洁几何风）。
 */

const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');
const {
  embedExcalidrawData,
  normalizeExcalidrawData
} = require('./png-metadata.js');

const DEFAULT_SCALE = 2;
const DEFAULT_STYLE = 'sketch';
const VALID_STYLES = new Set(['sketch', 'clean']);
const CANVAS_MARGIN = 72;
const MIN_CANVAS_WIDTH = 480;
const MIN_CANVAS_HEIGHT = 300;
const CLEAN_FONT = 'PingFang SC, Hiragino Sans GB, Microsoft YaHei, Helvetica Neue, Arial, sans-serif';
const SKETCH_FONT = 'HanziPen SC, Virgil, Chalkboard SE, Comic Sans MS, Kaiti SC, KaiTi, PingFang SC, cursive, sans-serif';
const MONO_FONT = 'Cascadia Code, Menlo, Consolas, monospace';

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeStyle(value) {
  const style = value === undefined ? DEFAULT_STYLE : String(value).toLowerCase();
  if (!VALID_STYLES.has(style)) {
    throw new RangeError('style 必须是 sketch 或 clean');
  }
  return style;
}

function normalizeScale(value) {
  const scale = value === undefined ? DEFAULT_SCALE : Number(value);
  if (!Number.isFinite(scale) || scale < 1 || scale > 4) {
    throw new RangeError('scale 必须是 1 到 4 之间的数字');
  }
  return scale;
}

// 确定性伪随机数：相同 seed/id 每次渲染手绘抖动完全一致
function createRng(seedValue) {
  let seed = 0;
  if (typeof seedValue === 'number' && Number.isFinite(seedValue)) {
    seed = seedValue >>> 0;
  } else {
    const str = String(seedValue || 'excalidraw');
    for (let i = 0; i < str.length; i += 1) {
      seed = (seed * 31 + str.charCodeAt(i)) >>> 0;
    }
  }
  if (seed === 0) seed = 1337;
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const fmt = n => Number(n.toFixed(2));

function fontFor(textEl, style) {
  if (textEl.fontFamily === 3) return MONO_FONT;
  return style === 'sketch' ? SKETCH_FONT : CLEAN_FONT;
}

function strokeAttrs(el, extra = '') {
  const parts = [
    `stroke="${escapeXml(el.strokeColor || '#1e1e1e')}"`,
    `stroke-width="${el.strokeWidth ?? 2}"`,
    'stroke-linecap="round"',
    'stroke-linejoin="round"'
  ];
  if (el.strokeStyle === 'dashed') {
    parts.push('stroke-dasharray="8 6"');
  } else if (el.strokeStyle === 'dotted') {
    parts.push('stroke-dasharray="2 6"');
  }
  if (el.opacity !== undefined && el.opacity !== 100) {
    parts.push(`opacity="${el.opacity / 100}"`);
  }
  if (extra) parts.push(extra);
  return parts.join(' ');
}

function opacityAttr(el) {
  return el.opacity !== undefined && el.opacity !== 100 ? ` opacity="${el.opacity / 100}"` : '';
}

function sketchLineD(x1, y1, x2, y2, rng, roughness, passes = 2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return '';

  const nx = -dy / len;
  const ny = dx / len;
  const bowMax = Math.min(2.4, len * 0.018) * roughness;
  const jitter = Math.min(1.3, len * 0.015) * roughness;
  const segs = [];

  for (let p = 0; p < passes; p += 1) {
    const j = p === 0 ? jitter * 0.7 : jitter;
    const sx = x1 + (rng() - 0.5) * j;
    const sy = y1 + (rng() - 0.5) * j;
    const ex = x2 + (rng() - 0.5) * j;
    const ey = y2 + (rng() - 0.5) * j;
    const midRatio = 0.45 + rng() * 0.1;
    const bow = (rng() - 0.5) * 2 * bowMax;
    const cx = sx + (ex - sx) * midRatio + nx * bow;
    const cy = sy + (ey - sy) * midRatio + ny * bow;
    segs.push(`M ${fmt(sx)} ${fmt(sy)} Q ${fmt(cx)} ${fmt(cy)} ${fmt(ex)} ${fmt(ey)}`);
  }
  return segs.join(' ');
}

function sketchRectD(x, y, w, h, rx, rng, roughness, passes) {
  const r = Math.max(0, Math.min(rx, w / 2, h / 2));
  if (r < 1) {
    return [
      sketchLineD(x, y, x + w, y, rng, roughness, passes),
      sketchLineD(x + w, y, x + w, y + h, rng, roughness, passes),
      sketchLineD(x + w, y + h, x, y + h, rng, roughness, passes),
      sketchLineD(x, y + h, x, y, rng, roughness, passes)
    ].join(' ');
  }

  const segs = [];
  const j = 1.1 * roughness;
  const bowMax = Math.min(1.8, Math.max(w, h) * 0.01) * roughness;
  const jit = () => (rng() - 0.5) * j;

  for (let p = 0; p < passes; p += 1) {
    const x1 = x + jit();
    const y1 = y + jit();
    const x2 = x + w + jit();
    const y2 = y + h + jit();
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    segs.push([
      `M ${fmt(x1 + r)} ${fmt(y1)}`,
      `Q ${fmt(mx)} ${fmt(y1 + (rng() - 0.5) * 2 * bowMax)} ${fmt(x2 - r)} ${fmt(y1)}`,
      `Q ${fmt(x2)} ${fmt(y1)} ${fmt(x2)} ${fmt(y1 + r)}`,
      `Q ${fmt(x2 + (rng() - 0.5) * 2 * bowMax)} ${fmt(my)} ${fmt(x2)} ${fmt(y2 - r)}`,
      `Q ${fmt(x2)} ${fmt(y2)} ${fmt(x2 - r)} ${fmt(y2)}`,
      `Q ${fmt(mx)} ${fmt(y2 + (rng() - 0.5) * 2 * bowMax)} ${fmt(x1 + r)} ${fmt(y2)}`,
      `Q ${fmt(x1)} ${fmt(y2)} ${fmt(x1)} ${fmt(y2 - r)}`,
      `Q ${fmt(x1 + (rng() - 0.5) * 2 * bowMax)} ${fmt(my)} ${fmt(x1)} ${fmt(y1 + r)}`,
      `Q ${fmt(x1)} ${fmt(y1)} ${fmt(x1 + r)} ${fmt(y1)}`
    ].join(' '));
  }
  return segs.join(' ');
}

function sketchEllipseD(cx, cy, rx, ry, rng, roughness, passes) {
  const steps = 16;
  const segs = [];
  const j = Math.min(1.8, Math.min(rx, ry) * 0.04) * roughness;

  for (let p = 0; p < passes; p += 1) {
    const startAngle = rng() * Math.PI * 2;
    const pts = [];
    for (let i = 0; i <= steps + 1; i += 1) {
      const a = startAngle + (i / steps) * Math.PI * 2;
      const drx = rx + (rng() - 0.5) * 2 * j;
      const dry = ry + (rng() - 0.5) * 2 * j;
      pts.push([cx + Math.cos(a) * drx, cy + Math.sin(a) * dry]);
    }
    const parts = [`M ${fmt(pts[0][0])} ${fmt(pts[0][1])}`];
    for (let i = 1; i < pts.length - 1; i += 1) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      parts.push(`Q ${fmt(pts[i][0])} ${fmt(pts[i][1])} ${fmt(mx)} ${fmt(my)}`);
    }
    segs.push(parts.join(' '));
  }
  return segs.join(' ');
}

function sketchArrowheadD(from, tip, rng, roughness) {
  const angle = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
  const headLen = 13;
  const spread = 0.45;
  const p1 = [tip[0] - headLen * Math.cos(angle - spread), tip[1] - headLen * Math.sin(angle - spread)];
  const p2 = [tip[0] - headLen * Math.cos(angle + spread), tip[1] - headLen * Math.sin(angle + spread)];
  return [
    sketchLineD(tip[0], tip[1], p1[0], p1[1], rng, roughness, 1),
    sketchLineD(tip[0], tip[1], p2[0], p2[1], rng, roughness, 1)
  ].join(' ');
}

function cleanArrowheadSvg(from, tip, color, opacity) {
  const angle = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
  const headLen = 11;
  const spread = 0.36;
  const p1 = [tip[0] - headLen * Math.cos(angle - spread), tip[1] - headLen * Math.sin(angle - spread)];
  const p2 = [tip[0] - headLen * Math.cos(angle + spread), tip[1] - headLen * Math.sin(angle + spread)];
  return `<polygon points="${fmt(tip[0])},${fmt(tip[1])} ${fmt(p1[0])},${fmt(p1[1])} ${fmt(p2[0])},${fmt(p2[1])}" fill="${escapeXml(color)}"${opacity} />`;
}

// resvg 不扫描 macOS AssetsV2 可下载字体目录，手动拾取中文手写体文件
function discoverExtraFontFiles() {
  const base = '/System/Library/AssetsV2';
  const files = [];
  try {
    for (const group of fs.readdirSync(base)) {
      if (!group.startsWith('com_apple_MobileAsset_Font')) continue;
      const groupDir = path.join(base, group);
      for (const asset of fs.readdirSync(groupDir)) {
        const dataDir = path.join(groupDir, asset, 'AssetData');
        if (!fs.existsSync(dataDir)) continue;
        for (const file of fs.readdirSync(dataDir)) {
          if (/^(Hanzipen|Kaiti)\.(ttc|ttf|otf)$/i.test(file)) {
            files.push(path.join(dataDir, file));
          }
        }
      }
    }
  } catch {
    // 非 macOS 或无权限目录直接跳过，回退到系统默认字体
  }
  return files;
}

function renderCenteredText(textEl, cx, cy, style, haloColor = '') {
  const fontSize = Number(textEl.fontSize) || 18;
  const lineStep = fontSize * (Number(textEl.lineHeight) || 1.25);
  const lines = String(textEl.text || '').split('\n');
  const halo = haloColor
    ? ` stroke="${escapeXml(haloColor)}" stroke-width="4" paint-order="stroke"`
    : '';
  const tspans = lines.map((line, i) => {
    const dy = i === 0 ? -((lines.length - 1) * lineStep) / 2 : lineStep;
    return `<tspan x="${fmt(cx)}" dy="${fmt(dy)}">${escapeXml(line)}</tspan>`;
  }).join('');

  return `<text x="${fmt(cx)}" y="${fmt(cy)}" text-anchor="middle" dominant-baseline="central" font-family="${escapeXml(fontFor(textEl, style))}" font-size="${fontSize}" fill="${escapeXml(textEl.strokeColor || '#1e1e1e')}"${halo}>${tspans}</text>`;
}

function renderStandaloneText(el, style) {
  const fontSize = Number(el.fontSize) || 20;
  const lineStep = fontSize * (Number(el.lineHeight) || 1.25);
  const width = Number(el.width) || 0;
  let anchor = 'start';
  let x = Number(el.x) || 0;
  if (el.textAlign === 'center') {
    anchor = 'middle';
    x += width / 2;
  } else if (el.textAlign === 'right') {
    anchor = 'end';
    x += width;
  }
  const tspans = String(el.text || '').split('\n').map((line, i) =>
    `<tspan x="${fmt(x)}" dy="${i === 0 ? 0 : fmt(lineStep)}">${escapeXml(line)}</tspan>`
  ).join('');

  return `<text x="${fmt(x)}" y="${fmt((Number(el.y) || 0) + fontSize)}" text-anchor="${anchor}" font-family="${escapeXml(fontFor(el, style))}" font-size="${fontSize}" fill="${escapeXml(el.strokeColor || '#1e1e1e')}"${opacityAttr(el)}>${tspans}</text>`;
}

// 将 style 同步到嵌入的 Excalidraw JSON，确保 VSCode 打开编辑时与 PNG 风格一致
function applyStyleToScene(scene, style) {
  const isSketch = style === 'sketch';
  return {
    ...scene,
    elements: scene.elements.map(el => {
      if (!el || el.isDeleted) return el;
      if (el.type === 'text') {
        const fontFamily = el.fontFamily === 3 ? 3 : (isSketch ? 1 : 2);
        return { ...el, fontFamily };
      }
      const roughness = isSketch ? (Number(el.roughness) > 0 ? Number(el.roughness) : 1) : 0;
      return { ...el, roughness };
    })
  };
}

function buildSVG(excalidrawData, options = {}) {
  const style = normalizeStyle(options.style);
  const isSketch = style === 'sketch';
  const scene = applyStyleToScene(normalizeExcalidrawData(excalidrawData), style);
  const elements = scene.elements.filter(el => el && !el.isDeleted);
  const bgColor = scene.appState?.viewBackgroundColor || '#ffffff';
  const bounds = calculateSceneBounds(elements);
  const canvasWidth = Math.max(
    MIN_CANVAS_WIDTH,
    Math.ceil(bounds.maxX - bounds.minX + CANVAS_MARGIN * 2)
  );
  const canvasHeight = Math.max(
    MIN_CANVAS_HEIGHT,
    Math.ceil(bounds.maxY - bounds.minY + CANVAS_MARGIN * 2)
  );
  const translateX = CANVAS_MARGIN - bounds.minX;
  const translateY = CANVAS_MARGIN - bounds.minY;

  const boundTextByContainer = new Map();
  for (const el of elements) {
    if (el.type === 'text' && el.containerId) {
      boundTextByContainer.set(el.containerId, el);
    }
  }

  const svgElements = elements.map(el => {
    const fill = escapeXml(el.backgroundColor || 'transparent');
    const passes = el.strokeStyle === 'dashed' || el.strokeStyle === 'dotted' ? 1 : 2;
    const rng = isSketch ? createRng(el.seed ?? el.id) : null;
    const roughness = Number(el.roughness) || 1;

    if (el.type === 'rectangle') {
      const rx = el.roundness === null ? 0 : (Number(el.roundness?.value) || 8);
      const textEl = boundTextByContainer.get(el.id);
      const shape = isSketch
        ? [
            fill !== 'transparent'
              ? `<rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="${rx}" fill="${fill}" stroke="none"${opacityAttr(el)} />`
              : '',
            `<path d="${sketchRectD(el.x, el.y, el.width, el.height, rx, rng, roughness, passes)}" fill="none" ${strokeAttrs(el)} />`
          ].filter(Boolean).join('\n')
        : `<rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" fill="${fill}" ${strokeAttrs(el)} rx="${rx}" />`;
      return [
        shape,
        textEl ? renderCenteredText(textEl, el.x + el.width / 2, el.y + el.height / 2, style) : ''
      ].filter(Boolean).join('\n');
    }

    if (el.type === 'ellipse') {
      const cx = el.x + el.width / 2;
      const cy = el.y + el.height / 2;
      const rx = el.width / 2;
      const ry = el.height / 2;
      const textEl = boundTextByContainer.get(el.id);
      const shape = isSketch
        ? [
            fill !== 'transparent'
              ? `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="none"${opacityAttr(el)} />`
              : '',
            `<path d="${sketchEllipseD(cx, cy, rx, ry, rng, roughness, passes)}" fill="none" ${strokeAttrs(el)} />`
          ].filter(Boolean).join('\n')
        : `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" ${strokeAttrs(el)} />`;
      return [
        shape,
        textEl ? renderCenteredText(textEl, cx, cy, style) : ''
      ].filter(Boolean).join('\n');
    }

    if (el.type === 'diamond') {
      const cx = el.x + el.width / 2;
      const cy = el.y + el.height / 2;
      const verts = [
        [cx, el.y],
        [el.x + el.width, cy],
        [cx, el.y + el.height],
        [el.x, cy]
      ];
      const polyPoints = verts.map(v => `${v[0]},${v[1]}`).join(' ');
      const textEl = boundTextByContainer.get(el.id);
      const shape = isSketch
        ? [
            fill !== 'transparent'
              ? `<polygon points="${polyPoints}" fill="${fill}" stroke="none"${opacityAttr(el)} />`
              : '',
            `<path d="${verts.map((v, i) => {
              const next = verts[(i + 1) % verts.length];
              return sketchLineD(v[0], v[1], next[0], next[1], rng, roughness, passes);
            }).join(' ')}" fill="none" ${strokeAttrs(el)} />`
          ].filter(Boolean).join('\n')
        : `<polygon points="${polyPoints}" fill="${fill}" ${strokeAttrs(el)} />`;
      return [
        shape,
        textEl ? renderCenteredText(textEl, cx, cy, style) : ''
      ].filter(Boolean).join('\n');
    }

    if (el.type === 'arrow' || el.type === 'line') {
      const rawPoints = Array.isArray(el.points) && el.points.length
        ? el.points
        : [[0, 0], [el.width || 0, el.height || 0]];
      const absPoints = rawPoints.map(p => [el.x + (Number(p[0]) || 0), el.y + (Number(p[1]) || 0)]);
      const hasStart = el.type === 'arrow' && el.startArrowhead;
      const hasEnd = el.type === 'arrow' && el.endArrowhead !== null;

      let lineSvg;
      if (isSketch && absPoints.length >= 2) {
        const lineD = absPoints.slice(0, -1).map((p, i) =>
          sketchLineD(p[0], p[1], absPoints[i + 1][0], absPoints[i + 1][1], rng, roughness, passes)
        ).join(' ');
        const heads = [];
        if (hasStart) heads.push(sketchArrowheadD(absPoints[1], absPoints[0], rng, roughness));
        if (hasEnd) {
          const n = absPoints.length;
          heads.push(sketchArrowheadD(absPoints[n - 2], absPoints[n - 1], rng, roughness));
        }
        lineSvg = [
          `<path d="${lineD}" fill="none" ${strokeAttrs(el)} />`,
          heads.length
            ? `<path d="${heads.join(' ')}" fill="none" ${strokeAttrs({ ...el, strokeStyle: 'solid' })} />`
            : ''
        ].filter(Boolean).join('\n');
      } else {
        const polylinePoints = absPoints.map(p => `${p[0]},${p[1]}`).join(' ');
        const color = el.strokeColor || '#1e1e1e';
        const op = opacityAttr(el);
        const heads = [];
        if (absPoints.length >= 2) {
          if (hasStart) heads.push(cleanArrowheadSvg(absPoints[1], absPoints[0], color, op));
          if (hasEnd) {
            const n = absPoints.length;
            heads.push(cleanArrowheadSvg(absPoints[n - 2], absPoints[n - 1], color, op));
          }
        }
        lineSvg = [
          `<polyline points="${polylinePoints}" fill="none" ${strokeAttrs(el)} />`,
          ...heads
        ].join('\n');
      }

      const labelEl = boundTextByContainer.get(el.id);
      let labelSvg = '';
      if (labelEl) {
        const lx = labelEl.x + (Number(labelEl.width) || 0) / 2;
        const ly = labelEl.y + (Number(labelEl.height) || Number(labelEl.fontSize) || 18) / 2;
        labelSvg = renderCenteredText(labelEl, lx, ly, style, bgColor);
      }

      return [lineSvg, labelSvg].filter(Boolean).join('\n');
    }

    if (el.type === 'text' && !el.containerId) {
      return renderStandaloneText(el, style);
    }

    return '';
  }).filter(Boolean).join('\n');

  const svg = `<svg width="${canvasWidth}" height="${canvasHeight}" viewBox="0 0 ${canvasWidth} ${canvasHeight}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="${escapeXml(bgColor)}" />
    <g transform="translate(${translateX} ${translateY})">
      ${svgElements}
    </g>
  </svg>`;

  return { svg, canvasWidth, canvasHeight, bgColor, scene, style };
}

async function renderToPNG(excalidrawData, outputPath, options = {}) {
  const scale = normalizeScale(options.scale);
  const { svg, bgColor, scene, style } = buildSVG(excalidrawData, options);

  const resvg = new Resvg(svg, {
    background: bgColor,
    fitTo: { mode: 'zoom', value: scale },
    font: {
      loadSystemFonts: true,
      fontFiles: style === 'sketch' ? discoverExtraFontFiles() : []
    }
  });
  const rendered = resvg.render();
  const finalBuffer = embedExcalidrawData(rendered.asPng(), scene);
  fs.writeFileSync(outputPath, finalBuffer);

  console.log(`✓ 已生成: ${outputPath}`);
  console.log(`  风格: ${style} | 大小: ${(finalBuffer.length / 1024).toFixed(2)} KB | 元素: ${scene.elements.length} | 分辨率: ${rendered.width}×${rendered.height} (${scale}×)`);
}

function estimateTextWidth(text, fontSize) {
  const maxUnits = Math.max(
    ...String(text || '').split('\n').map(line =>
      Array.from(line).reduce((sum, ch) => sum + (ch.charCodeAt(0) > 0x7f ? 1 : 0.6), 0)
    )
  );
  return Math.ceil(maxUnits * fontSize);
}

function calculateSceneBounds(elements) {
  const active = elements.filter(el => el && !el.isDeleted);
  if (!active.length) {
    return { minX: 0, minY: 0, maxX: 800, maxY: 500 };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const includePoint = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };

  for (const element of active) {
    const x = Number(element.x) || 0;
    const y = Number(element.y) || 0;
    if ((element.type === 'arrow' || element.type === 'line') && Array.isArray(element.points)) {
      for (const point of element.points) {
        includePoint(x + (Number(point[0]) || 0), y + (Number(point[1]) || 0));
      }
      continue;
    }

    const fontSize = Number(element.fontSize) || 20;
    const width = Number(element.width) || (
      element.type === 'text' ? estimateTextWidth(element.text, fontSize) : 0
    );
    const height = Number(element.height) || (
      element.type === 'text'
        ? fontSize * 1.25 * String(element.text || '').split('\n').length
        : 0
    );
    includePoint(x, y);
    includePoint(x + width, y + height);
  }

  return Number.isFinite(minX)
    ? { minX, minY, maxX, maxY }
    : { minX: 0, minY: 0, maxX: 800, maxY: 500 };
}

function parseCliArgs(argv) {
  const positional = [];
  let style;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--style=')) {
      style = arg.slice('--style='.length);
    } else if (arg === '--style') {
      style = argv[i + 1];
      i += 1;
    } else {
      positional.push(arg);
    }
  }
  return {
    inputPath: positional[0],
    outputPath: positional[1],
    scale: positional[2],
    style
  };
}

module.exports = { buildSVG, calculateSceneBounds, embedExcalidrawData, parseCliArgs, renderToPNG };

if (require.main === module) {
  const { inputPath, outputPath, scale, style } = parseCliArgs(process.argv.slice(2));
  if (!inputPath || !outputPath) {
    console.error('用法: node render-to-png.js <输入.json> <输出.excalidraw.png> [scale] [--style=sketch|clean]');
    process.exit(1);
  }

  (async () => {
    try {
      const excalidrawData = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
      await renderToPNG(excalidrawData, outputPath, { scale, style });
    } catch (error) {
      console.error('错误:', error.message);
      process.exit(1);
    }
  })();
}
