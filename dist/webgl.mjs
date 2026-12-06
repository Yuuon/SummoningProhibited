/* The visible canvas has one context: WebGL. Detached bitmap surfaces only make text textures. */
// Keep opening quotes with the following word, and closing punctuation with the previous one.
export function lineBreakUnits(paragraph) {
  return paragraph.match(/(?:[「『《（【]*(?:[\p{Script=Han}\u3000-\u303f\uff00-\uffef]|[^\s\p{Script=Han}\u3000-\u303f\uff00-\uffef]+)[，。！？；：、）》】」』…]*)|\s+/gu) ?? [];
}
const defaults = {size:20,weight:500,color:'#fff',align:'left'};
const family = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif';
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
  let lost=false, program, buffer, white, uSizeLoc=null, vertex=new Float32Array(8192), count=0, active=null;
  let view={x:0,y:0,w:0,h:0}, cssSize={width,height}, currentDpr=1, projectionMode='logical', projSize={width,height}, clipStack=[];
  let cache=new Map(), pages=[], images=new Map();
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
    uSizeLoc=gl.getUniformLocation(program,'u_size');
    gl.uniform2f(uSizeLoc,width,height);
    gl.uniform1i(gl.getUniformLocation(program,'u_texture'),0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    white=texture();
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
  }
  init();
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault(); lost=true; count=0; active=null; clipStack=[];});
  canvas.addEventListener('webglcontextrestored',()=>{
    lost=false; cache=new Map(); pages=[]; clipStack=[]; projectionMode='logical'; projSize={width,height}; init();
    for(const record of images.values()) { record.texture=null; if(record.image.complete&&record.image.naturalWidth) uploadImage(record); }
    onInvalidate();
  });
  function fit(w,h) {
    const scale=Math.min(w/width,h/height);
    const vw=Math.round(scale*width), vh=Math.round(scale*height);
    return {x:Math.floor((w-vw)/2),y:Math.floor((h-vh)/2),w:vw,h:vh};
  }
  function clearClip() {
    if(clipStack.length) { flush(); clipStack=[]; }
    if(!lost) gl.disable(gl.SCISSOR_TEST);
  }
  function applyScissor(box) {
    if(lost) return;
    if(!box) { gl.disable(gl.SCISSOR_TEST); return; }
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(box.x,box.y,box.w,box.h);
  }
  function pushClip(x,y,w,h) {
    if(lost) return;
    flush();
    const cw=canvas.width, ch=canvas.height;
    let fx, fyTop, fw, fh;
    if(projectionMode==='viewport') {
      const sx=cw/Math.max(1,projSize.width), sy=ch/Math.max(1,projSize.height);
      fx=Math.floor(x*sx);
      fyTop=Math.floor(y*sy);
      fw=Math.max(0,Math.ceil((x+w)*sx)-fx);
      fh=Math.max(0,Math.ceil((y+h)*sy)-fyTop);
    } else {
      const sx=view.w/width, sy=view.h/height;
      fx=Math.floor(view.x+x*sx);
      fyTop=Math.floor(view.y+y*sy);
      fw=Math.max(0,Math.ceil(view.x+(x+w)*sx)-fx);
      fh=Math.max(0,Math.ceil(view.y+(y+h)*sy)-fyTop);
    }
    let rx=Math.max(0,Math.min(cw,fx));
    let ry=Math.max(0,Math.min(ch,ch-fyTop-fh));
    let rRight=Math.max(rx,Math.min(cw,fx+fw));
    let rTop=Math.max(ry,Math.min(ch,ch-fyTop));
    let next={x:rx,y:ry,w:Math.max(0,rRight-rx),h:Math.max(0,rTop-ry)};
    const prev=clipStack.at(-1);
    if(prev) {
      const ix=Math.max(prev.x,next.x), iy=Math.max(prev.y,next.y);
      const ir=Math.min(prev.x+prev.w,next.x+next.w), it=Math.min(prev.y+prev.h,next.y+next.h);
      next={x:ix,y:iy,w:Math.max(0,ir-ix),h:Math.max(0,it-iy)};
    }
    clipStack.push(next);
    applyScissor(next);
  }
  function popClip() {
    if(lost||!clipStack.length) return;
    flush();
    clipStack.pop();
    applyScissor(clipStack.at(-1)??null);
  }
  function setProjection(mode='logical') {
    if(lost) return false;
    flush();
    clearClip();
    const w=canvas.width, h=canvas.height;
    if(mode==='viewport') {
      projectionMode='viewport';
      projSize={width:cssSize.width,height:cssSize.height};
      gl.viewport(0,0,w,h);
      if(uSizeLoc) gl.uniform2f(uSizeLoc,projSize.width,projSize.height);
    } else {
      projectionMode='logical';
      projSize={width,height};
      gl.viewport(view.x,h-view.y-view.h,view.w,view.h);
      if(uSizeLoc) gl.uniform2f(uSizeLoc,width,height);
    }
    return true;
  }
  function begin(bg='#151721') {
    if(lost) return false;
    count=0; active=null; clipStack=[];
    const dpr=Math.min(3,Math.max(1,globalThis.devicePixelRatio||1));
    const bounds=canvas.getBoundingClientRect();
    cssSize={width:Math.max(1,Math.round(bounds.width)),height:Math.max(1,Math.round(bounds.height))};
    currentDpr=dpr;
    const w=Math.max(1,Math.round(bounds.width*dpr)),h=Math.max(1,Math.round(bounds.height*dpr));
    if(canvas.width!==w||canvas.height!==h) {canvas.width=w;canvas.height=h;}
    view=fit(w,h);
    if(pages.length>8) {
      for(const p of pages) gl.deleteTexture(p.texture);
      pages=[];cache.clear();
    }
    projectionMode='logical';
    projSize={width,height};
    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0,0,w,h); gl.clearColor(.035,.035,.056,1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.viewport(view.x,h-view.y-view.h,view.w,view.h);
    if(uSizeLoc) gl.uniform2f(uSizeLoc,width,height);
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
  function rect(x,y,w,h,color,alpha=1) {quad(white,x,y,w,h,[0,0,1,1],rgba(color,alpha));}
  function outline(x,y,w,h,color,line=1,alpha=1) {
    rect(x,y,w,line,color,alpha);rect(x,y+h-line,w,line,color,alpha);
    rect(x,y+line,line,h-2*line,color,alpha);rect(x+w-line,y+line,line,h-2*line,color,alpha);
  }
  function line(x1,y1,x2,y2,color,thick=1,alpha=1) {
    if(!ensure(white,48))return;
    const d=Math.hypot(x2-x1,y2-y1)||1, dx=(y2-y1)/d*thick/2,dy=(x1-x2)/d*thick/2,c=rgba(color,alpha);
    v(x1+dx,y1+dy,0,0,c);v(x2+dx,y2+dy,0,0,c);v(x2-dx,y2-dy,0,0,c);
    v(x1+dx,y1+dy,0,0,c);v(x2-dx,y2-dy,0,0,c);v(x1-dx,y1-dy,0,0,c);
  }
  function circle(x,y,r,color,alpha=1) {
    const n=Math.min(56,Math.max(12,Math.ceil(r*1.5))),c=rgba(color,alpha);
    for(let i=0;i<n;i++) {
      const a=i/n*Math.PI*2,b=(i+1)/n*Math.PI*2;
      if(!ensure(white,24)) return;
      v(x,y,0,0,c);v(x+Math.cos(a)*r,y+Math.sin(a)*r,0,0,c);v(x+Math.cos(b)*r,y+Math.sin(b)*r,0,0,c);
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
  function font(opts) { return `${opts.weight||500} ${opts.size||20}px ${opts.family||family}`; }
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
      const words=lineBreakUnits(paragraph);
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
    const maxLines=opts.maxLines??Infinity;
    for(let i=0;i<lines.length&&i<maxLines;i++) {
      if(!lines[i])continue;
      const m=measure(lines[i],opts);
      const start=opts.align==='center'?x-m/2:opts.align==='right'?x-m:x;
      const entry=glyphLine(lines[i],opts);
      if(entry)quad(entry.texture,start-3,y+i*lh,entry.w,entry.h,entry.uv,color);
    }
    return Math.min(lines.length,maxLines)*lh;
  }
  function uploadImage(record) {
    if(lost)return;
    if(!record.image.naturalWidth) { record.status='error'; record.texture=null; return; }
    try {
      let source=record.image;
      // SVGs with a viewBox but no intrinsic width are valid as HTML images;
      // some WebGL implementations reject them as direct uploads.
      if(record.svg) {
        const w=record.sourceWidth||source.naturalWidth, h=record.sourceHeight||source.naturalHeight;
        const raster=bitmap(w,h), draw=raster.getContext('2d');
        draw.imageSmoothingEnabled=false; draw.drawImage(source,0,0,w,h);
        source=raster;
      }
      record.texture=texture(gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
      record.status='loaded';
    } catch {
      record.texture=null;
      record.status='error';
    }
  }
  function ensureImageRecord(src,{sourceWidth,sourceHeight}={}) {
    if(!src||typeof src!=='string') return null;
    let record=images.get(src);
    if(!record) {
      const img=new Image();
      record={
        image:img,
        texture:null,
        status:'loading',
        svg:/\.svg(?:$|[?#])/i.test(src)||src.startsWith('data:image/svg+xml'),
        sourceWidth,
        sourceHeight,
      };
      images.set(src,record);
      img.onload=()=>{uploadImage(record);onInvalidate();};
      img.onerror=()=>{record.texture=null;record.status='error';onInvalidate();};
      img.src=src;
    }
    return record;
  }
  function preloadImage(src,{sourceWidth,sourceHeight}={}) {
    const record=ensureImageRecord(src,{sourceWidth,sourceHeight});
    return record?record.status:'error';
  }
  function getImageStatus(src) {
    if(!src||typeof src!=='string') return 'error';
    const record=images.get(src);
    return record?record.status:'idle';
  }
  function image(src,x,y,w,h,{fit:mode='stretch',alpha=1,sourceWidth,sourceHeight}={}) {
    const record=ensureImageRecord(src,{sourceWidth,sourceHeight});
    if(!record||!record.texture)return false;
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
  function toViewport(eventOrX,y) {
    const bounds=canvas.getBoundingClientRect();
    const fx=(typeof eventOrX==='number'?eventOrX:eventOrX.clientX)-bounds.left;
    const fy=(typeof eventOrX==='number'?y:eventOrX.clientY)-bounds.top;
    if(!bounds.width||!bounds.height)return null;
    if(fx<0||fy<0||fx>=bounds.width||fy>=bounds.height) return null;
    return {x:fx,y:fy};
  }
  function logicalToViewportCss(lx,ly) {
    const bounds=canvas.getBoundingClientRect();
    if(!bounds.width||!bounds.height) return {x:lx,y:ly};
    const r=view.w
      ? {x:view.x*bounds.width/canvas.width,y:view.y*bounds.height/canvas.height,w:view.w*bounds.width/canvas.width,h:view.h*bounds.height/canvas.height}
      : fit(bounds.width,bounds.height);
    return {x:r.x+(lx/width)*r.w,y:r.y+(ly/height)*r.h};
  }
  function getViewport() {
    return {width:cssSize.width,height:cssSize.height,dpr:currentDpr};
  }
  function getProjection() {
    const bounds=canvas.getBoundingClientRect();
    const bw=bounds.width||cssSize.width||width;
    const bh=bounds.height||cssSize.height||height;
    const viewCss=view.w
      ? {x:view.x*bw/Math.max(1,canvas.width),y:view.y*bh/Math.max(1,canvas.height),w:view.w*bw/Math.max(1,canvas.width),h:view.h*bh/Math.max(1,canvas.height)}
      : fit(bw,bh);
    return {
      mode:projectionMode,
      width:projSize.width,
      height:projSize.height,
      cssWidth:cssSize.width,
      cssHeight:cssSize.height,
      dpr:currentDpr,
      scaleX:projectionMode==='viewport'?1:viewCss.w/width,
      scaleY:projectionMode==='viewport'?1:viewCss.h/height,
      offsetX:projectionMode==='viewport'?0:viewCss.x,
      offsetY:projectionMode==='viewport'?0:viewCss.y,
      pixelScaleX:projectionMode==='viewport'?canvas.width/projSize.width:view.w/width,
      pixelScaleY:projectionMode==='viewport'?canvas.height/projSize.height:view.h/height,
      pixelOffsetX:projectionMode==='viewport'?0:view.x,
      pixelOffsetY:projectionMode==='viewport'?0:view.y,
    };
  }
  function end() { flush(); clearClip(); }
  return {
    gl,width,height,begin,end,rect,outline,line,circle,ring,text,measure,image,preloadImage,getImageStatus,
    toLogical,toViewport,logicalToViewportCss,setProjection,pushClip,popClip,getViewport,getProjection,
    get lost(){return lost;},
  };
}
