import {createServer} from 'node:http';
import {readFile,readdir} from 'node:fs/promises';
import {extname,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const mime = {
  '.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8',
  '.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp',
};
const security = {
  'Cache-Control':'no-store',
  'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'X-Content-Type-Options':'nosniff',
};

async function files(root,path = '') {
  const output = [];
  for (const entry of await readdir(join(root,path),{withFileTypes:true})) {
    if (!/^[a-z0-9][a-z0-9._-]*$/i.test(entry.name)) continue;
    const relative = path+entry.name;
    if (entry.isDirectory()) output.push(...await files(root,relative+'/'));
    else if (entry.isFile() && mime[extname(entry.name)]) output.push(relative);
  }
  return output;
}

export async function serveIsolatedLegacy(directory,port = 42871) {
  if (!Number.isSafeInteger(port) || port < 0 || port > 65535) throw new TypeError('Invalid loopback port');
  const root = resolve(directory);
  const entries = await files(root);
  const routes = new Map(entries.map(path => ['/'+path,path]));
  const mounts = ['legacy','source-observation'].filter(mount =>
    routes.has('/'+mount+'/index.html') && routes.has('/'+mount+'/catalog.json'));
  if (mounts.length!==1) {
    throw new Error('Expected a generated isolated catalog directory');
  }
  const mount = mounts[0];
  routes.set('/'+mount+'/',mount+'/index.html');
  const server = createServer(async (request,response) => {
    const host = `127.0.0.1:${server.address().port}`;
    if (request.headers.host !== host || !['GET','HEAD'].includes(request.method)) {
      response.writeHead(403,security).end();
      return;
    }
    const pathname = request.url?.split('?')[0];
    const path = routes.get(pathname);
    if (!path) {
      response.writeHead(404,security).end();
      return;
    }
    try {
      const body = await readFile(join(root,path));
      response.writeHead(200,{...security,'Content-Type':mime[extname(path)],'Content-Length':body.byteLength});
      response.end(request.method === 'HEAD' ? undefined : body);
    } catch (error) {
      response.writeHead(error.code === 'ENOENT' ? 404 : 500,security).end();
    }
  });
  await new Promise((resolve,reject) => {
    server.once('error',reject);
    server.listen(port,'127.0.0.1',() => { server.off('error',reject); resolve(); });
  });
  return {server,url:`http://127.0.0.1:${server.address().port}/${mount}/`};
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [directory,port] = process.argv.slice(2);
  serveIsolatedLegacy(directory,port === undefined ? undefined : Number(port))
    .then(({url}) => process.stdout.write(url+'\n')).catch(error => {
      process.stderr.write(error.message+'\n');
      process.exitCode = 1;
    });
}
