import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const outDir = path.join(rootDir, 'dist-offline');
const publicAssetsDir = path.join(rootDir, 'public', 'assets');
const outputHtmlPath = path.join(rootDir, 'BrandBridge_离线录屏版.html');

console.log('1/3 Compiling single-bundle IIFE build for offline file:// playback...');
execSync('npx vite build', {
  cwd: rootDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    OFFLINE_SINGLEFILE: '1',
  },
});

const MIME = {
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

console.log('2/3 Inlining all brand & physical label evidence images as Data URIs...');
const inlineAssets = {};
function walkAssets(dir, relPrefix = '/assets') {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    const webKey = `${relPrefix}/${ent.name}`;
    if (ent.isDirectory()) {
      walkAssets(full, webKey);
    } else if (ent.isFile()) {
      const ext = path.extname(ent.name).toLowerCase();
      const mime = MIME[ext];
      if (!mime) continue;
      const b64 = fs.readFileSync(full).toString('base64');
      inlineAssets[webKey] = `data:${mime};base64,${b64}`;
    }
  }
}
walkAssets(publicAssetsDir);

const builtAssetsDir = path.join(outDir, 'assets');
const assetFiles = fs.readdirSync(builtAssetsDir);
const cssFile = assetFiles.find((f) => f.endsWith('.css'));
const jsFile = assetFiles.find((f) => f.endsWith('.js'));

if (!cssFile || !jsFile) {
  throw new Error(`Expected 1 CSS and 1 JS bundle in ${builtAssetsDir}, found: ${assetFiles.join(', ')}`);
}

const cssContent = fs.readFileSync(path.join(builtAssetsDir, cssFile), 'utf-8');
const jsContent = fs
  .readFileSync(path.join(builtAssetsDir, jsFile), 'utf-8')
  .replace(/<\/script/gi, '<\\/script');

const faviconDataUri = inlineAssets['/assets/mistleaf/logo.svg'] || '';
const assetsJsonSafe = JSON.stringify(inlineAssets).replace(/<\/script/gi, '<\\/script');

const finalHtml = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#F7F8F7" />
    <title>BrandBridge 港桥智店 — 跨境品牌入港合规与建站工作台（离线录屏单文件版）</title>
    <link rel="icon" type="image/svg+xml" href="${faviconDataUri}" />
    <style>${cssContent}</style>
    <script>window.__BRANDBRIDGE_INLINE_ASSETS__ = ${assetsJsonSafe};</script>
  </head>
  <body class="bg-[#F7F8F7] text-[#141916] antialiased selection:bg-[#16382E] selection:text-white">
    <div id="root"></div>
    <script>${jsContent}</script>
  </body>
</html>
`;

console.log('3/3 Writing standalone offline HTML file...');
fs.writeFileSync(outputHtmlPath, finalHtml, 'utf-8');
const sizeMb = (fs.statSync(outputHtmlPath).size / (1024 * 1024)).toFixed(2);
console.log(`Done! Generated ${outputHtmlPath} (${sizeMb} MB, ${Object.keys(inlineAssets).length} inlined images).`);
