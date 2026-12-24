// Draws every app icon and splash image from the shapes below. Only needed when the logo changes:
//   node Mobile/resources/make-icons.mjs      (uses Playwright's Chromium; see README "Changing the icon")
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), res = join(root, 'android/app/src/main/res');
const green = '#173e33', cream = '#efe5cd', night = '#151a3b';
const club = (color, size) => `<g transform="translate(${50 - size / 2} ${50 - size / 2}) scale(${size / 100})" fill="${color}"><circle cx="50" cy="27" r="25"/><circle cx="25" cy="57" r="25"/><circle cx="75" cy="57" r="25"/><path d="M42 45h16v28c2 12 8 19 16 25H26c8-6 14-13 16-25z"/></g>`;
const svg = (w, h, bg, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 100 100">${body}</svg><style>*{margin:0}svg{display:block}body{background:${bg}}</style>`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), page = await browser.newPage();
async function draw(file, w, h, bg, body) {
  await page.setViewportSize({ width: w, height: h }); await page.setContent(svg(w, h, bg, body));
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, await page.screenshot({ omitBackground: bg === 'transparent' }));
}
for (const [density, scale] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  const dir = join(res, `mipmap-${density}`), legacy = 48 * scale, layer = 108 * scale;
  await draw(join(dir, 'ic_launcher.png'), legacy, legacy, 'transparent', `<rect width="100" height="100" rx="20" fill="${green}"/>${club(cream, 56)}`);
  await draw(join(dir, 'ic_launcher_round.png'), legacy, legacy, 'transparent', `<circle cx="50" cy="50" r="50" fill="${green}"/>${club(cream, 52)}`);
  // Adaptive icon: phones crop this layer to a circle or square, so the club stays in the middle.
  await draw(join(dir, 'ic_launcher_foreground.png'), layer, layer, 'transparent', club(cream, 36));
}
for (const dir of (await readdir(res)).filter(name => /^drawable-(land|port)-/.test(name))) await rm(join(res, dir), { recursive: true });
await draw(join(res, 'drawable-xxhdpi/splash_club.png'), 360, 360, 'transparent', club(cream, 100)); // drawable/splash.xml centres it
const assets = join(root, 'ios/App/App/Assets.xcassets');
await draw(join(assets, 'AppIcon.appiconset/AppIcon-512@2x.png'), 1024, 1024, green, club(cream, 56));
for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) await draw(join(assets, 'Splash.imageset', name), 2732, 2732, night, club(cream, 14));
await draw(join(root, 'resources/play-store-icon-512.png'), 512, 512, green, club(cream, 56));
await browser.close();
