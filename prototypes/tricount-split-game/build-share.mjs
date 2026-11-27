// Builds share/the-split-game.html: one file that opens with a double-click
// (no server needed), so it can be emailed or put on a USB stick.
// Run from this folder:  node build-share.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');

// Turn an ES module into a plain function that returns its exports.
function unmodule(src, name) {
  const exported = [];
  const body = src
    .replace(/^import .*$/gm, '')
    .replace(/^export (const|let|function|async function) ([A-Za-z0-9_]+)/gm, (_, kind, id) => { exported.push(id); return `${kind} ${id}`; });
  return `const ${name} = (() => {\n${body}\nreturn { ${exported.join(', ')} };\n})();\n`;
}

const js = [
  '(() => {',
  unmodule(read('./js/config.js'), '__config'),
  'const { CAMPAIGN } = __config;',
  unmodule(read('./js/logic.js'), 'G'),
  unmodule(read('./js/api.js'), '__api'),
  'const { api, isDemo, EMAIL_RE } = __api;',
  read('./js/app.js').replace(/^import .*$/gm, ''),
  '})();',
].join('\n');

const html = read('./index.html')
  .replace('<link rel="stylesheet" href="styles.css">', `<style>\n${read('./styles.css')}\n</style>`)
  .replace('<script type="module" src="js/app.js"></script>', `<script>\n${js.replace(/<\/script/gi, '<\\/script')}\n</script>`);

mkdirSync(new URL('./share/', import.meta.url), { recursive: true });
writeFileSync(new URL('./share/the-split-game.html', import.meta.url), html);
console.log('Wrote share/the-split-game.html (' + Math.round(html.length / 1024) + ' KB)');
