// Cuts the guide's character down to a light waist-up picture per expression.
//   cd frontend && node scripts/build-mascot.cjs
// Source art: docs/mascotte. Output: public/mascotte/<mood>.webp, all at the
// same scale, cut on the apron so they sit on the tour card's progress bar.
// Adding a mood: list it here and in `MascotMood` (tour-definitions.ts).
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const SOURCE = path.resolve(__dirname, '../../docs/mascotte');
const OUTPUT = path.resolve(__dirname, '../public/mascotte');
const HEIGHT = 288; // shown at 96px, sharp up to 3x screens
const WAIST = 0.6; // share of a thigh-length figure kept, from the hair down

const MOODS = [
  'complicite',
  'concentration',
  'determination',
  'doute',
  'embarras',
  'emerveillement',
  'enthousiasme',
  'fierte',
  'inquietude',
  'joie',
  'perplexite',
  'reflexion',
  'soulagement',
  'surprise',
];

// Bounding box of what is really drawn: the exports carry near-transparent
// dust up to their edges, which a plain trim would keep.
async function figureBox(file) {
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let [left, top, right, bottom] = [info.width, info.height, 0, 0];
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * info.channels + 3] > 40) {
        left = Math.min(left, x);
        right = Math.max(right, x + 1);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
      }
    }
  }
  return { left, top, width: right - left, height: bottom - top };
}

async function render(source, mood, figureShare = 1) {
  const file = path.join(SOURCE, source);
  const box = await figureBox(file);
  await sharp(file)
    .extract({ ...box, height: Math.round(box.height * figureShare * WAIST) })
    .resize({ height: HEIGHT })
    .webp({ quality: 82, alphaQuality: 90 })
    .toFile(path.join(OUTPUT, `${mood}.webp`));
}

async function main() {
  fs.mkdirSync(OUTPUT, { recursive: true });
  await Promise.all(MOODS.map((mood) => render(`plans-americains/${mood}.png`, mood)));
  // The waving pose is drawn full length, so its thighs stop at about 3/4.
  await render('facturele-humain.png', 'salut', 0.75);
}

main();
