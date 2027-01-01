// Renders every app icon (web, Android, iOS) from the single drawing below.
//   cd frontend && node scripts/build-icons.cjs
// Splash screens are separate artwork and are not touched here.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..');
const LIGHT = '#5E3620'; // top-left half
const DARK = '#3E2114'; // bottom-right half
const SHEET = '#22110A';
const OUTLINE = '#8A5A3C';
const FOLD = '#F8C9A0';
const LETTER = '#F3934A';

const split = `<rect width="512" height="512" fill="${LIGHT}"/>
  <polygon points="512,0 512,512 0,512" fill="${DARK}"/>`;

// Sheet of paper with its dog-eared corner and the F, centred on 256,256.
const sheet = (scale) => `<g transform="translate(256,256) scale(${scale}) translate(-256,-236)">
    <path d="M186 86 H310 L346 122 V366 a20 20 0 0 1 -20 20 H186 a20 20 0 0 1 -20 -20 V106 a20 20 0 0 1 20 -20 Z" fill="${SHEET}" stroke="${OUTLINE}" stroke-width="4"/>
    <path d="M310 86 L346 122 H318 a8 8 0 0 1 -8 -8 Z" fill="${FOLD}"/>
    <path d="M208 140 h114 a8 8 0 0 1 8 8 v28 a8 8 0 0 1 -8 8 h-78 v50 h48 a8 8 0 0 1 8 8 v28 a8 8 0 0 1 -8 8 h-48 v46 a8 8 0 0 1 -8 8 h-28 a8 8 0 0 1 -8 -8 V148 a8 8 0 0 1 8 -8 Z" fill="${LETTER}"/>
  </g>`;

const svg = (
  body,
  clip = '',
) => `<svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
  ${clip ? `<clipPath id="c">${clip}</clipPath>\n  <g clip-path="url(#c)">` : '<g>'}
  ${body}
  </g>
</svg>
`;

const square = svg(split + sheet(1.2));
const rounded = svg(split + sheet(1.2), '<rect width="512" height="512" rx="112"/>');
const round = svg(split + sheet(1.05), '<circle cx="256" cy="256" r="256"/>');
// Maskable: everything that matters stays inside the central 80% circle.
const maskable = svg(split + sheet(1.05));
// Tab-size icons: the sheet fills more of the square so the F stays readable.
const tiny = svg(split + sheet(1.5), '<rect width="512" height="512" rx="96"/>');

const png = (source, size, opaque = false) => {
  const image = sharp(Buffer.from(source), { density: (72 * Math.max(size, 512)) / 512 }).resize(
    size,
    size,
  );
  return (opaque ? image.flatten({ background: DARK }).removeAlpha() : image).png().toBuffer();
};

async function ico(sizes) {
  const images = await Promise.all(sizes.map((size) => png(size <= 48 ? tiny : rounded, size)));
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  sizes.forEach((size, i) => {
    const at = 6 + 16 * i;
    header.writeUInt8(size % 256, at);
    header.writeUInt8(size % 256, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(images[i].length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += images[i].length;
  });
  return Buffer.concat([header, ...images]);
}

async function main() {
  const write = (file, data) => {
    const target = path.join(ROOT, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  };

  write('public/v5_square.svg', square);
  write('public/v5_maskable.svg', maskable);
  write('public/favicon.ico', await ico([16, 32, 48, 64, 128, 256]));
  for (const [file, source, size, opaque] of [
    ['public/favicon-16x16.png', tiny, 16],
    ['public/favicon-32x32.png', tiny, 32],
    ['public/fav_16.png', tiny, 16],
    ['public/fav_32.png', tiny, 32],
    ['public/fav_48.png', tiny, 48],
    ['public/v5_16_preview.png', tiny, 160],
    ['public/maskable_circle_preview.png', round, 512],
    ['public/android-chrome-192x192.png', rounded, 192],
    ['public/android-chrome-512x512.png', rounded, 512],
    ['public/android-chrome-maskable-512x512.png', maskable, 512, true],
    ['public/apple-touch-icon.png', square, 180, true],
    ['assets/icon.png', square, 1024, true],
    // iOS applies its own corner mask and rejects transparency.
    ['ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', square, 1024, true],
  ]) {
    write(file, await png(source, size, opaque));
  }

  // Android adaptive icon: a 108dp canvas of which the launcher shows the
  // central 72dp, hence the smaller sheet. Legacy icons are 48dp.
  const densities = { ldpi: 0.75, mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [name, factor] of Object.entries(densities)) {
    const dir = `android/app/src/main/res/mipmap-${name}`;
    write(`${dir}/ic_launcher_background.png`, await png(svg(split), 108 * factor, true));
    write(`${dir}/ic_launcher_foreground.png`, await png(svg(sheet(0.72)), 108 * factor));
    write(`${dir}/ic_launcher.png`, await png(rounded, 48 * factor));
    write(`${dir}/ic_launcher_round.png`, await png(round, 48 * factor));
  }
}

main();
