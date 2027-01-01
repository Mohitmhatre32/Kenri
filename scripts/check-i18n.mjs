import fs from 'node:fs';
import path from 'node:path';

const i18nDir = path.resolve('apps/web/src/i18n');
const files = fs.readdirSync(i18nDir).filter((f) => f.endsWith('.json')).sort();
if (!files.includes('en.json')) {
  console.error('ERROR: en.json reference locale missing');
  process.exit(1);
}

const ref = JSON.parse(fs.readFileSync(path.join(i18nDir, 'en.json'), 'utf8'));
const refKeys = Object.keys(ref).sort();
let failed = false;
const placeholders = (value) => [...value.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1]).sort();

for (const file of files) {
  const data = JSON.parse(fs.readFileSync(path.join(i18nDir, file), 'utf8'));
  const keys = Object.keys(data).sort();
  let fileFailed = false;
  for (const k of refKeys) {
    if (!(k in data) || typeof data[k] !== 'string' || data[k].trim() === '') {
      console.error(`FAIL ${file}: missing or empty key "${k}"`);
      failed = true;
      fileFailed = true;
      continue;
    }
    if (JSON.stringify(placeholders(data[k])) !== JSON.stringify(placeholders(ref[k]))) {
      console.error(`FAIL ${file}: placeholder mismatch for "${k}"`);
      failed = true;
      fileFailed = true;
    }
  }
  for (const k of keys) {
    if (!(k in ref)) {
      console.error(`FAIL ${file}: extra unknown key "${k}"`);
      failed = true;
      fileFailed = true;
    }
  }
  if (!fileFailed) {
    console.log(`OK   ${file} (${keys.length} keys)`);
  }
}

if (failed) process.exit(1);
