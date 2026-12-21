export const sourceMember=key=>/^[\p{L}\d_-]+$/u.test(key)?key:JSON.stringify(key);

// Parse with the platform JSON reader first. Index the validated tokens, not
// matching snippets of dialogue (which can be repeated or contain quoted keys).
function location(input,text,offset) {
  if(!Number.isInteger(offset)) return input;
  const lines=text.slice(0,offset).split(/\r\n?|\n/);
  return input+':'+lines.length+':'+(lines.at(-1).length+1);
}

export function readSource(input,text) {
  let draft;
  try {
    draft=JSON.parse(text);
  } catch(error) {
    const pos=/ at position (\d+)/.exec(error.message);
    throw new SyntaxError(location(input,text,pos?Number(pos[1]):null)+' · JSON 语法错误 · '+error.message);
  }
  const tokens=text.matchAll(/"(?:\\.|[^"\\])*"|[{}\[\]]|[^\s,:"{}\[\]]+/g);
  const next=()=>tokens.next().value;
  const offsets=new Map();
  function index(path,t) {
    offsets.set(path,t.index);
    if(t[0]==='{') {
      const keys=new Set();
      for(let k=next();k[0]!=='}';k=next()) {
        const key=JSON.parse(k[0]);
        if(keys.has(key)) throw new SyntaxError(location(input,text,k.index)+' · '+(path||'根字段')+' · 重复字段「'+key+'」');
        keys.add(key);
        // Compiler paths use plain field names and numeric array indices.
        index((path?path+'.':'')+sourceMember(key),next());
      }
    } else if(t[0]==='[') {
      let i=0;
      for(let item=next();item[0]!==']';item=next()) index(path+'['+(i++)+']',item);
    }
  }
  index('',next());
  return {draft,locate:path=>location(input,text,offsets.get(path))};
}
