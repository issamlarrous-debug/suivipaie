const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'dist', 'renderer');
fs.mkdirSync(out, { recursive: true });
for (const name of ['index.html', 'style.css']) {
  fs.copyFileSync(path.join(root, 'src', 'renderer', name), path.join(out, name));
}
console.log('Renderer files copied to dist/renderer');
