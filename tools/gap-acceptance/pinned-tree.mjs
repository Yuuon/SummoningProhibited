import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,realpathSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {join,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const oldCommit = 'c50b6732462859b19f5c7b1242f884dbd458be6c';
export const worldCommit = '8ea8dccc9cb2efdd25a3bad98874a60f0aa33204';
export const roomCommit = 'c8d3250b95ede0ffd048f3dc2783dccebf8af889';
export const readerCommit = 'e6e1a54b9553ea341e80f2969c397cb11b488cdc';

export function pinnedTree(directory,commit,git='/usr/bin/git') {
  const root = realpathSync(directory)+sep;
  const gitRead = (...args) => execFileSync(git,['-C',root,...args],{stdio:['ignore','pipe','ignore']});
  const blobs = new Map(gitRead('ls-tree','-r','-z',commit).toString('utf8').split('\0').filter(Boolean).map(entry => {
    const split = entry.indexOf('\t');
    const [mode,type,oid] = entry.slice(0,split).split(' ');
    assert.equal(type,'blob');
    return [entry.slice(split+1),{mode,oid}];
  }));
  const cache = new Map();
  function read(path) {
    const blob = blobs.get(path);
    assert(blob && ['100644','100755'].includes(blob.mode),`${commit}: no regular file ${path}`);
    if (!cache.has(path)) cache.set(path,gitRead('cat-file','blob',blob.oid));
    return cache.get(path);
  }
  return {
    root,commit,read,
    url: path => pathToFileURL(join(root,path)),
    checkDisk(path) {
      assert.deepEqual(readFileSync(join(root,path)),read(path),`${commit}: working bytes differ at ${path}`);
    },
    load(path) { return import(pathToFileURL(join(root,path)).href); },
  };
}

// Serve published module bytes in place. The working trees and the raw files
// opened by the producers or by node:test stay read-only.
export function pinModules(trees,{bridge,world} = {}) {
  return registerHooks({
    resolve(specifier,context,next) {
      if (bridge && context.parentURL === bridge.href && specifier.startsWith('../../dist/')) {
        return next(world.url(specifier.slice('../../'.length)).href,context);
      }
      return next(specifier,context);
    },
    load(specifier,context,next) {
      if (!specifier.startsWith('file:')) return next(specifier,context);
      const file = fileURLToPath(specifier);
      const tree = trees.find(tree => file.startsWith(tree.root));
      const path = tree && file.slice(tree.root.length);
      if (!path || !/^(dist|test|tools\/fixed-case|tools\/story-migration)\//.test(path)) return next(specifier,context);
      const format = path.endsWith('.json') ? 'json' : path.endsWith('.mjs') ? 'module' : null;
      return format ? {format,source:tree.read(path),shortCircuit:true} : next(specifier,context);
    },
  });
}
