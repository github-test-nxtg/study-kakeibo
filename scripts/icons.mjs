// assets/icon.svg・icon-small.svg から、アプリに組み込む assets/icon.ico と icon.png を作る。
// 図柄を変えたときだけ手で実行し、できたファイルもコミットする（ビルドのたびには作らない）。
// SVG の描画には E2E テスト用の Chromium を使う: docker compose run --rm e2e npm run icons
import { chromium } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';

const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const SMALL_MAX = 32;

/** 32bit BMP 形式（ICO 用。ファイルヘッダーなし、下の行から順、末尾に透過マスク） */
function toBmp(size, rgba) {
  const maskStride = Math.ceil(size / 32) * 4;
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8); // 画像とマスクを合わせた高さ
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  header.writeUInt32LE(size * size * 4 + maskStride * size, 20);
  const pixels = Buffer.alloc(size * size * 4);
  const mask = Buffer.alloc(maskStride * size);
  for (let y = 0; y < size; y++) {
    const row = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const from = (y * size + x) * 4;
      const to = (row * size + x) * 4;
      pixels[to] = rgba[from + 2];
      pixels[to + 1] = rgba[from + 1];
      pixels[to + 2] = rgba[from];
      pixels[to + 3] = rgba[from + 3];
      if (rgba[from + 3] === 0) mask[row * maskStride + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return Buffer.concat([header, pixels, mask]);
}

function toIco(images) {
  const head = Buffer.alloc(6 + images.length * 16);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, data }, i) => {
    const at = 6 + i * 16;
    head[at] = size % 256; // 256 は 0 と書く決まり
    head[at + 1] = size % 256;
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(data.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map((image) => image.data)]);
}

const large = await readFile('assets/icon.svg', 'utf8');
const small = await readFile('assets/icon-small.svg', 'utf8');
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const images = [];
  for (const size of SIZES) {
    const { rgba, png } = await page.evaluate(async ({ svg, size }) => {
      const img = new Image(size, size);
      img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, size, size);
      return {
        rgba: Array.from(ctx.getImageData(0, 0, size, size).data),
        png: canvas.toDataURL('image/png').split(',')[1],
      };
    }, { svg: size <= SMALL_MAX ? small : large, size });
    // 256px だけ PNG、ほかは古い読み込み方にも対応する BMP（Windows の慣例）
    const pngData = Buffer.from(png, 'base64');
    images.push({ size, data: size === 256 ? pngData : toBmp(size, rgba) });
    if (size === 256) await writeFile('assets/icon.png', pngData);
  }
  const ico = toIco(images);
  await writeFile('assets/icon.ico', ico);
  console.log(`assets/icon.ico (${SIZES.join(', ')}px, ${(ico.length / 1024).toFixed(1)} KB), assets/icon.png`);
} finally {
  await browser.close();
}
