// One-off codemod for the 2.0 type scale (kept to record how it was applied).
// - Text/TextInput imports from react-native move to @/components/ScaledText (1.3× text-size cap).
// - fontSize 10/11 -> 12 (minimum), 24/26/28 -> 22 (screen titles).
// - fontWeight 700/800/900/bold -> 600 (regular, medium and semibold only).
// Run from the expo folder: node scripts/type-scale-codemod.mjs
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOTS = ['app', 'components'];
const SKIP = new Set(['components/ScaledText.tsx']);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith('.tsx')) out.push(p);
  }
  return out;
}

const IMPORT_RE = /import\s*\{([^}]*)\}\s*from\s*['"]react-native['"];?/m;
let changed = 0;

for (const file of ROOTS.flatMap((r) => walk(r))) {
  if (SKIP.has(file)) continue;
  let src = readFileSync(file, 'utf8');
  const before = src;

  const m = src.match(IMPORT_RE);
  if (m) {
    const names = m[1].split(',').map((s) => s.trim()).filter(Boolean);
    const moved = names.filter((n) => n === 'Text' || n === 'TextInput');
    if (moved.length) {
      const rest = names.filter((n) => !moved.includes(n));
      const rnImport = rest.length ? `import {\n  ${rest.join(',\n  ')},\n} from 'react-native';` : '';
      const scaled = `import { ${moved.join(', ')} } from '@/components/ScaledText';`;
      src = src.replace(m[0], [rnImport, scaled].filter(Boolean).join('\n'));
    }
  }

  src = src
    .replace(/fontSize:\s*1[01]\b/g, 'fontSize: 12')
    .replace(/fontSize:\s*(24|26|28)\b/g, 'fontSize: 22')
    .replace(/fontWeight:\s*['"](700|800|900|bold)['"]/g, "fontWeight: '600'");

  if (src !== before) {
    writeFileSync(file, src);
    changed++;
    console.log('updated', file);
  }
}
console.log(`${changed} files updated`);
