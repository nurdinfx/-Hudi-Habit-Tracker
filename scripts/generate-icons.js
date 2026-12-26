import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const sourcePath = process.argv[2] || path.join(rootDir, 'assets', 'icon-source.jpg');
const iconsDir = path.join(rootDir, 'public', 'icons');
const splashDir = path.join(rootDir, 'public', 'splash');

if (!fs.existsSync(sourcePath)) {
  console.error(`Source icon not found: ${sourcePath}`);
  process.exit(1);
}

fs.mkdirSync(iconsDir, { recursive: true });
fs.mkdirSync(splashDir, { recursive: true });

// Standard icon sizes (Android, Samsung Internet, Desktop, Favicon, iPad, iPhone)
const standardSizes = [16, 32, 48, 72, 96, 128, 144, 152, 167, 180, 192, 256, 384, 512];

for (const size of standardSizes) {
  await sharp(sourcePath)
    .resize(size, size, { fit: 'cover', position: 'centre' })
    .png({ compressionLevel: 9 })
    .toFile(path.join(iconsDir, `icon-${size}x${size}.png`));
}

// Apple Touch Icon (180x180 opaque PNG with full-bleed background)
await sharp(sourcePath)
  .resize(180, 180, { fit: 'cover', position: 'centre' })
  .flatten({ background: '#090D16' })
  .png({ compressionLevel: 9 })
  .toFile(path.join(iconsDir, 'apple-touch-icon.png'));

// Maskable icons (extra safe-zone padding so Android/Samsung adaptive masks never clip the emblem)
const maskableSizes = [192, 512];
for (const size of maskableSizes) {
  const innerSize = Math.round(size * 0.78);
  const innerBuffer = await sharp(sourcePath)
    .resize(innerSize, innerSize, { fit: 'cover', position: 'centre' })
    .toBuffer();

  // Extract top-left corner color to blend seamlessly with full-bleed background
  await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 9, g: 13, b: 22, alpha: 1 },
    },
  })
    .composite([{ input: innerBuffer, gravity: 'centre' }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(iconsDir, `maskable-${size}x${size}.png`));
}

// Generate iOS / iPadOS Startup Splash Screens
const splashSizes = [
  [1290, 2796], // iPhone 15 Pro Max / 16 Pro Max
  [1179, 2556], // iPhone 15 Pro / 16
  [1170, 2532], // iPhone 13 / 14
  [1125, 2436], // iPhone X / XS / 11 Pro
  [750, 1334],  // iPhone SE
  [1668, 2388], // iPad Pro 11"
  [2048, 2732], // iPad Pro 12.9"
];

for (const [w, h] of splashSizes) {
  const logoSize = Math.round(Math.min(w, h) * 0.34);
  const logo = await sharp(sourcePath)
    .resize(logoSize, logoSize, { fit: 'cover' })
    .toBuffer();

  // Create subtle radial vignette background matching the icon theme
  const svgBg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="g" cx="50%" cy="46%" r="55%">
        <stop offset="0%" stop-color="#132238"/>
        <stop offset="55%" stop-color="#0B1120"/>
        <stop offset="100%" stop-color="#090D16"/>
      </radialGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#g)"/>
    <text x="50%" y="${Math.round(h * 0.5 + logoSize * 0.72)}" font-family="Inter, system-ui, sans-serif" font-size="${Math.round(Math.min(w, h) * 0.048)}" font-weight="700" letter-spacing="${Math.round(Math.min(w, h) * 0.006)}" fill="#E2E8F0" text-anchor="middle">Hudi-Habit-Tracker</text>
    <text x="50%" y="${Math.round(h * 0.5 + logoSize * 0.87)}" font-family="Inter, system-ui, sans-serif" font-size="${Math.round(Math.min(w, h) * 0.023)}" font-weight="500" fill="#64748B" text-anchor="middle">Caadooyinka • Hadafyada • Guusha</text>
  </svg>`;

  // Rounded icon mask for splash emblem
  const roundedMask = Buffer.from(
    `<svg width="${logoSize}" height="${logoSize}"><rect width="${logoSize}" height="${logoSize}" rx="${Math.round(logoSize * 0.23)}" ry="${Math.round(logoSize * 0.23)}" fill="white"/></svg>`
  );
  const roundedLogo = await sharp(logo)
    .composite([{ input: roundedMask, blend: 'dest-in' }])
    .png()
    .toBuffer();

  await sharp(Buffer.from(svgBg))
    .composite([
      {
        input: roundedLogo,
        left: Math.round((w - logoSize) / 2),
        top: Math.round((h - logoSize) / 2 - h * 0.04),
      },
    ])
    .png({ compressionLevel: 9 })
    .toFile(path.join(splashDir, `apple-splash-${w}-${h}.png`));
}

// Copy master source inside assets/ for reference
fs.mkdirSync(path.join(rootDir, 'assets'), { recursive: true });
const masterDest = path.join(rootDir, 'assets', 'icon-source.jpg');
if (path.resolve(sourcePath) !== path.resolve(masterDest)) {
  fs.copyFileSync(sourcePath, masterDest);
}

console.log(`Generated ${standardSizes.length} standard icons, apple-touch-icon, ${maskableSizes.length} maskable icons, and ${splashSizes.length} iOS splash screens.`);
