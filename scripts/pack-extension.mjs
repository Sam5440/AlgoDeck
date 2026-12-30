#!/usr/bin/env node
/**
 * 生成扩展图标、校验全平台与三端版本对齐，并打包：
 * - 默认模式（`npm run ext:pack`）：
 *   打包本地开发版至 `dist/dev/ac-bridge-extension.zip`
 * - 商店上架模式（`npm run ext:pack:store` / `--store`）：
 *   生成符合 Microsoft Edge Add-ons 商店审核规范的生产包至
 *   `dist/edge-store/ac-bridge-edge-store-v<version>.zip`（同时生成 `logo-300x300.png`、`promo-440x280.png`）：
 *   1) 移除 localhost / 127.0.0.1 权限与规则；
 *   2) 将 `src/config.js` 的 `STORE_BUILD` 置为 `true`（与开发版一致，默认开启 OJ Cookie 兼容、DeepSeek Cookie 读取及后台静默同步）；
 *   3) 运行 MV3 商店合规扫描（禁 eval / new Function / 远程 script / localhost 残留）；
 *   4) 把同一份商店包同步到网站手动下载入口 `public/downloads/ac-bridge-extension.zip`，
 *      使网页上的「手动下载扩展包」始终与 `LATEST_EXTENSION_VERSION` 一致。
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

import { LATEST_EXTENSION_VERSION } from '../lib/origin-bridge.mjs';
import { WEB_ADAPTERS } from '../lib/origin-adapters/index.mjs';
import { collectAllOriginDomains, findMissingOriginPlatforms } from '../lib/origin-platforms.mjs';
import { PLATFORMS } from '../lib/platforms.js';
import { EXTENSION_VERSION } from '../extensions/ac-bridge/src/config.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const EXT_DIR = path.join(ROOT, 'extensions', 'ac-bridge');
const ICON_DIR = path.join(EXT_DIR, 'icons');
const OUT_ZIP = path.join(ROOT, 'dist', 'dev', 'ac-bridge-extension.zip');
const STORE_OUT_DIR = path.join(ROOT, 'dist', 'edge-store');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([len, name, data, crc]);
}

function encodeRgbaPng(width, height, rgba) {
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const LOGO_SVG_PATH = path.join(ROOT, 'public', 'icons', 'logo.svg');

function buildBinaryTreeIconSvg(size) {
  if (size >= 64 && fs.existsSync(LOGO_SVG_PATH)) {
    return fs.readFileSync(LOGO_SVG_PATH, 'utf8');
  }
  const small = size <= 24;
  const strokeW = small ? 32 : 24;
  const leafR = small ? 32 : 27;
  const midR = small ? 38 : 31;
  const rootR = small ? 44 : 34;
  const deckX = small ? 80 : 92;
  const deckW = small ? 352 : 328;
  const deckH = small ? 48 : 38;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">
  <defs>
    <linearGradient id="bg" x1="20" y1="20" x2="492" y2="492" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#1D173B"/>
      <stop offset="100%" stop-color="#0D0B1A"/>
    </linearGradient>
    <linearGradient id="edge" x1="120" y1="120" x2="392" y2="380" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#A78BFA"/>
      <stop offset="100%" stop-color="#38BDF8"/>
    </linearGradient>
    <linearGradient id="deck" x1="${deckX}" y1="396" x2="${deckX + deckW}" y2="396" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#7C3AED"/>
      <stop offset="50%" stop-color="#3B82F6"/>
      <stop offset="100%" stop-color="#06B6D4"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="116" fill="url(#bg)"/>
  <path d="M256 132 L172 234 M256 132 L340 234 M172 234 L126 322 M172 234 L218 322 M340 234 L294 322 M340 234 L386 322" stroke="url(#edge)" stroke-width="${strokeW}" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="126" cy="322" r="${leafR}" fill="#38BDF8"/>
  <circle cx="218" cy="322" r="${leafR}" fill="#60A5FA"/>
  <circle cx="294" cy="322" r="${leafR}" fill="#818CF8"/>
  <circle cx="386" cy="322" r="${leafR}" fill="#A78BFA"/>
  <circle cx="172" cy="234" r="${midR}" fill="#E0F2FE"/>
  <circle cx="340" cy="234" r="${midR}" fill="#EDE9FE"/>
  <circle cx="256" cy="132" r="${rootR}" fill="#FFFFFF"/>
  <rect x="${deckX}" y="374" width="${deckW}" height="${deckH}" rx="${deckH / 2}" fill="url(#deck)"/>
</svg>`;
}

function renderSvgWithRsvg(svg, width, height) {
  try {
    return execFileSync('rsvg-convert', ['-w', String(width), '-h', String(height)], {
      input: svg,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
}

function blendPixel(rgba, idx, r, g, b, a = 1) {
  const alpha = Math.max(0, Math.min(1, a));
  if (alpha <= 0) return;
  const inv = 1 - alpha;
  rgba[idx] = Math.round(r * alpha + rgba[idx] * inv);
  rgba[idx + 1] = Math.round(g * alpha + rgba[idx + 1] * inv);
  rgba[idx + 2] = Math.round(b * alpha + rgba[idx + 2] * inv);
  rgba[idx + 3] = Math.round(Math.min(255, rgba[idx + 3] + alpha * 255));
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function drawBinaryTreeInRect(rgba, width, height, bx0, by0, badgeSize) {
  const br = badgeSize * (116 / 512);
  const scale = badgeSize / 512;
  const edges = [
    [256, 132, 172, 234],
    [256, 132, 340, 234],
    [172, 234, 126, 322],
    [172, 234, 218, 322],
    [340, 234, 294, 322],
    [340, 234, 386, 322],
  ];
  const circles = [
    [126, 322, 24, [56, 189, 248], 1],
    [218, 322, 24, [96, 165, 250], 1],
    [294, 322, 24, [129, 140, 248], 1],
    [386, 322, 24, [167, 139, 250], 1],
    [172, 234, 28, [224, 242, 254], 1],
    [340, 234, 28, [237, 233, 254], 1],
    [256, 132, 42, [255, 255, 255], 0.16],
    [256, 132, 30, [255, 255, 255], 1],
  ];
  const yStart = Math.max(0, Math.floor(by0));
  const yEnd = Math.min(height - 1, Math.ceil(by0 + badgeSize));
  const xStart = Math.max(0, Math.floor(bx0));
  const xEnd = Math.min(width - 1, Math.ceil(bx0 + badgeSize));

  for (let y = yStart; y <= yEnd; y++) {
    for (let x = xStart; x <= xEnd; x++) {
      const lx = x - bx0;
      const ly = y - by0;
      if (lx < 0 || lx >= badgeSize || ly < 0 || ly >= badgeSize) continue;
      const dx = Math.max(0, br - lx, lx - (badgeSize - 1 - br));
      const dy = Math.max(0, br - ly, ly - (badgeSize - 1 - br));
      const cornerDist = Math.hypot(dx, dy);
      if (cornerDist > br + 0.5) continue;

      const idx = (y * width + x) * 4;
      const t = (lx + ly) / (2 * badgeSize);
      const bgR = Math.round(29 + t * (13 - 29));
      const bgG = Math.round(23 + t * (11 - 23));
      const bgB = Math.round(59 + t * (26 - 59));
      const cov = cornerDist > br - 0.5 ? Math.max(0, br + 0.5 - cornerDist) : 1;
      rgba[idx] = bgR;
      rgba[idx + 1] = bgG;
      rgba[idx + 2] = bgB;
      rgba[idx + 3] = Math.round(255 * cov);

      const ux = lx / scale;
      const uy = ly / scale;
      for (const [x1, y1, x2, y2] of edges) {
        const d = distToSegment(ux, uy, x1, y1, x2, y2);
        if (d <= 10) {
          const et = Math.max(0, Math.min(1, (ux + uy - 240) / 532));
          blendPixel(
            rgba,
            idx,
            Math.round(167 + et * (56 - 167)),
            Math.round(139 + et * (189 - 139)),
            Math.round(250 + et * (248 - 250)),
            d <= 8.5 ? 1 : (10 - d) / 1.5,
          );
        }
      }
      for (const [cx, cy, cr, [r, g, b], a] of circles) {
        const d = Math.hypot(ux - cx, uy - cy);
        if (d <= cr + 1.5) {
          const ca = d <= cr - 0.5 ? a : a * Math.max(0, (cr + 1.5 - d) / 2);
          blendPixel(rgba, idx, r, g, b, ca);
        }
      }
      // 底部甲板圆角条 x:[96,416], y:[376,408], rx:16
      const ddx = Math.max(0, 112 - ux, ux - 400);
      const ddy = Math.max(0, 392 - uy, uy - 392);
      const deckDist = Math.hypot(ddx, ddy);
      if (deckDist <= 17.5) {
        const dt = Math.max(0, Math.min(1, (ux - 96) / 320));
        const dr = dt < 0.5 ? 124 + (dt * 2) * (59 - 124) : 59 + ((dt - 0.5) * 2) * (6 - 59);
        const dg = dt < 0.5 ? 58 + (dt * 2) * (130 - 58) : 130 + ((dt - 0.5) * 2) * (182 - 130);
        const db = dt < 0.5 ? 237 + (dt * 2) * (246 - 237) : 246 + ((dt - 0.5) * 2) * (212 - 246);
        blendPixel(rgba, idx, dr, dg, db, deckDist <= 15.5 ? 1 : (17.5 - deckDist) / 2);
      }
    }
  }
}

function makeIconPng(size) {
  const rendered = renderSvgWithRsvg(buildBinaryTreeIconSvg(size), size, size);
  if (rendered) return rendered;
  const rgba = Buffer.alloc(size * size * 4);
  drawBinaryTreeInRect(rgba, size, size, 0, 0, size);
  return encodeRgbaPng(size, size, rgba);
}

/** 生成 440x280 Edge Add-ons 小宣传图（午夜靛紫渐变网格 + 居中二叉树甲板徽标）。 */
function makePromoTilePng(width = 440, height = 280) {
  const promoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 280" fill="none">
  <defs>
    <linearGradient id="pbg" x1="0" y1="0" x2="440" y2="280" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#1E1842"/>
      <stop offset="55%" stop-color="#121028"/>
      <stop offset="100%" stop-color="#090D1A"/>
    </linearGradient>
    <radialGradient id="pglow" cx="50%" cy="50%" r="48%">
      <stop offset="0%" stop-color="#7C3AED" stop-opacity="0.34"/>
      <stop offset="60%" stop-color="#38BDF8" stop-opacity="0.1"/>
      <stop offset="100%" stop-color="#090D1A" stop-opacity="0"/>
    </radialGradient>
    <pattern id="pgrid" width="24" height="24" patternUnits="userSpaceOnUse">
      <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#94A3B8" stroke-opacity="0.1" stroke-width="1"/>
    </pattern>
    <linearGradient id="ib" x1="20" y1="20" x2="492" y2="492" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#231B47"/>
      <stop offset="100%" stop-color="#0D0B1A"/>
    </linearGradient>
    <linearGradient id="ie" x1="120" y1="120" x2="392" y2="380" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#A78BFA"/>
      <stop offset="100%" stop-color="#38BDF8"/>
    </linearGradient>
    <linearGradient id="id" x1="96" y1="392" x2="416" y2="392" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#7C3AED"/>
      <stop offset="50%" stop-color="#3B82F6"/>
      <stop offset="100%" stop-color="#06B6D4"/>
    </linearGradient>
  </defs>
  <rect width="440" height="280" fill="url(#pbg)"/>
  <rect width="440" height="280" fill="url(#pgrid)"/>
  <rect width="440" height="280" fill="url(#pglow)"/>
  <g transform="translate(154 74) scale(0.2578125)">
    <rect width="512" height="512" rx="116" fill="url(#ib)" stroke="#A78BFA" stroke-opacity="0.32" stroke-width="8"/>
    <path d="M256 132 L172 234 M256 132 L340 234 M172 234 L126 322 M172 234 L218 322 M340 234 L294 322 M340 234 L386 322" stroke="url(#ie)" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="126" cy="322" r="24" fill="#38BDF8"/>
    <circle cx="218" cy="322" r="24" fill="#60A5FA"/>
    <circle cx="294" cy="322" r="24" fill="#818CF8"/>
    <circle cx="386" cy="322" r="24" fill="#A78BFA"/>
    <circle cx="172" cy="234" r="28" fill="#E0F2FE"/>
    <circle cx="340" cy="234" r="28" fill="#EDE9FE"/>
    <circle cx="256" cy="132" r="42" fill="#FFFFFF" opacity="0.16"/>
    <circle cx="256" cy="132" r="30" fill="#FFFFFF"/>
    <rect x="96" y="376" width="320" height="32" rx="16" fill="url(#id)"/>
  </g>
</svg>`;
  const rendered = renderSvgWithRsvg(promoSvg, width, height);
  if (rendered) return rendered;

  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const tx = x / width;
      const ty = y / height;
      let cr = Math.round(30 - tx * 14 - ty * 8);
      let cg = Math.round(24 - tx * 8 - ty * 6);
      let cb = Math.round(66 - tx * 24 - ty * 16);
      if (x % 24 === 0 || y % 24 === 0) {
        cr = Math.min(255, cr + 9);
        cg = Math.min(255, cg + 9);
        cb = Math.min(255, cb + 14);
      }
      rgba[idx] = cr;
      rgba[idx + 1] = cg;
      rgba[idx + 2] = cb;
      rgba[idx + 3] = 255;
    }
  }
  const badgeSize = 132;
  drawBinaryTreeInRect(rgba, width, height, (width - badgeSize) / 2, (height - badgeSize) / 2, badgeSize);
  return encodeRgbaPng(width, height, rgba);
}

function ensureIcons() {
  fs.mkdirSync(ICON_DIR, { recursive: true });
  for (const size of [16, 48, 128]) {
    const file = path.join(ICON_DIR, `icon${size}.png`);
    if (!fs.existsSync(file) || process.argv.includes('--icons')) {
      fs.writeFileSync(file, makeIconPng(size));
      console.log('Generated icon:', path.relative(ROOT, file));
    }
  }
}

function validateParity() {
  const missing = findMissingOriginPlatforms();
  if (missing.length) {
    throw new Error(`lib/origin-platforms.mjs 缺少以下平台注册：${missing.join(', ')}`);
  }
  const missingWebAdapters = PLATFORMS.map((p) => p.id).filter((id) => !WEB_ADAPTERS[id]);
  if (missingWebAdapters.length) {
    throw new Error(`lib/origin-adapters/index.mjs 缺少网页端适配器：${missingWebAdapters.join(', ')}`);
  }

  const manifest = JSON.parse(fs.readFileSync(path.join(EXT_DIR, 'manifest.json'), 'utf8'));
  if (manifest.version !== EXTENSION_VERSION || manifest.version !== LATEST_EXTENSION_VERSION) {
    throw new Error(
      `扩展版本不一致：manifest.json=${manifest.version}, config.js=${EXTENSION_VERSION}, lib/origin-bridge.mjs=${LATEST_EXTENSION_VERSION}`,
    );
  }
  const rules = JSON.parse(fs.readFileSync(path.join(EXT_DIR, 'rules', 'frame-headers.json'), 'utf8'));
  const { domains, hostPatterns, cookieHostPatterns } = collectAllOriginDomains();

  const missingHosts = hostPatterns.filter((p) => !(manifest.host_permissions || []).includes(p));
  if (missingHosts.length) {
    throw new Error(`manifest.json host_permissions 缺少：${missingHosts.join(', ')}`);
  }
  const missingCookieHosts = (cookieHostPatterns || []).filter((p) => !(manifest.host_permissions || []).includes(p));
  if (missingCookieHosts.length) {
    throw new Error(`manifest.json host_permissions 缺少 Cookie 宿主权限：${missingCookieHosts.join(', ')}`);
  }
  const ruleDomains = rules[0]?.condition?.requestDomains || [];
  const missingRuleDomains = domains.filter((d) => !ruleDomains.includes(d));
  if (missingRuleDomains.length) {
    throw new Error(`rules/frame-headers.json requestDomains 缺少：${missingRuleDomains.join(', ')}`);
  }
}

function copyDirFiltered(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === '_metadata' || entry.name === '.DS_Store' || /\.md$/i.test(entry.name)) continue;
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDirFiltered(s, d);
    else fs.copyFileSync(s, d);
  }
}

/** 扫描暂存目录确保完全符合 Edge Add-ons MV3 审核要求（无远程代码、无 eval、无 localhost 权限）。 */
export function auditStoreDirectory(dir) {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  if (manifest.manifest_version !== 3) throw new Error('商店包必须使用 manifest_version: 3');
  if (Object.hasOwn(manifest, 'update_url')) throw new Error('Edge 商店包不得自行指定 update_url');

  const manifestRaw = JSON.stringify(manifest);
  if (/localhost|127\.0\.0\.1/i.test(manifestRaw)) {
    throw new Error('商店包 manifest.json 不能包含 localhost / 127.0.0.1');
  }
  const rulesRaw = fs.readFileSync(path.join(dir, 'rules', 'frame-headers.json'), 'utf8');
  if (/localhost|127\.0\.0\.1/i.test(rulesRaw)) {
    throw new Error('商店包 rules/frame-headers.json 不能包含 localhost / 127.0.0.1');
  }
  const cfgRaw = fs.readFileSync(path.join(dir, 'src', 'config.js'), 'utf8');
  if (!/export const STORE_BUILD = true;/.test(cfgRaw)) {
    throw new Error('商店包 src/config.js 的 STORE_BUILD 必须为 true');
  }
  if (
    !/cookieCompat:\s*true/.test(cfgRaw) ||
    !/deepseekCookieSync:\s*true/.test(cfgRaw) ||
    !/deepseekBgTab:\s*true/.test(cfgRaw)
  ) {
    throw new Error('商店包默认配置必须开启 Cookie 兼容、DeepSeek Cookie 读取与后台静默同步');
  }

  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, entry.name);
      if (entry.isDirectory()) {
        walk(p);
      } else if (/\.(?:md|zip|crx)$/i.test(entry.name)) {
        throw new Error(`商店包不得包含开发文档或安装包 (${path.relative(dir, p)})`);
      } else if (/\.(?:js|mjs|html)$/i.test(entry.name)) {
        const text = fs.readFileSync(p, 'utf8');
        if (/ac-bridge[^\s"'`/]*\.(?:zip|crx)\b|(?:edge|chrome):\/\/extensions\b/i.test(text)) {
          throw new Error(`商店包不得提供站外安装入口 (${path.relative(dir, p)})`);
        }
        if (/\beval\s*\(|new\s+Function\s*\(|document\.write\s*\(/i.test(text)) {
          throw new Error(`商店包检测到禁止的动态代码执行 (${path.relative(dir, p)})`);
        }
        if (/<script\b[^>]*\bsrc\s*=\s*["']https?:\/\//i.test(text)) {
          throw new Error(`商店包检测到禁止的远程脚本引用 (${path.relative(dir, p)})`);
        }
      }
    }
  };
  walk(dir);
}

function packDevZip() {
  fs.mkdirSync(path.dirname(OUT_ZIP), { recursive: true });
  if (fs.existsSync(OUT_ZIP)) fs.unlinkSync(OUT_ZIP);
  execFileSync(
    'zip',
    ['-rq', OUT_ZIP, '.', '-x', '*.DS_Store', '_metadata/*', '_metadata/**', 'EDGE_STORE_LISTING.md'],
    { cwd: EXT_DIR },
  );
  const size = fs.statSync(OUT_ZIP).size;
  console.log(`Packed ${path.relative(ROOT, OUT_ZIP)} (${(size / 1024).toFixed(1)} KB)`);
}

function packStoreBundle() {
  const stageDir = path.join(STORE_OUT_DIR, 'unpacked');
  fs.rmSync(stageDir, { recursive: true, force: true });
  fs.mkdirSync(STORE_OUT_DIR, { recursive: true });
  copyDirFiltered(EXT_DIR, stageDir);

  // 1. 清理 manifest.json 中的本地开发地址
  const manifestPath = path.join(stageDir, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const dropLocal = (arr) => (Array.isArray(arr) ? arr.filter((x) => !/localhost|127\.0\.0\.1/i.test(x)) : arr);
  manifest.host_permissions = dropLocal(manifest.host_permissions);
  manifest.content_scripts = (manifest.content_scripts || []).map((cs) => ({
    ...cs,
    matches: dropLocal(cs.matches),
  }));
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  // 2. 清理 rules/frame-headers.json 中的本地开发域名
  const rulesPath = path.join(stageDir, 'rules', 'frame-headers.json');
  const rules = JSON.parse(fs.readFileSync(rulesPath, 'utf8'));
  for (const r of rules) {
    if (r?.condition?.initiatorDomains) {
      r.condition.initiatorDomains = dropLocal(r.condition.initiatorDomains);
    }
  }
  fs.writeFileSync(rulesPath, `${JSON.stringify(rules, null, 2)}\n`);

  // 3. 切换 src/config.js 为商店模式（STORE_BUILD = true，默认开启全站 Cookie 兼容与 DeepSeek 后台同步）
  const configPath = path.join(stageDir, 'src', 'config.js');
  const cfgSrc = fs.readFileSync(configPath, 'utf8');
  const patchedCfg = cfgSrc.replace(/export const STORE_BUILD = false;/, 'export const STORE_BUILD = true;');
  fs.writeFileSync(configPath, patchedCfg);

  // 4. 运行合规审计
  auditStoreDirectory(stageDir);

  // 5. 生成商店包 ZIP 与 Edge Partner Center 所需图标/宣传图
  const verZip = path.join(STORE_OUT_DIR, `ac-bridge-edge-store-v${manifest.version}.zip`);
  const latestZip = path.join(STORE_OUT_DIR, 'ac-bridge-edge-store.zip');
  for (const z of [verZip, latestZip]) {
    if (fs.existsSync(z)) fs.unlinkSync(z);
  }
  execFileSync('zip', ['-rq', verZip, '.', '-x', '*.DS_Store'], { cwd: stageDir });
  fs.copyFileSync(verZip, latestZip);

  // 6. 网站「手动下载扩展包」入口：与商店包同一份产物，避免版本与合规性不一致
  const publicDownloads = path.join(ROOT, 'public', 'downloads');
  fs.mkdirSync(publicDownloads, { recursive: true });
  const manualZip = path.join(publicDownloads, 'ac-bridge-extension.zip');
  fs.copyFileSync(verZip, manualZip);
  console.log(`Published manual download: ${path.relative(ROOT, manualZip)}`);

  const logo300 = path.join(STORE_OUT_DIR, 'logo-300x300.png');
  const promo440 = path.join(STORE_OUT_DIR, 'promo-440x280.png');
  fs.writeFileSync(logo300, makeIconPng(300));
  fs.writeFileSync(promo440, makePromoTilePng(440, 280));

  const size = fs.statSync(verZip).size;
  console.log(`Packed Edge Store package: ${path.relative(ROOT, verZip)} (${(size / 1024).toFixed(1)} KB)`);
  console.log(`Generated store assets: ${path.relative(ROOT, logo300)}, ${path.relative(ROOT, promo440)}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  ensureIcons();
  validateParity();
  if (process.argv.includes('--store')) {
    packStoreBundle();
  } else {
    packDevZip();
  }
}
