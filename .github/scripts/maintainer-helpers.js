const fs = require('node:fs');
const path = require('node:path');

function loadCoiHandles(coiPath = path.join(process.cwd(), '.github', 'coi.json')) {
  const parsed = JSON.parse(fs.readFileSync(coiPath, 'utf8'));
  if (!Array.isArray(parsed.handles) || !parsed.handles.every((handle) => typeof handle === 'string')) {
    throw new TypeError('COI configuration must contain a handles array of strings.');
  }
  return new Set(parsed.handles.map((handle) => handle.toLowerCase()));
}

async function isMaintainerOrCoi(login, coiHandles, isMaintainer) {
  if (typeof login !== 'string' || !login.trim()) return false;
  if (coiHandles.has(login.toLowerCase())) return true;
  return isMaintainer(login);
}

module.exports = { isMaintainerOrCoi, loadCoiHandles };
