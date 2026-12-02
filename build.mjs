// esbuild で src/ を1ファイルにまとめ、CSS と JS をインライン化した dist/index.html を出力する。
// あわせて Electron 用の dist-electron/main.js・preload.js も出力する。
// 単一HTMLは Artifacts・ブラウザでもそのまま動き、Electron でも同じファイルを読み込む。
import * as esbuild from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const watch = process.argv.includes('--watch');

async function writeHtml(js) {
  const css = await readFile('src/styles.css', 'utf8');
  const template = await readFile('index.template.html', 'utf8');
  const safeJs = js.replace(/<\/script/gi, '<\\/script');
  const html = template.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => safeJs);
  await mkdir('dist', { recursive: true });
  await writeFile('dist/index.html', html);
  console.log(`dist/index.html (${(html.length / 1024).toFixed(1)} KB)`);
}

const options = {
  entryPoints: ['src/main.tsx'],
  bundle: true,
  minify: !watch,
  format: 'iife',
  target: 'es2020',
  jsx: 'automatic',
  write: false,
  define: { 'process.env.NODE_ENV': JSON.stringify(watch ? 'development' : 'production') },
  plugins: [{
    name: 'inline-html',
    setup(build) {
      build.onEnd(async (result) => {
        if (result.errors.length) return;
        await writeHtml(result.outputFiles[0].text);
      });
    },
  }],
};

// Electron のメインプロセスと preload（dist-electron/）。
// better-sqlite3 はネイティブモジュールなので同梱せず、実行時に node_modules から読む。
const electronOptions = {
  entryPoints: { main: 'electron/main.ts', preload: 'electron/preload.ts' },
  outdir: 'dist-electron',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron', 'better-sqlite3'],
  loader: { '.sql': 'text' },
  logLevel: 'warning',
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  const electronCtx = await esbuild.context(electronOptions);
  await electronCtx.watch();
  console.log('watching src/ electron/ ... (dist/index.html をブラウザで開くか、npm run electron で起動してください)');
} else {
  await Promise.all([esbuild.build(options), esbuild.build(electronOptions)]);
  console.log('dist-electron/main.js, dist-electron/preload.js');
}
