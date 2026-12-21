export const sourceMember=key=>/^[\p{L}\d_-]+$/u.test(key)?key:JSON.stringify(key);

// The input has already passed JSON.parse. Follow JSON tokens by path, never
// search dialogue for matching text. A missing key points to its owning object.
export function sourceLocation(file,text,wanted) {
  const tokens=text.matchAll(/"(?:\\.|[^"\\])*"|[{}\[\]]|[^\s,:"{}\[\]]+/g);
  const next=()=>tokens.next().value;
  let offset;
  function visit(path,token) {
    if(path===wanted) offset=token.index;
    if(token[0]==='{') {
      for(let k=next();k[0]!=='}';k=next()) {
        const key=JSON.parse(k[0]);
        visit((path?path+'.':'')+sourceMember(key),next());
      }
    } else if(token[0]==='[') {
      let i=0;
      for(let item=next();item[0]!==']';item=next()) visit(path+'['+(i++)+']',item);
    }
  }
  visit('',next());
  if(offset===undefined) return file;
  const lines=text.slice(0,offset).split(/\r\n?|\n/);
  return file+':'+lines.length+':'+(lines.at(-1).length+1);
}
