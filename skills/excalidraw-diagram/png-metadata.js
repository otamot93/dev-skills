#!/usr/bin/env node

/**
 * Excalidraw PNG metadata codec.
 *
 * The VSCode Excalidraw extension stores the scene in a PNG tEXt chunk with
 * the MIME keyword below. The wrapper is JSON, but the compressed payload is
 * a binary string, so both the wrapper and payload must be handled as Latin-1
 * bytes rather than UTF-8.
 */

const zlib = require('zlib');

const EXCALIDRAW_MIME = 'application/vnd.excalidraw+json';
const DEFAULT_SOURCE =
  'https://marketplace.visualstudio.com/items?itemName=pomdtr.excalidraw-editor';

function normalizeExcalidrawData(data) {
  if (!data || typeof data !== 'object') {
    throw new TypeError('Excalidraw data must be an object');
  }

  return {
    ...data,
    type: data.type || 'excalidraw',
    version: data.version || 2,
    source: data.source || DEFAULT_SOURCE,
    elements: Array.isArray(data.elements) ? data.elements : [],
    appState: data.appState || {
      gridSize: null,
      viewBackgroundColor: '#ffffff'
    },
    files: data.files || {}
  };
}

function createTextChunk(keyword, text) {
  const keywordBuffer = Buffer.from(`${keyword}\0`, 'latin1');
  const textBuffer = Buffer.from(text, 'latin1');
  const data = Buffer.concat([keywordBuffer, textBuffer]);
  const type = Buffer.from('tEXt', 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);

  const crcInput = Buffer.concat([type, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(calculateCRC32(crcInput), 0);
  return Buffer.concat([length, type, data, crc]);
}

function encodeExcalidrawMetadata(data) {
  const scene = normalizeExcalidrawData(data);
  const compressed = zlib.deflateSync(Buffer.from(JSON.stringify(scene), 'utf8'));
  const wrapper = JSON.stringify({
    version: '1',
    encoding: 'bstring',
    compressed: true,
    encoded: compressed.toString('latin1')
  });

  return createTextChunk(EXCALIDRAW_MIME, wrapper);
}

function embedExcalidrawData(pngBuffer, data) {
  assertPNG(pngBuffer);

  const chunks = [];
  let offset = 8;
  let foundIEND = false;
  while (offset < pngBuffer.length) {
    if (offset + 12 > pngBuffer.length) {
      throw new Error('Invalid PNG: truncated chunk header');
    }

    const length = pngBuffer.readUInt32BE(offset);
    const end = offset + 12 + length;
    if (end > pngBuffer.length) {
      throw new Error('Invalid PNG: truncated chunk data');
    }

    const type = pngBuffer.toString('ascii', offset + 4, offset + 8);
    if (type !== 'IEND') {
      // Replace an existing Excalidraw payload instead of creating duplicate
      // metadata entries when a PNG is processed more than once.
      if (type !== 'tEXt' || !isExcalidrawTextChunk(pngBuffer, offset, length)) {
        chunks.push(pngBuffer.slice(offset, end));
      }
    } else {
      chunks.push(encodeExcalidrawMetadata(data));
      chunks.push(pngBuffer.slice(offset, end));
      foundIEND = true;
      break;
    }
    offset = end;
  }

  if (!foundIEND) {
    throw new Error('Invalid PNG: missing IEND chunk');
  }
  return Buffer.concat([pngBuffer.slice(0, 8), ...chunks]);
}

function extractExcalidrawData(pngBuffer) {
  assertPNG(pngBuffer);

  let offset = 8;
  while (offset < pngBuffer.length) {
    if (offset + 12 > pngBuffer.length) {
      throw new Error('Invalid PNG: truncated chunk header');
    }
    const length = pngBuffer.readUInt32BE(offset);
    const end = offset + 12 + length;
    if (end > pngBuffer.length) {
      throw new Error('Invalid PNG: truncated chunk data');
    }

    const type = pngBuffer.toString('ascii', offset + 4, offset + 8);
    if (type === 'tEXt') {
      const data = pngBuffer.slice(offset + 8, offset + 8 + length);
      const separator = data.indexOf(0);
      if (separator !== -1 && data.slice(0, separator).toString('latin1') === EXCALIDRAW_MIME) {
        const wrapper = JSON.parse(data.slice(separator + 1).toString('latin1'));
        if (wrapper.encoding !== 'bstring' || wrapper.compressed !== true) {
          throw new Error('Unsupported Excalidraw PNG metadata encoding');
        }
        const compressed = Buffer.from(wrapper.encoded, 'latin1');
        return JSON.parse(zlib.inflateSync(compressed).toString('utf8'));
      }
    }
    offset = end;
  }
  throw new Error(`PNG does not contain ${EXCALIDRAW_MIME} metadata`);
}

function isExcalidrawTextChunk(buffer, offset, length) {
  const data = buffer.slice(offset + 8, offset + 8 + length);
  const separator = data.indexOf(0);
  return separator !== -1 && data.slice(0, separator).toString('latin1') === EXCALIDRAW_MIME;
}

function assertPNG(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8 ||
      !buffer.subarray(0, 8).equals(Buffer.from('\x89PNG\r\n\x1a\n', 'binary'))) {
    throw new TypeError('Expected a PNG buffer');
  }
}

function calculateCRC32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 1) ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

module.exports = {
  DEFAULT_SOURCE,
  EXCALIDRAW_MIME,
  embedExcalidrawData,
  extractExcalidrawData,
  normalizeExcalidrawData
};
