import type { PixelSpriteDef } from './types';

export interface SpriteRectRun {
  x: number;
  y: number;
  w: number;
  fill: string;
}

const baseCanvasCache = new Map<string, HTMLCanvasElement>();
const flashCanvasCache = new Map<string, HTMLCanvasElement>();
const svgRectsCache = new Map<string, SpriteRectRun[]>();

function buildCanvas(def: PixelSpriteDef, solidFill?: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = def.width;
  canvas.height = def.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = false;

  for (let y = 0; y < def.rows.length; y++) {
    const row = def.rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const color = solidFill ?? def.palette[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

export function getSpriteCanvas(key: string, def: PixelSpriteDef): HTMLCanvasElement {
  let cached = baseCanvasCache.get(key);
  if (!cached) {
    cached = buildCanvas(def);
    baseCanvasCache.set(key, cached);
  }
  return cached;
}

export function getSpriteWhiteFlashCanvas(key: string, def: PixelSpriteDef): HTMLCanvasElement {
  let cached = flashCanvasCache.get(key);
  if (!cached) {
    cached = buildCanvas(def, '#ffffff');
    flashCanvasCache.set(key, cached);
  }
  return cached;
}

/**
 * Compresses adjacent identical pixels on each row into horizontal SVG rects
 * so portrait cards render crisp pixel art with minimal DOM nodes.
 */
export function getSpriteSvgRects(key: string, def: PixelSpriteDef): SpriteRectRun[] {
  const cached = svgRectsCache.get(key);
  if (cached) return cached;

  const rects: SpriteRectRun[] = [];
  for (let y = 0; y < def.rows.length; y++) {
    const row = def.rows[y];
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') {
        x++;
        continue;
      }
      const fill = def.palette[ch];
      if (!fill) {
        x++;
        continue;
      }
      let end = x + 1;
      while (end < row.length && row[end] === ch) {
        end++;
      }
      rects.push({ x, y, w: end - x, fill });
      x = end;
    }
  }

  svgRectsCache.set(key, rects);
  return rects;
}
