#!/usr/bin/env node

const assert = require('assert');
const { buildSVG, calculateSceneBounds, parseCliArgs } = require('./render-to-png.js');
const { embedExcalidrawData, extractExcalidrawData } = require('./png-metadata.js');
const { validateScene } = require('./verify-png.js');

// 1×1 透明最小合法 PNG
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

const sampleScene = {
  type: 'excalidraw',
  version: 2,
  elements: [
    {
      id: 'group1',
      type: 'rectangle',
      x: 50, y: 50, width: 300, height: 150,
      strokeStyle: 'dashed', strokeColor: '#868e96', backgroundColor: '#f8f9fa',
      roundness: null
    },
    {
      id: 'node1',
      type: 'rectangle',
      x: 80, y: 80, width: 120, height: 60,
      strokeColor: '#1971c2', backgroundColor: '#e7f5ff',
      roundness: { type: 3, value: 10 },
      boundElements: [{ type: 'text', id: 'text1' }]
    },
    {
      id: 'text1',
      type: 'text',
      x: 90, y: 100, width: 100, height: 22,
      text: '服务A', fontSize: 22, strokeColor: '#1971c2',
      containerId: 'node1'
    },
    {
      id: 'dia1',
      type: 'diamond',
      x: 240, y: 80, width: 80, height: 60,
      strokeColor: '#f76707', backgroundColor: '#fff4e6'
    },
    {
      id: 'arrow1',
      type: 'arrow',
      x: 200, y: 110, width: 40, height: 0,
      points: [[0, 0], [40, 0]],
      strokeColor: '#e03131', strokeStyle: 'dashed',
      startArrowhead: 'arrow', endArrowhead: 'arrow',
      startBinding: { elementId: 'node1', focus: 0, gap: 1 },
      endBinding: { elementId: 'dia1', focus: 0, gap: 1 }
    },
    {
      id: 'line1',
      type: 'line',
      x: 80, y: 170, width: 200, height: 0,
      points: [[0, 0], [200, 0]],
      strokeStyle: 'dotted'
    },
    {
      id: 'title1',
      type: 'text',
      x: 50, y: 10, width: 300, height: 30,
      text: '标题', textAlign: 'center'
    },
    {
      id: 'deleted1',
      type: 'rectangle',
      x: 5000, y: 5000, width: 100, height: 100,
      isDeleted: true
    }
  ]
};

// 1. 默认 sketch（手绘）模式：使用手绘 path 与手写字体，并同步 roughness/fontFamily 到场景
const sketchOut = buildSVG(sampleScene);
assert.strictEqual(sketchOut.style, 'sketch');
assert(sketchOut.svg.includes('<path d="M '), '默认手绘模式应生成手绘 path');
assert(sketchOut.svg.includes('HanziPen SC'), '手绘模式应使用手写字体栈');
assert(sketchOut.svg.includes('stroke-dasharray="8 6"'), '手绘模式应保留虚线');
assert(sketchOut.svg.includes('stroke-dasharray="2 6"'), '手绘模式应保留点线');
assert(!sketchOut.svg.includes('NaN'), '缺省 fontSize 不应产生 NaN');
assert.strictEqual(sketchOut.scene.elements.find(e => e.id === 'node1').roughness, 1);
assert.strictEqual(sketchOut.scene.elements.find(e => e.id === 'text1').fontFamily, 1);
// 确定性：同输入两次生成完全一致
assert.strictEqual(sketchOut.svg, buildSVG(sampleScene).svg, '手绘抖动应基于 seed/id 确定性复现');

// 2. clean（简洁几何）模式：精确几何图形 + marker 箭头 + roughness=0
const cleanOut = buildSVG(sampleScene, { style: 'clean' });
assert.strictEqual(cleanOut.style, 'clean');
assert(cleanOut.svg.includes('rx="0"'), 'roundness: null 应为直角');
assert(cleanOut.svg.includes('rx="10"'), '应遵循自定义 roundness.value');
assert(cleanOut.svg.includes('font-size="22"'), '容器内文字应使用自身 fontSize');
assert(cleanOut.svg.includes('fill="#1971c2"'), '容器内文字应保留自定义颜色');
assert(cleanOut.svg.includes('<polygon points="280,80 320,110 280,140 240,110"'), '应渲染 diamond');
assert(cleanOut.svg.includes('<polygon points="200,110 '), 'clean 模式应绘制起点箭头多边形');
assert(cleanOut.svg.includes('<polygon points="240,110 '), 'clean 模式应绘制终点箭头多边形');
assert(cleanOut.svg.includes('fill="#e03131"'), '彩色箭头头部应与线条同色');
assert(cleanOut.svg.includes('text-anchor="middle"'), '独立文字应支持 center 对齐');
assert.strictEqual(cleanOut.scene.elements.find(e => e.id === 'node1').roughness, 0);
assert.strictEqual(cleanOut.scene.elements.find(e => e.id === 'text1').fontFamily, 2);

assert.throws(() => buildSVG(sampleScene, { style: 'invalid' }), /sketch 或 clean/);

// 3. CLI 参数解析与包围盒回退估算
assert.deepStrictEqual(parseCliArgs(['a.json', 'b.png', '3', '--style=clean']), {
  inputPath: 'a.json', outputPath: 'b.png', scale: '3', style: 'clean'
});
assert.deepStrictEqual(parseCliArgs(['--style', 'sketch', 'a.json', 'b.png']), {
  inputPath: 'a.json', outputPath: 'b.png', scale: undefined, style: 'sketch'
});

const bounds = calculateSceneBounds(sampleScene.elements);
assert(bounds.maxX < 1000, 'isDeleted 元素不应撑大包围盒');
const textOnlyBounds = calculateSceneBounds([{ id: 't', type: 'text', x: 100, y: 20, text: '中文长标题', fontSize: 24 }]);
assert(textOnlyBounds.maxX >= 200, '省略 width 的独立文字应估算宽度');

// 4. PNG 元数据编解码 + 二次覆盖不重复
const embedded = embedExcalidrawData(TINY_PNG, sketchOut.scene);
const embeddedAgain = embedExcalidrawData(embedded, sketchOut.scene);
const extracted = extractExcalidrawData(embeddedAgain);
assert.strictEqual(validateScene(extracted), 7);

// 5. validateScene 负例
assert.throws(() => validateScene({
  type: 'excalidraw',
  version: 2,
  elements: [{ id: 'a', type: 'rectangle' }, { id: 'a', type: 'rectangle' }]
}), /重复/);

assert.throws(() => validateScene({
  type: 'excalidraw',
  version: 2,
  elements: [{ id: 't1', type: 'text', containerId: 'missing' }]
}), /containerId/);

assert.throws(() => validateScene({
  type: 'excalidraw',
  version: 2,
  elements: [{ id: 'a1', type: 'arrow', endBinding: { elementId: 'missing' } }]
}), /endBinding/);

assert.throws(() => validateScene({
  type: 'excalidraw',
  version: 2,
  elements: [{ id: 'r1', type: 'rectangle', boundElements: [{ type: 'text', id: 'missing' }] }]
}), /boundElements/);

console.log('✓ all self-checks passed');
