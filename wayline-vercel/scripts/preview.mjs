import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { handleTfL } from '../server/tfl.js';

const host = '127.0.0.1';
const port = 8421;
const type = { '.html':'text/html', '.css':'text/css', '.js':'text/javascript' };
const staticFiles = new Set(['index.html','styles.css','map.js','routing.js','app.js','views.js']);

createServer(async (incoming,outgoing) => {
  try {
    const url = new URL(incoming.url,'http://' + host + ':' + port);
    if (url.pathname.startsWith('/api/')) {
      const response = await handleTfL(new Request(url,{method:incoming.method}));
      outgoing.writeHead(response.status,Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!staticFiles.has(file)) { outgoing.writeHead(404).end('Page not found.'); return; }
    const content = await readFile(new URL('../web/' + file,import.meta.url));
    outgoing.writeHead(200,{'Content-Type':type[file.slice(file.lastIndexOf('.'))] + '; charset=utf-8'});
    outgoing.end(incoming.method === 'HEAD' ? undefined : content);
  } catch {
    outgoing.writeHead(500).end('Unable to serve the local preview.');
  }
}).listen(port,host,() => console.log('http://' + host + ':' + port));
