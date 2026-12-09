const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');

const cli = path.join(__dirname, '..', 'node_modules', '@tailwindcss', 'cli', 'dist', 'index.mjs');

if (!fs.existsSync(cli)) {
  console.log('[css] Tailwind CLI no disponible; usando public/css/styles.css ya compilado.');
  process.exit(0);
}

const result = spawnSync(
  process.execPath,
  [cli, '-i', './src/assets/tailwind.css', '-o', './public/css/styles.css', '--minify'],
  { stdio: 'inherit' }
);

process.exit(result.status ?? 1);
