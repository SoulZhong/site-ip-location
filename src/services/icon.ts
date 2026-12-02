import { flagEmoji } from '../core/net';

/**
 * 把国旗画成工具栏图标：保持国旗本身的长宽比，横向撑满、上下居中，外加浅色描边。
 * 系统字体画不出彩色国旗时（例如 Windows 没有国旗 emoji）返回 null，由调用方退回文字角标。
 */
export type IconImages = Record<number, ImageData>;

const SIZES = [16, 32] as const;
const FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
/** 先在大画布上画，再裁掉空白、按比例缩小，边缘更清晰。 */
const MASTER = 128;
const cache = new Map<string, IconImages | null>();

export function flagIcon(countryCode: string): IconImages | null {
  const cc = countryCode.toUpperCase();
  if (cache.has(cc)) return cache.get(cc)!;
  const result = render(cc);
  cache.set(cc, result);
  return result;
}

function render(cc: string): IconImages | null {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const master = new OffscreenCanvas(MASTER, MASTER);
  const mctx = master.getContext('2d');
  if (!mctx) return null;
  mctx.font = `${MASTER * 0.8}px ${FONT}`;
  mctx.textAlign = 'center';
  mctx.textBaseline = 'middle';
  mctx.fillText(flagEmoji(cc), MASTER / 2, MASTER / 2);
  const full = mctx.getImageData(0, 0, MASTER, MASTER);
  const box = opaqueBox(full);
  if (!box || !isColorful(full)) return null;

  const out: IconImages = {};
  for (const s of SIZES) {
    const img = compose(master, box, s);
    if (!img) return null;
    out[s] = img;
  }
  return out;
}

/**
 * 国旗外加一圈浅色描边：亮色工具栏上几乎看不出来，暗色工具栏上能把深色国旗（如澳大利亚）衬出来。
 * 工具栏的明暗 Service Worker 无从得知，所以用一种两边都成立的画法。
 */
/**
 * 描边只有 1 个像素：Retina 屏上工具栏用 32px 图，1px 就是半个点的细线；
 * 普通屏用 16px 图，1px 已是最细，于是降低不透明度、只向上下左右扩，让它看起来更细。
 */
const OUTLINE: Record<number, string> = { 16: 'rgba(255,255,255,0.55)', 32: 'rgba(255,255,255,0.85)' };

function compose(master: OffscreenCanvas, box: { x: number; y: number; w: number; h: number }, s: number): ImageData | null {
  const o = 1; // 描边宽度（像素）
  const scale = (s - 2 * o) / Math.max(box.w, box.h);
  const [w, h] = [box.w * scale, box.h * scale];

  const flag = new OffscreenCanvas(s, s);
  const fctx = flag.getContext('2d');
  const silhouette = new OffscreenCanvas(s, s);
  const sctx = silhouette.getContext('2d');
  const canvas = new OffscreenCanvas(s, s);
  const ctx = canvas.getContext('2d');
  if (!fctx || !sctx || !ctx) return null;

  fctx.imageSmoothingQuality = 'high';
  fctx.drawImage(master, box.x, box.y, box.w, box.h, (s - w) / 2, (s - h) / 2, w, h);

  // 国旗形状的纯色剪影，向四周各偏移一点叠起来，就是描边。
  sctx.drawImage(flag, 0, 0);
  sctx.globalCompositeOperation = 'source-in';
  sctx.fillStyle = OUTLINE[s] ?? OUTLINE[32]!;
  sctx.fillRect(0, 0, s, s);
  const offsets: [number, number][] =
    s >= 32
      ? [[-o, 0], [o, 0], [0, -o], [0, o], [-o, -o], [o, -o], [-o, o], [o, o]]
      : [[-o, 0], [o, 0], [0, -o], [0, o]];
  for (const [dx, dy] of offsets) ctx.drawImage(silhouette, dx, dy);
  ctx.drawImage(flag, 0, 0);
  return ctx.getImageData(0, 0, s, s);
}

/** 不透明像素的最小外接矩形，即国旗本身的范围。 */
function opaqueBox(img: ImageData): { x: number; y: number; w: number; h: number } | null {
  const { width, height, data } = img;
  let [minX, minY, maxX, maxY] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]! < 16) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/**
 * 画出来的是彩色国旗，而不是两个单色字母。
 * 只要求少量彩色像素：日本、韩国等国旗大部分是白色。
 */
function isColorful(img: ImageData): boolean {
  const d = img.data;
  let painted = 0;
  let colored = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < 128) continue;
    painted++;
    const [r, g, b] = [d[i]!, d[i + 1]!, d[i + 2]!];
    if (Math.max(r, g, b) - Math.min(r, g, b) > 60) colored++;
  }
  return painted > 0 && colored / painted > 0.03;
}
