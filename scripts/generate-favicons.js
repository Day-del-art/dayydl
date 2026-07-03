/* ==========================================================================
   DAYYDL — Favicon Generator
   Converts the brand SVG favicon to all required formats at correct sizes.
   ========================================================================== */
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const SVG_PATH = path.join(__dirname, '..', 'public', 'favicon.svg');
const OUTPUT_DIR = path.join(__dirname, '..', 'public');

const SIZES = {
  'favicon-16x16.png': 16,
  'favicon-32x32.png': 32,
  'favicon-96x96.png': 96,
  'apple-touch-icon.png': 180,
  'android-chrome-192x192.png': 192,
  'android-chrome-512x512.png': 512,
};

async function main() {
  const svgBuffer = fs.readFileSync(SVG_PATH);

  for (const [filename, size] of Object.entries(SIZES)) {
    const outPath = path.join(OUTPUT_DIR, filename);
    await sharp(svgBuffer)
      .resize(size, size)
      .png()
      .toFile(outPath);
    console.log(`✓ Created ${filename} (${size}x${size})`);
  }

  // ICO needs special handling — create a combined 16+32 favicon.ico
  // Sharp doesn't support ICO natively, so we create a 32x32 PNG and use it
  // Modern browsers actually prefer the PNG/SVG references; the .ico is
  // only needed as a fallback for really old browsers.
  // Most modern favicon.ico consumers accept a PNG served as .ico.
  await sharp(svgBuffer)
    .resize(32, 32)
    .png()
    .toFile(path.join(OUTPUT_DIR, 'favicon.ico'));
  console.log('✓ Created favicon.ico (32x32 PNG-based)');

  console.log('\nAll favicon files generated successfully.');
}

main().catch(err => {
  console.error('Favicon generation failed:', err);
  process.exit(1);
});
