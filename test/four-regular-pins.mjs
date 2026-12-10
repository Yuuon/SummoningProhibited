import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const workspace=fileURLToPath(new URL('../',import.meta.url));
export const legacyCommit='e6e1a54b9553ea341e80f2969c397cb11b488cdc';
export const worldCommit='760060930346bb62c7b172e67435ce65fb14bad8';
const gapCommit='af1a20e2a2e67a0dac75037826882e1761050104';
const consumerPath='tools/fixed-case/consumer.mjs';
const prefix='four-regular://';

// Use the audited tree reader without checking out or reading a parallel worktree.
export async function pinnedConsumers({worldRef=worldCommit}={}) {
  const bytes=execFileSync('/usr/bin/git',['-C',workspace,'show',gapCommit+':tools/gap-acceptance/pinned-tree.mjs'],
    {stdio:['ignore','pipe','ignore']});
  const {pinnedTree}=await import('data:text/javascript;base64,'+bytes.toString('base64'));
  const legacy=pinnedTree(workspace,legacyCommit);
  const world=worldRef===null?{read:path=>readFileSync(join(workspace,path))}:pinnedTree(workspace,worldRef);
  const worldHost='world-'+(worldRef??'working-copy');
  const hooks=registerHooks({
    resolve(specifier,context,next) {
      if(specifier.startsWith(prefix)) return {url:specifier,shortCircuit:true};
      if(context.parentURL?.startsWith(prefix)&&specifier.startsWith('.')) {
        return {url:new URL(specifier,context.parentURL).href,shortCircuit:true};
      }
      return next(specifier,context);
    },
    load(url,context,next) {
      if(!url.startsWith(prefix)) return next(url,context);
      const {hostname,pathname}=new URL(url), path=pathname.slice(1);
      const tree=hostname===worldHost&&path!==consumerPath?world:legacy;
      return {format:path.endsWith('.json')?'json':'module',source:tree.read(path),shortCircuit:true};
    },
  });
  try {
    const [old,current]=await Promise.all(['legacy',worldHost].map(name=>import(prefix+name+'/'+consumerPath)));
    return {legacyConsumer:old.createFixedCaseConsumer,worldConsumer:current.createFixedCaseConsumer};
  } finally {
    hooks.deregister();
  }
}
