/* Single WebGL canvas renderer with rich steampunk vector/gradient primitives.
 * Detached bitmap surfaces are only used to rasterize glyph tiles and SVG artwork. */
const defaults = {size:20,weight:500,color:'#fff',align:'left'};
const familySans = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif';
const familySerif = '"Noto Serif SC", "Songti SC", "STSong", "Georgia", "PingFang SC", "Microsoft YaHei", serif';
const familyMono = '"SF Mono", "Menlo", "Consolas", "PingFang SC", monospace';
const shaderSource = {
  vertex: `attribute vec2 a_pos;
attribute vec2 a_uv;
attribute vec4 a_color;
uniform vec2 u_size;
varying vec2 v_uv;
varying vec4 v_color;
void main() {
  v_uv = a_uv; v_color = a_color;
  gl_Position = vec4(a_pos / u_size * vec2(2.0,-2.0) + vec2(-1.0,1.0),0.0,1.0);
}`,
  fragment: `precision mediump float;
uniform sampler2D u_texture;
varying vec2 v_uv;
varying vec4 v_color;
void main() { gl_FragColor = texture2D(u_texture,v_uv) * v_color; }`,
};
const colors = new Map();
function rgba(value, alpha=1) {
  if (Array.isArray(value)) return [value[0],value[1],value[2],(value[3]??1)*alpha];
  if (typeof value!=='string') return [1,1,1,alpha];
  let c=colors.get(value);
  if (!c) {
    let hex=value.trim().replace(/^#/,'');
    if (/^(?:[a-f0-9]{3}|[a-f0-9]{4}|[a-f0-9]{6}|[a-f0-9]{8})$/i.test(hex)) {
      if(hex.length<5) hex=[...hex].map(x=>x+x).join('');
      const parts=hex.match(/../g).map(x=>parseInt(x,16)/255);
      c=[parts[0],parts[1],parts[2],parts[3]??1];
    } else {
      const m = value.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/i);
      c=m?[Number(m[1])/255,Number(m[2])/255,Number(m[3])/255,+(m[4]??1)]:value==='black'?[0,0,0,1]:value==='transparent'?[0,0,0,0]:[1,1,1,1];
    }
    colors.set(value,c);
  }
  return [c[0],c[1],c[2],c[3]*alpha];
}
function bitmap(w,h) {
  if(typeof OffscreenCanvas==='function') return new OffscreenCanvas(w,h);
  const x=document.createElement('canvas'); x.width=w; x.height=h; return x;
}

export function createRenderer(canvas, {width=1440,height=810,onInvalidate=()=>{}}={}) {
  const gl=canvas.getContext('webgl',{alpha:false,antialias:true,depth:false,stencil:false,powerPreference:'low-power'}) ||
    canvas.getContext('experimental-webgl',{alpha:false,antialias:true,depth:false,stencil:false});
  if(!gl) throw new Error('当前浏览器未能开启 WebGL。');
  const maxAtlas=Math.min(2048,gl.getParameter(gl.MAX_TEXTURE_SIZE));
  let lost=false, program, buffer, white, vertex=new Float32Array(32768), count=0, active=null;
  let view={x:0,y:0,w:0,h:0}, cache=new Map(), pages=[], images=new Map();
  const density=2;
  const ink=bitmap(1,1);
  const ctx=ink.getContext('2d',{alpha:true});
  function compile(type,src) {
    const s=gl.createShader(type);
    gl.shaderSource(s,src); gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function texture(filter=gl.NEAREST) {
    const t=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    return t;
  }
  function init() {
    const vs=compile(gl.VERTEX_SHADER,shaderSource.vertex), fs=compile(gl.FRAGMENT_SHADER,shaderSource.fragment);
    program=gl.createProgram(); gl.attachShader(program,vs); gl.attachShader(program,fs);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.deleteShader(vs); gl.deleteShader(fs);
    buffer=gl.createBuffer(); gl.useProgram(program); gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    for(const [name,n,offset] of [['a_pos',2,0],['a_uv',2,8],['a_color',4,16]]) {
      const a=gl.getAttribLocation(program,name);
      gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a,n,gl.FLOAT,false,32,offset);
    }
    gl.uniform2f(gl.getUniformLocation(program,'u_size'),width,height);
    gl.uniform1i(gl.getUniformLocation(program,'u_texture'),0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    white=texture();
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
  }
  init();
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault(); lost=true; count=0; active=null;});
  canvas.addEventListener('webglcontextrestored',()=>{
    lost=false; cache=new Map(); pages=[]; init();
    for(const record of images.values()) { record.texture=null; if(record.image.complete&&record.image.naturalWidth) uploadImage(record); }
    onInvalidate();
  });
  function fit(w,h) {
    const scale=Math.min(w/width,h/height);
    const vw=Math.round(scale*width), vh=Math.round(scale*height);
    return {x:Math.floor((w-vw)/2),y:Math.floor((h-vh)/2),w:vw,h:vh};
  }
  function begin(bg='#111319') {
    if(lost) return false;
    count=0; active=null;
    const dpr=Math.min(3,Math.max(1,globalThis.devicePixelRatio||1));
    const bounds=canvas.getBoundingClientRect();
    const w=Math.max(1,Math.round(bounds.width*dpr)),h=Math.max(1,Math.round(bounds.height*dpr));
    if(canvas.width!==w||canvas.height!==h) {canvas.width=w;canvas.height=h;}
    view=fit(w,h);
    if(pages.length>8) {
      for(const p of pages) gl.deleteTexture(p.texture);
      pages=[];cache.clear();
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0,0,w,h); gl.clearColor(.042,.045,.058,1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.viewport(view.x,h-view.y-view.h,view.w,view.h);
    rect(0,0,width,height,bg);
    return true;
  }
  function flush() {
    if(!lost&&count) {
      gl.bindTexture(gl.TEXTURE_2D,active);
      gl.bufferData(gl.ARRAY_BUFFER,vertex.subarray(0,count),gl.STREAM_DRAW);
      gl.drawArrays(gl.TRIANGLES,0,count/8);
    }
    count=0;
  }
  function ensure(t,countExtra) {
    if(lost) return false;
    if(active!==t) {flush(); active=t;}
    if(count+countExtra>vertex.length) {flush();}
    return true;
  }
  function v(x,y,u,t,c) {
    vertex[count++]=x; vertex[count++]=y; vertex[count++]=u; vertex[count++]=t;
    vertex[count++]=c[0]; vertex[count++]=c[1]; vertex[count++]=c[2]; vertex[count++]=c[3];
  }
  function quad(t,x,y,w,h,uv,c) {
    if(w<=0||h<=0||c[3]<=0||!ensure(t,48)) return;
    const [a,b,d,e]=uv;
    v(x,y,a,b,c);v(x+w,y,d,b,c);v(x+w,y+h,d,e,c);
    v(x,y,a,b,c);v(x+w,y+h,d,e,c);v(x,y+h,a,e,c);
  }
  function quadColors(x,y,w,h,cTL,cTR,cBR,cBL) {
    if(w<=0||h<=0||!ensure(white,48)) return;
    const tl=rgba(cTL), tr=rgba(cTR), br=rgba(cBR), bl=rgba(cBL);
    v(x,y,0,0,tl);v(x+w,y,0,0,tr);v(x+w,y+h,0,0,br);
    v(x,y,0,0,tl);v(x+w,y+h,0,0,br);v(x,y+h,0,0,bl);
  }
  function gradRect(x,y,w,h,topColor,bottomColor,aTop=1,aBottom=aTop) {
    if(w<=0||h<=0||!ensure(white,48)) return;
    const t=rgba(topColor,aTop), b=rgba(bottomColor,aBottom);
    v(x,y,0,0,t);v(x+w,y,0,0,t);v(x+w,y+h,0,0,b);
    v(x,y,0,0,t);v(x+w,y+h,0,0,b);v(x,y+h,0,0,b);
  }
  function hGradRect(x,y,w,h,leftColor,rightColor,aLeft=1,aRight=aLeft) {
    if(w<=0||h<=0||!ensure(white,48)) return;
    const l=rgba(leftColor,aLeft), rt=rgba(rightColor,aRight);
    v(x,y,0,0,l);v(x+w,y,0,0,rt);v(x+w,y+h,0,0,rt);
    v(x,y,0,0,l);v(x+w,y+h,0,0,rt);v(x,y+h,0,0,l);
  }
  function rect(x,y,w,h,color,alpha=1) {quad(white,x,y,w,h,[0,0,1,1],rgba(color,alpha));}
  function outline(x,y,w,h,color,line=1,alpha=1) {
    rect(x,y,w,line,color,alpha);rect(x,y+h-line,w,line,color,alpha);
    rect(x,y+line,line,h-2*line,color,alpha);rect(x+w-line,y+line,line,h-2*line,color,alpha);
  }
  function poly(points,color,alpha=1) {
    if(!points||points.length<3) return;
    const c=rgba(color,alpha);
    if(c[3]<=0) return;
    const [x0,y0]=points[0];
    for(let i=1;i<points.length-1;i++) {
      if(!ensure(white,24)) return;
      const [x1,y1]=points[i], [x2,y2]=points[i+1];
      v(x0,y0,0,0,c); v(x1,y1,0,0,c); v(x2,y2,0,0,c);
    }
  }
  function chamferPoints(x,y,w,h,cut) {
    const k=Math.max(0,Math.min(cut,w/2,h/2));
    return [
      [x+k,y],[x+w-k,y],[x+w,y+k],[x+w,y+h-k],
      [x+w-k,y+h],[x+k,y+h],[x,y+h-k],[x,y+k]
    ];
  }
  function chamferRect(x,y,w,h,cut,color,alpha=1) {
    poly(chamferPoints(x,y,w,h,cut),color,alpha);
  }
  function chamferOutline(x,y,w,h,cut,color,thick=1.5,alpha=1) {
    const pts=chamferPoints(x,y,w,h,cut);
    for(let i=0;i<pts.length;i++) {
      const a=pts[i], b=pts[(i+1)%pts.length];
      line(a[0],a[1],b[0],b[1],color,thick,alpha);
    }
  }
  function line(x1,y1,x2,y2,color,thick=1,alpha=1) {
    if(!ensure(white,48))return;
    const d=Math.hypot(x2-x1,y2-y1)||1, dx=(y2-y1)/d*thick/2,dy=(x1-x2)/d*thick/2,c=rgba(color,alpha);
    v(x1+dx,y1+dy,0,0,c);v(x2+dx,y2+dy,0,0,c);v(x2-dx,y2-dy,0,0,c);
    v(x1+dx,y1+dy,0,0,c);v(x2-dx,y2-dy,0,0,c);v(x1-dx,y1-dy,0,0,c);
  }
  function dashLine(x1,y1,x2,y2,color,thick=1.5,dash=7,gap=5,alpha=1) {
    const dist=Math.hypot(x2-x1,y2-y1);
    if(dist<0.5) return;
    const ux=(x2-x1)/dist, uy=(y2-y1)/dist;
    for(let s=0;s<dist;s+=dash+gap) {
      const e=Math.min(dist,s+dash);
      line(x1+ux*s,y1+uy*s,x1+ux*e,y1+uy*e,color,thick,alpha);
    }
  }
  function polyline(points,color,thick=1.5,alpha=1,closed=false) {
    if(!points||points.length<2) return;
    const last=closed?points.length:points.length-1;
    for(let i=0;i<last;i++) {
      const a=points[i], b=points[(i+1)%points.length];
      line(a[0],a[1],b[0],b[1],color,thick,alpha);
    }
  }
  function circle(x,y,r,color,alpha=1) {
    const n=Math.min(56,Math.max(12,Math.ceil(r*1.5))),c=rgba(color,alpha);
    for(let i=0;i<n;i++) {
      const a=i/n*Math.PI*2,b=(i+1)/n*Math.PI*2;
      if(!ensure(white,24)) return;
      v(x,y,0,0,c);v(x+Math.cos(a)*r,y+Math.sin(a)*r,0,0,c);v(x+Math.cos(b)*r,y+Math.sin(b)*r,0,0,c);
    }
  }
  function ellipse(x,y,rx,ry,color,alpha=1) {
    const n=Math.min(56,Math.max(14,Math.ceil(Math.max(rx,ry)*1.4))),c=rgba(color,alpha);
    for(let i=0;i<n;i++) {
      const a=i/n*Math.PI*2,b=(i+1)/n*Math.PI*2;
      if(!ensure(white,24)) return;
      v(x,y,0,0,c);v(x+Math.cos(a)*rx,y+Math.sin(a)*ry,0,0,c);v(x+Math.cos(b)*rx,y+Math.sin(b)*ry,0,0,c);
    }
  }
  function glow(x,y,rx,ry,color,alpha=1,steps=28) {
    const inner=rgba(color,alpha), outer=[inner[0],inner[1],inner[2],0];
    if(inner[3]<=0||rx<=0||ry<=0) return;
    for(let i=0;i<steps;i++) {
      const a=i/steps*Math.PI*2, b=(i+1)/steps*Math.PI*2;
      if(!ensure(white,24)) return;
      v(x,y,0,0,inner);
      v(x+Math.cos(a)*rx,y+Math.sin(a)*ry,0,0,outer);
      v(x+Math.cos(b)*rx,y+Math.sin(b)*ry,0,0,outer);
    }
  }
  function ring(x,y,r,color,thick=1,alpha=1) {
    const n=Math.min(72,Math.max(16,Math.ceil(r*1.8))),c=rgba(color,alpha),inner=Math.max(0,r-thick);
    for(let i=0;i<n;i++) {
      const a=i/n*Math.PI*2,b=(i+1)/n*Math.PI*2;
      const ox=Math.cos(a), oy=Math.sin(a), px=Math.cos(b), py=Math.sin(b);
      if(!ensure(white,48)) return;
      v(x+ox*r,y+oy*r,0,0,c);v(x+px*r,y+py*r,0,0,c);v(x+px*inner,y+py*inner,0,0,c);
      v(x+ox*r,y+oy*r,0,0,c);v(x+px*inner,y+py*inner,0,0,c);v(x+ox*inner,y+oy*inner,0,0,c);
    }
  }
  function arc(x,y,r,startAngle,endAngle,color,thick=2,alpha=1) {
    const span=endAngle-startAngle;
    if(Math.abs(span)<1e-4||r<=0) return;
    const n=Math.min(64,Math.max(4,Math.ceil(Math.abs(span)*r*0.35)));
    const c=rgba(color,alpha), inner=Math.max(0,r-thick);
    for(let i=0;i<n;i++) {
      const a=startAngle+span*(i/n), b=startAngle+span*((i+1)/n);
      const ox=Math.cos(a), oy=Math.sin(a), px=Math.cos(b), py=Math.sin(b);
      if(!ensure(white,48)) return;
      v(x+ox*r,y+oy*r,0,0,c);v(x+px*r,y+py*r,0,0,c);v(x+px*inner,y+py*inner,0,0,c);
      v(x+ox*r,y+oy*r,0,0,c);v(x+px*inner,y+py*inner,0,0,c);v(x+ox*inner,y+oy*inner,0,0,c);
    }
  }
  function wedge(x,y,r,startAngle,endAngle,color,alpha=1) {
    const span=endAngle-startAngle;
    if(Math.abs(span)<1e-4||r<=0) return;
    const n=Math.min(56,Math.max(4,Math.ceil(Math.abs(span)*r*0.35)));
    const c=rgba(color,alpha);
    for(let i=0;i<n;i++) {
      const a=startAngle+span*(i/n), b=startAngle+span*((i+1)/n);
      if(!ensure(white,24)) return;
      v(x,y,0,0,c);v(x+Math.cos(a)*r,y+Math.sin(a)*r,0,0,c);v(x+Math.cos(b)*r,y+Math.sin(b)*r,0,0,c);
    }
  }
  function gear(x,y,outerR,innerR,teeth=10,rot=0,color='#c89a5b',alpha=1,holeR=0) {
    const c=rgba(color,alpha);
    if(c[3]<=0||teeth<4) return;
    const bodyOuter=innerR;
    const bodyInner=Math.max(0,Math.min(holeR,bodyOuter-1.5));
    const segs=teeth*2;
    for(let i=0;i<segs;i++) {
      const a=rot+i/segs*Math.PI*2, b=rot+(i+1)/segs*Math.PI*2;
      const ca=Math.cos(a), sa=Math.sin(a), cb=Math.cos(b), sb=Math.sin(b);
      if(bodyInner>0.5) {
        if(!ensure(white,48)) return;
        v(x+ca*bodyOuter,y+sa*bodyOuter,0,0,c);v(x+cb*bodyOuter,y+sb*bodyOuter,0,0,c);v(x+cb*bodyInner,y+sb*bodyInner,0,0,c);
        v(x+ca*bodyOuter,y+sa*bodyOuter,0,0,c);v(x+cb*bodyInner,y+sb*bodyInner,0,0,c);v(x+ca*bodyInner,y+sa*bodyInner,0,0,c);
      } else {
        if(!ensure(white,24)) return;
        v(x,y,0,0,c);v(x+ca*bodyOuter,y+sa*bodyOuter,0,0,c);v(x+cb*bodyOuter,y+sb*bodyOuter,0,0,c);
      }
      if(i%2===0) {
        const pad=(b-a)*0.16;
        const a1=a+pad, b1=b-pad;
        if(!ensure(white,48)) return;
        const c1=Math.cos(a), s1=Math.sin(a), c2=Math.cos(b), s2=Math.sin(b);
        const c3=Math.cos(b1), s3=Math.sin(b1), c4=Math.cos(a1), s4=Math.sin(a1);
        v(x+c1*bodyOuter,y+s1*bodyOuter,0,0,c);v(x+c4*outerR,y+s4*outerR,0,0,c);v(x+c3*outerR,y+s3*outerR,0,0,c);
        v(x+c1*bodyOuter,y+s1*bodyOuter,0,0,c);v(x+c3*outerR,y+s3*outerR,0,0,c);v(x+c2*bodyOuter,y+s2*bodyOuter,0,0,c);
      }
    }
    if(bodyInner>2) {
      const spokes=Math.min(6,Math.max(4,Math.round(teeth/3)));
      for(let i=0;i<spokes;i++) {
        const a=rot+i/spokes*Math.PI*2;
        line(x,y,x+Math.cos(a)*bodyInner,y+Math.sin(a)*bodyInner,color,Math.max(1.5,outerR*0.09),alpha);
      }
      circle(x,y,Math.max(2,bodyInner*0.32),color,alpha);
    }
  }
  function font(opts) {
    const fam=opts.family||(opts.serif?familySerif:opts.mono?familyMono:familySans);
    return `${opts.weight||500} ${opts.size||20}px ${fam}`;
  }
  function measure(value,opts={}) {
    ctx.font=font(opts); return ctx.measureText(String(value??'')).width;
  }
  function atlasTile(w,h) {
    let p=pages.at(-1);
    if(p&&p.x+w>maxAtlas){ p.x=0;p.y+=p.row;p.row=0; }
    if(!p||p.y+h>maxAtlas) {
      const t=texture(gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,maxAtlas,maxAtlas,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      p={texture:t,x:0,y:0,row:0}; pages.push(p);
    }
    const loc={p,x:p.x,y:p.y};
    p.x+=w;p.row=Math.max(p.row,h);
    return loc;
  }
  function glyphLine(value,opts) {
    const f=font(opts), key=f+'\n'+value;
    if(cache.has(key)) return cache.get(key);
    const size=opts.size||20;
    const logicalWidth=Math.ceil(measure(value,opts))+6, logicalHeight=Math.ceil(size*1.42)+4;
    const w=logicalWidth*density,h=logicalHeight*density;
    if(w>maxAtlas||h>maxAtlas) return null;
    const {p,x,y}=atlasTile(w,h);
    ink.width=w;ink.height=h;
    ctx.setTransform(density,0,0,density,0,0);ctx.font=f;
    ctx.fillStyle='#fff';ctx.textBaseline='alphabetic';
    const m=ctx.measureText(value), ascent=m.fontBoundingBoxAscent||Math.ceil(size*1.0);
    ctx.fillText(value,3,Math.min(logicalHeight-3,ascent+1));
    gl.bindTexture(gl.TEXTURE_2D,p.texture);
    gl.texSubImage2D(gl.TEXTURE_2D,0,x,y,gl.RGBA,gl.UNSIGNED_BYTE,ink);
    const result={texture:p.texture,w:logicalWidth,h:logicalHeight,uv:[x/maxAtlas,y/maxAtlas,(x+w)/maxAtlas,(y+h)/maxAtlas]};
    cache.set(key,result); return result;
  }
  function text(value,x,y,options={}) {
    if(lost||value==null||value==='')return 0;
    const opts={...defaults,...options};
    const max=Math.min(opts.maxWidth??Infinity,maxAtlas/density-10);
    const lines=[];
    for(const paragraph of String(value).split('\n')) {
      let part='';
      const words=paragraph.match(/[\p{Script=Han}\u3000-\u303f\uff00-\uffef]|[^\s\p{Script=Han}\u3000-\u303f\uff00-\uffef]+|\s+/gu)||[];
      for(const unit of words) {
        if(part&&measure(part+unit,opts)>max) {lines.push(part.trimEnd());part=unit.trimStart();}
        else part+=unit;
        if(part&&measure(part,opts)>max) {
          const large=part;part='';
          for(const c of large) {
            if(part&&measure(part+c,opts)>max){lines.push(part.trimEnd());part='';}
            part+=c;
          }
        }
      }
      lines.push(part.trimEnd());
    }
    const lh=opts.lineHeight??Math.ceil(opts.size*1.47),color=rgba(opts.color,opts.alpha??1);
    const shadowCol=opts.shadow?rgba(typeof opts.shadow==='string'?opts.shadow:'#07080b',(opts.alpha??1)*0.72):null;
    const maxLines=opts.maxLines??Infinity;
    for(let i=0;i<lines.length&&i<maxLines;i++) {
      if(!lines[i])continue;
      const m=measure(lines[i],opts);
      const start=opts.align==='center'?x-m/2:opts.align==='right'?x-m:x;
      const entry=glyphLine(lines[i],opts);
      if(entry) {
        if(shadowCol) quad(entry.texture,start-2,y+i*lh+1.2,entry.w,entry.h,entry.uv,shadowCol);
        quad(entry.texture,start-3,y+i*lh,entry.w,entry.h,entry.uv,color);
      }
    }
    return Math.min(lines.length,maxLines)*lh;
  }
  function uploadImage(record) {
    if(lost||!record.image.naturalWidth)return;
    let source=record.image;
    if(record.svg) {
      const baseW=Math.max(1,record.sourceWidth||source.naturalWidth);
      const baseH=Math.max(1,record.sourceHeight||source.naturalHeight);
      const targetScale=record.pixel?1:Math.min(2,maxAtlas/baseW,maxAtlas/baseH);
      const w=Math.max(1,Math.round(baseW*targetScale)), h=Math.max(1,Math.round(baseH*targetScale));
      const raster=bitmap(w,h), draw=raster.getContext('2d');
      draw.imageSmoothingEnabled=!record.pixel;
      draw.drawImage(source,0,0,w,h);
      source=raster;
    }
    record.texture=texture(record.pixel?gl.NEAREST:gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
  }
  function image(src,x,y,w,h,{fit:mode='stretch',alpha=1,sourceWidth,sourceHeight,pixel=false}={}) {
    let record=images.get(src);
    if(!record) {
      const bitmapImg=new Image();
      record={image:bitmapImg,texture:null,svg:/\.svg(?:$|[?#])/i.test(src)||src.startsWith('data:image/svg+xml'),sourceWidth,sourceHeight,pixel};
      images.set(src,record);
      bitmapImg.onload=()=>{uploadImage(record);onInvalidate();};
      bitmapImg.src=src;
    }
    if(!record.texture)return false;
    const iw=record.sourceWidth||record.image.naturalWidth, ih=record.sourceHeight||record.image.naturalHeight;
    let uv=[0,0,1,1];
    if(mode==='contain') {
      const k=Math.min(w/iw,h/ih); x+=(w-iw*k)/2;y+=(h-ih*k)/2;w=iw*k;h=ih*k;
    } else if(mode==='cover') {
      const k=Math.max(w/iw,h/ih), aw=w/(iw*k),ah=h/(ih*k);
      uv=[(1-aw)/2,(1-ah)/2,(1+aw)/2,(1+ah)/2];
    }
    quad(record.texture,x,y,w,h,uv,[1,1,1,alpha]);
    return true;
  }
  function toLogical(eventOrX,y) {
    const bounds=canvas.getBoundingClientRect();
    const fx=(typeof eventOrX==='number'?eventOrX:eventOrX.clientX)-bounds.left;
    const fy=(typeof eventOrX==='number'?y:eventOrX.clientY)-bounds.top;
    if(!bounds.width||!bounds.height)return null;
    const r=view.w?{x:view.x*bounds.width/canvas.width,y:view.y*bounds.height/canvas.height,w:view.w*bounds.width/canvas.width,h:view.h*bounds.height/canvas.height}:fit(bounds.width,bounds.height);
    if(fx<r.x||fy<r.y||fx>=r.x+r.w||fy>=r.y+r.h) return null;
    return {x:(fx-r.x)*width/r.w,y:(fy-r.y)*height/r.h};
  }
  return {
    gl,width,height,begin,end:flush,
    rect,gradRect,hGradRect,quadColors,outline,
    poly,chamferRect,chamferOutline,
    line,dashLine,polyline,
    circle,ellipse,glow,ring,arc,wedge,gear,
    text,measure,image,toLogical,
    get lost(){return lost;}
  };
}
