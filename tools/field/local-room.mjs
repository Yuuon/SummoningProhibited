import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,extname} from 'node:path';
import {createServer} from 'node:http';
import {canvasDriver} from './canvas-driver.mjs';

// Only data varies. Serve the actual release assets unchanged on an ephemeral origin.
export async function open(browser,data,previousDist,hasTouch=false) {
  const mime={'.html':'text/html','.json':'application/json','.mjs':'text/javascript','.css':'text/css',
    '.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
  const server=createServer(async(req,res)=>{
    try {
      if(req.headers.host!=='127.0.0.1:'+server.address().port||req.method!=='GET') throw Error();
      const path=new URL(req.url,'http://127.0.0.1').pathname;
      const file=path==='/'?'/index.html':path;
      const type=mime[extname(file)];
      if(!type||file.includes('..')||!/^\/[a-z0-9_.\/-]+$/i.test(file)) throw Error();
      const url=previousDist?join(previousDist,file):new URL('../../dist'+file,import.meta.url);
      const body=data.get(file)??await readFile(url);
      res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'}).end(body);
    } catch {res.writeHead(404).end()}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const root='http://127.0.0.1:'+server.address().port+'/';
  let page;
  try {
    page=await browser.newPage({hasTouch,viewport:{width:1440,height:810}});
  } catch(error) {
    server.close();
    throw error;
  }
  const ui=canvasDriver(page);
  const {debug,idle}=ui;
  async function enter(preview=false) {
    await page.goto(root+'#trials',{waitUntil:'networkidle'});
    await idle();
    const menu=(await debug()).hits;
    assert(!menu.some(h=>h.id==='entry-trial=field-round'));
    const id=preview?'entry-trial=script-pool':'entry-room';
    const target=preview?root+'?runtime-preview=script-pool':root;
    const {x,y,w,h}=menu.find(h=>h.id===id).cssRect;
    await Promise.all([page.waitForURL(target,{waitUntil:'networkidle'}),page.mouse.click(x+w/2,y+h/2)]);
    await idle();
    assert.equal(page.url(),target);
  }
  const close=async()=>{try {await page.close()} finally {server.close()}};
  return {...ui,root,page,enter,close,useCurrent:()=>{previousDist=null}};
}
