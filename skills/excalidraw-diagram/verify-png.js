#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { extractExcalidrawData } = require('./png-metadata.js');

function validateScene(data) {
  if (!data || data.type !== 'excalidraw' || data.version !== 2 || !Array.isArray(data.elements)) {
    throw new Error('嵌入的 JSON 不是有效的 Excalidraw v2 场景');
  }

  const active = data.elements.filter(el => el && !el.isDeleted);
  const ids = new Set();
  for (const el of active) {
    if (!el.id || typeof el.id !== 'string') {
      throw new Error(`元素缺少有效 id (type=${el.type})`);
    }
    if (ids.has(el.id)) {
      throw new Error(`存在重复的元素 id: ${el.id}`);
    }
    ids.add(el.id);
  }

  for (const el of active) {
    if (el.containerId && !ids.has(el.containerId)) {
      throw new Error(`元素 ${el.id} 的 containerId 不存在: ${el.containerId}`);
    }
    if (el.startBinding?.elementId && !ids.has(el.startBinding.elementId)) {
      throw new Error(`箭头 ${el.id} 的 startBinding.elementId 不存在: ${el.startBinding.elementId}`);
    }
    if (el.endBinding?.elementId && !ids.has(el.endBinding.elementId)) {
      throw new Error(`箭头 ${el.id} 的 endBinding.elementId 不存在: ${el.endBinding.elementId}`);
    }
    if (Array.isArray(el.boundElements)) {
      for (const bound of el.boundElements) {
        if (bound?.id && !ids.has(bound.id)) {
          throw new Error(`元素 ${el.id} 的 boundElements 引用不存在: ${bound.id}`);
        }
      }
    }
  }

  return active.length;
}

module.exports = { validateScene };

if (require.main === module) {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error('用法: node verify-png.js <图片.excalidraw.png>');
    process.exit(1);
  }

  try {
    const data = extractExcalidrawData(fs.readFileSync(inputPath));
    const activeCount = validateScene(data);
    console.log(`✓ ${path.basename(inputPath)} metadata valid`);
    console.log(`  type=${data.type}, version=${data.version}, elements=${activeCount}`);
  } catch (error) {
    console.error(`✗ ${inputPath}: ${error.message}`);
    process.exit(1);
  }
}
