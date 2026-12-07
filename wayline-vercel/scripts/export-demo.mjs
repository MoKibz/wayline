import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const web = new URL('../web/', import.meta.url);
const names = ['index.html', 'styles.css', 'map.js', 'routing.js', 'app.js', 'views.js'];
const [page,style,...scripts] = await Promise.all(names.map((name) => readFile(new URL(name,web),'utf8')));
const demo = page.replace('<html lang="en-GB">','<html lang="en-GB" data-preview="true">')
  .replace('<link rel="stylesheet" href="/styles.css">',() => '<style>\n' + style + '\n</style>')
  .replace(/\s*<script src="\/[a-z]+\.js" defer><\/script>/g,'')
  .replace('</body>',() => scripts.map((source) => '<script>\n' + source + '\n</script>').join('\n') + '\n</body>');

await writeFile(resolve(process.argv[2] || 'wayline-demo.html'),demo);
