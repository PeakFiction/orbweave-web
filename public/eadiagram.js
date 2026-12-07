/* ---------------------------------------------------------------------------
   Diagram map (ArchiMate-style).
   In architecture mode the Map is drawn as nested, titled boxes with
   rectangular component cards inside, built from the "is part of" links
   (Aggregation / Composition). Nothing floats, nothing needs dragging.
   Containment is shown by the boxes, so those lines are not drawn.
   Other connections show when something is selected or hovered; until then
   a single dashed line with a count links the big boxes.
   The free-floating layout is kept untouched and one click away.
   --------------------------------------------------------------------------- */
const EA_CW=158,EA_CH=46,EA_G=10,EA_PAD=14,EA_HEAD=28,EA_FONT=11;
const EA_L={on:false,lay:new Map(),boxes:[],par:new Map(),kids:new Map(),top:new Map(),summ:[],hits:[],
  free:new WeakMap(),tags:[],pend:[],pills:[],sig:'',all:false,camD:null,camF:null,fitKey:null,bounds:null};

const eaDiagramOn=()=>!!(eaCfg.on&&eaCfg.diagram&&viewMode==='map');
/* positions written to the file are always the free layout, never the computed one */
function eaSavedPos(e,k){const f=EA_L.on?EA_L.free.get(e):null;return f?f[k]:e[k];}

/* ---------------- layout ---------------- */
function eaGridCols(n){return Math.max(1,Math.min(8,Math.ceil(Math.sqrt(n*.7))));}
/* shelf packing: items [{w,h}] into rows no wider than maxW; sets it.x / it.y; returns {w,h} */
function eaShelf(items,maxW,gap){
  let x=0,y=0,rh=0,w=0;
  for(const it of items){
    if(x>0&&x+it.w>maxW){y+=rh+gap;x=0;rh=0;}
    it.x=x;it.y=y;x+=it.w+gap;rh=Math.max(rh,it.h);w=Math.max(w,x-gap);
  }
  return {w,h:items.length?y+rh:0};
}
function eaLayout(){
  const lay=new Map(),boxes=[],par=new Map(),kids=new Map(),top=new Map();
  const vis=new Map();for(const e of entries)if(e.vis)vis.set(e.id,e);
  for(const [pid,w] of eaParents())if(vis.has(pid)&&vis.has(w.id))par.set(pid,w.id);
  for(const id of [...par.keys()]){ /* break cycles */
    const seen=new Set([id]);let c=id;
    while(par.has(c)){c=par.get(c);if(seen.has(c)){par.delete(id);break;}seen.add(c);}
  }
  const byName=(a,b)=>label(a).localeCompare(label(b),undefined,{numeric:true,sensitivity:'base'});
  for(const [pid,wid] of par){if(!kids.has(wid))kids.set(wid,[]);kids.get(wid).push(vis.get(pid));}
  for(const l of kids.values())l.sort(byName);
  const size=new Map();
  const measure=e=>{
    if(size.has(e.id))return size.get(e.id);
    const ks=kids.get(e.id);
    if(!ks){const s={w:EA_CW,h:EA_CH,leaf:true};size.set(e.id,s);return s;}
    const leaves=ks.filter(k=>!kids.has(k.id)),subs=ks.filter(k=>kids.has(k.id));
    const cols=eaGridCols(leaves.length),rows=Math.ceil(leaves.length/cols);
    const gw=leaves.length?cols*(EA_CW+EA_G)-EA_G:0,gh=leaves.length?rows*(EA_CH+EA_G)-EA_G:0;
    const items=subs.map(k=>{const m=measure(k);return {e:k,w:m.w,h:m.h};});
    let area=0,mw=0;for(const it of items){area+=it.w*it.h;mw=Math.max(mw,it.w);}
    const tw=Math.max(gw,mw,Math.sqrt(area)*1.45);
    const pk=eaShelf(items,tw,EA_G);
    const cw=Math.max(gw,pk.w),ch=gh+(gh&&pk.h?EA_G:0)+pk.h;
    const titleW=label(e).length*7.2+64;
    const s={w:Math.max(cw+2*EA_PAD,titleW),h:EA_HEAD+EA_PAD*.6+ch+EA_PAD,leaf:false,cols,leaves,items,gh,gw};
    size.set(e.id,s);return s;
  };
  const put=(e,x,y,depth,topId)=>{ /* x,y top-left */
    const s=measure(e);
    top.set(e.id,topId);
    lay.set(e.id,{x:x+s.w/2,y:y+s.h/2,w:s.w,h:s.h,box:!s.leaf,depth,tx:x,ty:y});
    if(s.leaf)return;
    boxes.push({e,x,y,w:s.w,h:s.h,depth,title:label(e),color:nodeColor(e),n:kids.get(e.id).length});
    const ox=x+EA_PAD,oy=y+EA_HEAD+EA_PAD*.6;
    s.leaves.forEach((k,i)=>put(k,ox+(i%s.cols)*(EA_CW+EA_G),oy+Math.floor(i/s.cols)*(EA_CH+EA_G),depth+1,topId));
    const sy=oy+s.gh+(s.gh&&s.items.length?EA_G:0);
    for(const it of s.items)put(it.e,ox+it.x,sy+it.y,depth+1,topId);
  };
  const roots=[...vis.values()].filter(e=>!par.has(e.id)).sort(byName);
  const rootBoxes=roots.filter(e=>kids.has(e.id)),loose=roots.filter(e=>!kids.has(e.id));
  const items=rootBoxes.map(e=>{const m=measure(e);return {e,w:m.w,h:m.h};});
  let area=0,mw=0;for(const it of items){area+=it.w*it.h;mw=Math.max(mw,it.w);}
  const looseN=loose.length;
  const maxW=Math.max(mw,Math.sqrt(area+looseN*(EA_CW*EA_CH))*1.9,EA_CW*4);
  const pk=eaShelf(items,maxW,34);
  for(const it of items)put(it.e,it.x,it.y,0,it.e.id);
  /* parentless, childless entries: one labelled bank per category */
  let by=pk.h+(pk.h?60:0);
  /* ...grouped by domain first (Business, Application, Data, Technology), then by category inside it */
  const groups=new Map(),DOMS=EA.DOMAINS.map(d=>d[0]).concat('');
  for(const e of loose){const k=(e.domain||'')+'|'+e.type;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(e);}
  const typeIdx=id=>{const i=types.findIndex(t=>t.id===id);return i<0?1e6:i;};
  const bankItems=[...groups.entries()].sort(([a],[b])=>{const [da,ta]=a.split('|'),[db,tb]=b.split('|');return DOMS.indexOf(da)-DOMS.indexOf(db)||typeIdx(ta)-typeIdx(tb);}).map(([k,list])=>{
    const [dom,ty]=[k.slice(0,k.indexOf('|')),k.slice(k.indexOf('|')+1)];
    list.sort(byName);
    const cols=Math.max(1,Math.min(10,Math.ceil(Math.sqrt(list.length*.9)))),rows=Math.ceil(list.length/cols);
    const tp=typeById.get(ty)||(ty===''?domainType(dom||'business'):(types[0]||FALLBACK_TYPE));
    const dn=dom?EA.DOMAIN[dom].name:'No domain';
    const title=ty===''?`${dn} · No category`:`${dom?dn+' · ':''}${eaPlural(tp.name||'Other')}`;
    return {list,cols,tp:dom&&ty===''?Object.assign({},tp,{color:EA.DOMAIN[dom].color}):(ty===''?Object.assign({},tp,{color:'#a8b3cf'}):tp),title,w:cols*(EA_CW+EA_G)-EA_G+2*EA_PAD,h:EA_HEAD+EA_PAD*.6+rows*(EA_CH+EA_G)-EA_G+EA_PAD};
  });
  const bp=eaShelf(bankItems,Math.max(maxW,EA_CW*4),34);
  for(const b of bankItems){
    const x=b.x,y=by+b.y;
    boxes.push({e:null,x,y,w:b.w,h:b.h,depth:0,title:b.title,color:b.tp.color,n:b.list.length,bank:true});
    b.list.forEach((e,i)=>{
      const cx=x+EA_PAD+(i%b.cols)*(EA_CW+EA_G),cy=y+EA_HEAD+EA_PAD*.6+Math.floor(i/b.cols)*(EA_CH+EA_G);
      top.set(e.id,e.id);lay.set(e.id,{x:cx+EA_CW/2,y:cy+EA_CH/2,w:EA_CW,h:EA_CH,box:false,depth:1,tx:cx,ty:cy,bank:true});
    });
  }
  boxes.sort((a,b)=>a.depth-b.depth);
  /* summary lines between the top-level boxes */
  const cnt=new Map();
  for(const x of derived.edges){
    if(!x.vis||x.kind!=='link'||eaIsContain(x,par))continue;
    const ta=top.get(x.a),tb=top.get(x.b);
    if(!ta||!tb||ta===tb||!kids.has(ta)||!kids.has(tb))continue;
    const k=ta<tb?ta+'|'+tb:tb+'|'+ta;cnt.set(k,(cnt.get(k)||0)+1);
  }
  /* only the strongest links between boxes: the rest stay behind the Links: all switch */
  const summ=[...cnt.entries()].map(([k,n])=>{const [a,b]=k.split('|');return {a,b,n};}).sort((p,q)=>q.n-p.n).slice(0,28);
  let minx=1e9,miny=1e9,maxx=-1e9,maxy=-1e9;
  for(const l of lay.values()){minx=Math.min(minx,l.tx);miny=Math.min(miny,l.ty);maxx=Math.max(maxx,l.tx+l.w);maxy=Math.max(maxy,l.ty+l.h);}
  return {lay,boxes,par,kids,top,summ,bounds:{minx,miny,maxx,maxy}};
}
/* is this connection just the box around it (whole -> part)? */
function eaIsContain(x,par){
  if(x.kind!=='link')return false;
  const r=relById.get(x.rel),k=r&&r.ea&&r.ea.rel;
  if(k!=='Aggregation'&&k!=='Composition')return false;
  const part=r.ea.rev?x.a:x.b,whole=r.ea.rev?x.b:x.a;
  return par.get(part)===whole;
}
/* a is inside b, or b inside a */
function eaNested(a,b){
  const par=EA_L.par;
  for(let c=a,n=0;par.has(c)&&n<50;n++){c=par.get(c);if(c===b)return true;}
  for(let c=b,n=0;par.has(c)&&n<50;n++){c=par.get(c);if(c===a)return true;}
  return false;
}
function eaSig(){
  const p=eaParents(),s=[entries.length,derived.edges.length];
  for(const e of entries){const w=p.get(e.id);s.push(e.id+(e.vis?'1':'0')+(w?w.id:'')+e.type+'|'+(e.domain||'')+e.name);}
  return s.join('\u0001');
}
function eaEnsureLayout(force){
  const sig=eaSig();
  if(!force&&sig===EA_L.sig&&EA_L.lay.size)return;
  EA_L.sig=sig;
  /* remember the free position of everything before it is overwritten */
  for(const e of entries)if(!EA_L.free.has(e))EA_L.free.set(e,{x:e.x,y:e.y});
  const r=eaLayout();
  EA_L.lay=r.lay;EA_L.boxes=r.boxes;EA_L.par=r.par;EA_L.kids=r.kids;EA_L.top=r.top;EA_L.summ=r.summ;EA_L.bounds=r.bounds;
  for(const e of entries){const l=r.lay.get(e.id);if(l){e.x=l.x;e.y=l.y;}}
  need=true;
}
const eaCamCopy=()=>({x:cam.x,y:cam.y,k:cam.k});
function eaCamSet(c){cam.x=c.x;cam.y=c.y;cam.k=c.k;camT.active=false;need=true;}
function eaDiagramSync(){
  const on=eaDiagramOn();
  if(entries[0]!==EA_L.fitKey){EA_L.fitKey=entries[0];EA_L.camD=EA_L.camF=null;EA_L.sig='';}
  if(on&&!EA_L.on){
    EA_L.on=true;EA_L.camF=eaCamCopy();
    eaEnsureLayout(true);
    if(EA_L.camD)eaCamSet(EA_L.camD);else fitAll(true);
  }else if(!on&&EA_L.on){
    EA_L.camD=eaCamCopy();
    for(const e of entries){const f=EA_L.free.get(e);if(f){e.x=f.x;e.y=f.y;}}
    EA_L.on=false;EA_L.free=new WeakMap();EA_L.sig='';EA_L.lay=new Map();
    if(EA_L.camF)eaCamSet(EA_L.camF);else fitAll(true);
  }else if(on)eaEnsureLayout(false);
  eaDiagramBar();need=true;
}
function eaDiagramBar(){
  const b=$('#eadg');if(!b)return;
  const show=!!(eaCfg.on&&viewMode==='map');
  b.hidden=!show;if(!show)return;
  b.querySelector('[data-eadg="diagram"]').classList.toggle('on',!!eaCfg.diagram);
  b.querySelector('[data-eadg="free"]').classList.toggle('on',!eaCfg.diagram);
  const l=b.querySelector('[data-eadg="links"]');
  l.hidden=!eaCfg.diagram;l.textContent=EA_L.all?'Links: all':'Links: on select';l.classList.toggle('on',EA_L.all);
}
$('#eadg').addEventListener('click',ev=>{
  const t=ev.target.closest('[data-eadg]');if(!t)return;
  const w=t.dataset.eadg;
  if(w==='links'){EA_L.all=!EA_L.all;need=true;eaDiagramBar();return;}
  const want=w==='diagram';
  if(want===!!eaCfg.diagram)return;
  eaCfg.diagram=want;commit();eaDiagramSync();need=true;
});

/* ---------------- icons ---------------- */
const eaIconCache=new Map();
function eaIconImg(el,color){
  const k=el+'|'+color;let c=eaIconCache.get(k);
  if(!c){
    c={img:new Image(),ok:false};
    const svg=eaIcon(el,color,48,36).replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" ');
    c.img.onload=()=>{c.ok=true;need=true;};c.img.onerror=()=>{};
    c.img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
    eaIconCache.set(k,c);
  }
  return c.ok?c.img:null;
}

/* ---------------- drawing ---------------- */
function eaRR(x,y,w,h,r){
  r=Math.max(0,Math.min(r,w/2,h/2));
  if(ctx.roundRect){ctx.beginPath();ctx.roundRect(x,y,w,h,r);}
  else{ctx.beginPath();ctx.rect(x,y,w,h);}
}
/* where the line from the centre of a rectangle towards (tx,ty) leaves it */
function eaRim(cx,cy,hw,hh,tx,ty){
  const dx=tx-cx,dy=ty-cy;if(!dx&&!dy)return {x:cx,y:cy};
  const s=Math.min(dx?hw/Math.abs(dx):1e9,dy?hh/Math.abs(dy):1e9);
  return {x:cx+dx*s,y:cy+dy*s};
}
function eaFit(text,maxW){
  if(ctx.measureText(text).width<=maxW)return text;
  let t=text;while(t.length>2&&ctx.measureText(t+'…').width>maxW)t=t.slice(0,-1);
  return t.trimEnd()+'…';
}
function eaWrap2(text,maxW){
  if(ctx.measureText(text).width<=maxW)return [text];
  const words=text.split(/\s+/);let a='',i=0;
  for(;i<words.length;i++){const n=a?a+' '+words[i]:words[i];if(ctx.measureText(n).width>maxW&&a)break;a=n;}
  if(i>=words.length)return [a];
  const rest=words.slice(i).join(' ');
  if(!a)return [eaFit(text,maxW)];
  return [a,eaFit(rest,maxW)];
}
function eaHeadPx(b){return EA_HEAD*cam.k;}
function eaDrawBox(b,hl){
  const sx=SX(b.x),sy=SY(b.y),sw=b.w*cam.k,sh=b.h*cam.k;
  if(sx>W||sy>H||sx+sw<0||sy+sh<0)return;
  if(sw<6||sh<6)return;
  const e=b.e,col=b.color,isF=e&&e.id===focusId,isH=e&&e.id===hoverId;
  const inSet=e&&hl&&hl.set.has(e.id);
  const rad=Math.min(12,10*cam.k);
  eaRR(sx,sy,sw,sh,rad);
  ctx.fillStyle=rgbaOf(col,b.depth===0?.06:.045);ctx.fill();
  ctx.lineWidth=isF?2.2:(isH||inSet?1.8:1.2);
  ctx.strokeStyle=rgbaOf(col,isF?.95:(isH||inSet?.8:(b.depth===0?.5:.36)));
  if(isF){ctx.shadowColor=col;ctx.shadowBlur=16;}
  ctx.stroke();ctx.shadowBlur=0;
  const hp=eaHeadPx(b);
  if(hp>=13){
    const fs=Math.max(8,Math.min(15,12.5*cam.k));
    ctx.font=`600 ${fs}px ${FONT}`;ctx.textAlign='left';ctx.textBaseline='middle';
    const icon=e&&hp>=20?eaIconImg(eaEl(e),col):null,ic=icon?Math.min(22,hp*.62):0;
    const cnt=' · '+b.n;
    const maxT=sw-26-ic;
    const tt=eaFit(b.title,Math.max(20,maxT-ctx.measureText(cnt).width));
    const tw=ctx.measureText(tt+cnt).width+22+ic;
    eaRR(sx+1,sy+1,Math.min(sw-2,tw),hp*.86,rad);
    ctx.fillStyle=rgbaOf(col,isF||isH?.3:.17);ctx.fill();
    let tx=sx+11;
    if(icon){const ih=ic*.75;ctx.drawImage(icon,tx,sy+1+(hp*.86-ih)/2,ic,ih);tx+=ic+6;}
    ctx.fillStyle='#e8eeff';ctx.fillText(tt,tx,sy+1+hp*.43+.5);
    const w1=ctx.measureText(tt).width;
    ctx.font=`500 ${fs}px ${FONT}`;ctx.fillStyle='rgba(190,201,235,.7)';ctx.fillText(cnt,tx+w1,sy+1+hp*.43+.5);
  }
}
/* when a box is too small for a header, its name is drawn large over it, after the cards, with a dark halo */
function eaDrawBoxTitle(b){
  const sx=SX(b.x),sy=SY(b.y),sw=b.w*cam.k,sh=b.h*cam.k;
  if(sx>W||sy>H||sx+sw<0||sy+sh<0||eaHeadPx(b)>=13)return;
  if(!(sw>64&&(b.depth===0||sw>260)))return;
  const fs=Math.max(9,Math.min(46,sw/(b.title.length*.62+2)));
  ctx.font=`600 ${fs}px ${FONT}`;ctx.textAlign='center';ctx.textBaseline='middle';
  const tx=sx+sw/2,ty=sy+Math.min(sh/2,fs*1.1+6),tt=eaFit(b.title,sw-16);
  ctx.lineWidth=Math.max(4,fs*.28);ctx.strokeStyle='rgba(4,6,13,.92)';ctx.strokeText(tt,tx,ty);
  ctx.fillStyle=rgbaOf(b.color,.98);ctx.fillText(tt,tx,ty);
}
function eaDrawCard(e,l,hl,t){
  const sx=SX(l.tx),sy=SY(l.ty),sw=l.w*cam.k,sh=l.h*cam.k;
  if(sx>W||sy>H||sx+sw<0||sy+sh<0)return;
  const col=nodeColor(e),isF=e.id===focusId,isH=e.id===hoverId;
  const inSet=hl&&hl.set.has(e.id);
  const a=!hl||inSet?1:(hl.mode==='hover'?.34:.14);
  ctx.globalAlpha=a;
  const sc=statusClass(e);
  if(sw<22){ctx.fillStyle=rgbaOf(col,.42);ctx.fillRect(sx,sy,Math.max(1,sw-1),Math.max(1,sh-1));ctx.globalAlpha=1;return;}
  const rad=Math.min(8,6*cam.k);
  eaRR(sx,sy,sw,sh,rad);
  ctx.fillStyle='#0a1030';ctx.fill();
  ctx.fillStyle=rgbaOf(col,.1);ctx.fill();
  ctx.lineWidth=isF?2.4:Math.max(1,Math.min(1.8,1.3*Math.sqrt(cam.k)));
  ctx.strokeStyle=rgbaOf(col,isF||isH?1:(sc==='old'?.45:.7));
  if(sc==='old')ctx.setLineDash([5,4]);else if(sc==='plan')ctx.setLineDash([2,3]);
  if(isF||isH){ctx.shadowColor=col;ctx.shadowBlur=isF?18:10;}
  ctx.stroke();ctx.shadowBlur=0;ctx.setLineDash([]);
  if(isF){ctx.strokeStyle='rgba(255,255,255,.55)';ctx.lineWidth=1;eaRR(sx-3,sy-3,sw+6,sh+6,rad+2);ctx.stroke();}
  const fs=EA_FONT*cam.k;
  if(fs>=5.5&&sw>=46){
    const icon=sw>=84?eaIconImg(eaEl(e),col):null,ic=icon?16*cam.k:0;
    ctx.font=`500 ${fs}px ${FONT}`;ctx.textAlign='left';ctx.textBaseline='middle';
    const pad=9*cam.k,maxW=sw-pad*2-(icon?ic+4*cam.k:0);
    const lines=eaWrap2(label(e),maxW);
    ctx.fillStyle=sc==='old'?'#9aa6c8':'#e6ecff';
    const lh=fs*1.22,y0=sy+sh/2-(lines.length-1)*lh/2;
    lines.forEach((ln,i)=>ctx.fillText(ln,sx+pad,y0+i*lh+.5));
    if(icon)ctx.drawImage(icon,sx+sw-pad-ic+2*cam.k,sy+sh/2-ic*.375,ic,ic*.75);
  }
  if(e.starred&&sw>=60){ctx.beginPath();for(let i=0;i<10;i++){const aa=-Math.PI/2+i*Math.PI/5,r=(i%2?1.8:4.2)*cam.k,px=sx+sw-4*cam.k+Math.cos(aa)*r,py=sy+4*cam.k+Math.sin(aa)*r;i?ctx.lineTo(px,py):ctx.moveTo(px,py);}ctx.closePath();ctx.fillStyle='#ffd166';ctx.fill();}
  ctx.globalAlpha=1;
}
function eaPill(txt,mx,my,col,al){
  ctx.font=`11.5px ${FONT}`;ctx.textAlign='center';ctx.textBaseline='middle';
  const w=Math.min(240,ctx.measureText(txt).width)+14;
  ctx.globalAlpha=1;ctx.fillStyle='rgba(8,12,28,.92)';eaRR(mx-w/2,my-9,w,18,9);ctx.fill();
  ctx.strokeStyle=rgbaOf(col,Math.min(.7,al));ctx.lineWidth=1;ctx.stroke();
  ctx.fillStyle='#d6def8';ctx.fillText(eaFit(txt,w-12),mx,my+.5);
}
function eaDrawEdge(x,hl,emph,al,labelOn){
  const A=byId.get(x.a),B=byId.get(x.b),la=EA_L.lay.get(x.a),lb=EA_L.lay.get(x.b);
  if(!A||!B||!la||!lb||!A.vis||!B.vis||eaNested(x.a,x.b))return;
  const k=cam.k,ax=SX(la.x),ay=SY(la.y),bx=SX(lb.x),by=SY(lb.y);
  if((ax<-400&&bx<-400)||(ax>W+400&&bx>W+400)||(ay<-400&&by<-400)||(ay>H+400&&by>H+400))return;
  const p0=eaRim(ax,ay,la.w*k/2+2,la.h*k/2+2,bx,by),p2=eaRim(bx,by,lb.w*k/2+2,lb.h*k/2+2,ax,ay);
  const dx=p2.x-p0.x,dy=p2.y-p0.y,L=Math.hypot(dx,dy)||1;
  const sign=x.a<x.b?1:-1,cu=(x.pn===1?.08:(x.pi-(x.pn-1)/2)*.2)*sign;
  const cx=(p0.x+p2.x)/2-dy*cu,cy=(p0.y+p2.y)/2+dx*cu,col=x.color;
  ctx.beginPath();ctx.moveTo(p0.x,p0.y);ctx.quadraticCurveTo(cx,cy,p2.x,p2.y);
  if(x.kind==='link'){
    const nt=eaNotation(x);
    ctx.strokeStyle=rgbaOf(col,al);ctx.lineWidth=(emph?2:1.2);ctx.setLineDash(nt&&nt.dash?nt.dash:[]);ctx.stroke();ctx.setLineDash([]);
    if(nt){
      const s0=Math.hypot(cx-p0.x,cy-p0.y)||1,s1=Math.hypot(p2.x-cx,p2.y-cy)||1;
      eaDrawEndsAt(ctx,nt,{px:p0.x,py:p0.y,ux:-(cx-p0.x)/s0,uy:-(cy-p0.y)/s0},{px:p2.x,py:p2.y,ux:(p2.x-cx)/s1,uy:(p2.y-cy)/s1},col,al,5+Math.min(4,k*2.4));
    }
  }else{
    ctx.strokeStyle=`rgba(175,190,235,${al})`;ctx.lineWidth=1;ctx.setLineDash([3,6]);ctx.stroke();ctx.setLineDash([]);
  }
  if(emph&&x.kind==='link'){ /* a line that runs off the screen ends in a tag naming the other end */
    const vr=eaVisRect(),inV=(sx,sy,l)=>sx+l.w*k/2>vr.l&&sx-l.w*k/2<vr.r&&sy+l.h*k/2>vr.t&&sy-l.h*k/2<vr.b,ia=inV(ax,ay,la),ib=inV(bx,by,lb);
    if(ia!==ib){const fromA=ia,o=byId.get(fromA?x.b:x.a);if(o)EA_L.pend.push({o,x0:fromA?ax:bx,y0:fromA?ay:by,x1:fromA?bx:ax,y1:fromA?by:ay,col});}
  }
  if(x.kind==='link'){ /* every line that is drawn can be clicked */
    const pts=[];for(let i=0;i<=14;i++){const t=i/14,u=1-t;pts.push(u*u*p0.x+2*u*t*cx+t*t*p2.x,u*u*p0.y+2*u*t*cy+t*t*p2.y);}
    EA_L.hits.push({x,pts});
    if(emph&&labelOn)EA_L.pills.push({txt:edgeText(x),p0,c:{x:cx,y:cy},p2,col,al,force:x.id===focusLinkId||x.id===hoverEdge});
  }
}
function eaDrawSummary(s,pill){
  const la=EA_L.lay.get(s.a),lb=EA_L.lay.get(s.b);if(!la||!lb)return;
  const k=cam.k,ax=SX(la.x),ay=SY(la.y),bx=SX(lb.x),by=SY(lb.y);
  if((ax<-900&&bx<-900)||(ax>W+900&&bx>W+900)||(ay<-900&&by<-900)||(ay>H+900&&by>H+900))return;
  const p0=eaRim(ax,ay,la.w*k/2,la.h*k/2,bx,by),p2=eaRim(bx,by,lb.w*k/2,lb.h*k/2,ax,ay);
  if(!s.hit)s.hit={id:'sum:'+s.a+'|'+s.b,summary:true,a:s.a,b:s.b};
  const hot=hoverEdge===s.hit.id;
  if(!pill){ctx.beginPath();ctx.moveTo(p0.x,p0.y);ctx.lineTo(p2.x,p2.y);
    ctx.strokeStyle=hot?'rgba(190,205,255,.85)':'rgba(175,190,235,.22)';ctx.lineWidth=(1+Math.min(3,Math.log2(s.n+1)*.5))*(hot?1.6:1);ctx.setLineDash([7,6]);ctx.stroke();ctx.setLineDash([]);
    EA_L.hits.push({x:s.hit,pts:[p0.x,p0.y,p2.x,p2.y]});return;}
  const mx=(p0.x+p2.x)/2,my=(p0.y+p2.y)/2;
  ctx.font=`11px ${FONT}`;ctx.textAlign='center';ctx.textBaseline='middle';
  const txt=String(s.n),w=ctx.measureText(txt).width+12;
  ctx.fillStyle='rgba(8,12,28,.92)';eaRR(mx-w/2,my-8,w,16,8);ctx.fill();
  ctx.strokeStyle=hot?'rgba(190,205,255,.9)':'rgba(175,190,235,.35)';ctx.lineWidth=1;ctx.stroke();
  ctx.fillStyle=hot?'#fff':'#b9c4e6';ctx.fillText(txt,mx,my+.5);
  EA_L.hits.push({x:s.hit,pts:[mx-w/2,my,mx+w/2,my]});
}
function eaDrawDiagram(t){
  eaEnsureLayout(false);
  hasFlow=false;EA_L.hits=[];EA_L.tags=[];EA_L.pend=[];EA_L.pills=[];
  const hl=currentHL();
  ctx.lineCap='round';ctx.lineJoin='round';
  if(!hl&&!EA_L.all)for(const s of EA_L.summ)eaDrawSummary(s,false);
  for(const b of EA_L.boxes)eaDrawBox(b,hl);
  if(!hl&&!EA_L.all)for(const s of EA_L.summ)eaDrawSummary(s,true);
  /* connections */
  let list=null,al=.9,labels=false;
  if(hl){
    list=[];
    for(const x of derived.edges){
      if(!x.vis)continue;
      let inc;
      if(hl.mode==='overlay')inc=overlay.edges.has(x.id);
      else if(hl.mode==='search')inc=hl.set.has(x.a)&&hl.set.has(x.b);
      else if(hl.mode==='focus')inc=x.a===focusId||x.b===focusId;
      else if(hl.mode==='link')inc=x.id===focusLinkId;
      else inc=x.a===hoverId||x.b===hoverId;
      if(inc&&!eaIsContain(x,EA_L.par))list.push(x);
    }
    labels=list.length<=14||hl.mode==='link';
  }else if(EA_L.all){
    list=derived.edges.filter(x=>x.vis&&x.kind==='link'&&!eaIsContain(x,EA_L.par));al=.22;
  }
  if(list){
    for(const x of list){
      const emph=!!hl;let a=al;
      if(x.kind==='link'&&(x.id===focusLinkId||x.id===hoverEdge))a=1;
      eaDrawEdge(x,hl,emph||x.id===hoverEdge,a,labels||x.id===hoverEdge||x.id===focusLinkId);
    }
  }
  ctx.globalAlpha=1;
  for(const e of entries){
    if(!e.vis)continue;
    const l=EA_L.lay.get(e.id);if(!l||l.box)continue;
    eaDrawCard(e,l,hl,t);
  }
  ctx.globalAlpha=1;
  eaDrawPills();
  for(const b of EA_L.boxes)eaDrawBoxTitle(b);
  eaDrawTags();
}

/* ---------------- hit testing ---------------- */
function eaNodeAt(px,py){
  for(const g of EA_L.tags)if(px>=g.x&&px<=g.x+g.w&&py>=g.y&&py<=g.y+g.h)return g.o;
  const wx=WX(px),wy=WY(py),m=3/cam.k;
  let best=null,ba=1e18;
  const hh=Math.max(EA_HEAD,16/cam.k);
  for(const e of entries){
    if(!e.vis)continue;
    const l=EA_L.lay.get(e.id);if(!l)continue;
    if(wx<l.tx-m||wx>l.tx+l.w+m)continue;
    const h=l.box?Math.min(l.h,hh):l.h;
    if(wy<l.ty-m||wy>l.ty+h+m)continue;
    const a=l.w*h;if(a<ba){ba=a;best=e;}
  }
  return best;
}
function eaEdgeAt(px,py){
  let best=null,bd=9;
  for(const h of EA_L.hits){
    const p=h.pts;
    for(let i=0;i<p.length-2;i+=2){const d=segDist(px,py,p[i],p[i+1],p[i+2],p[i+3]);if(d<bd){bd=d;best=h.x;}}
  }
  return best;
}
/* a click on something already on screen should not move the camera */
function eaFly(e){
  const l=EA_L.lay.get(e.id);if(!l)return;
  const sx=SX(l.x),sy=SY(l.y),m=70,pl=padL();
  const pr=panelPad();
  const onScreen=l.box?false:(sx>pl+m&&sx<W-pr-m&&sy>m&&sy<H-m&&cam.k>=.5);
  if(onScreen)return;
  if(l.box){fitBox(bbox([e]),pr,1.6);return;}
  const pid=EA_L.par.get(e.id),p=pid&&byId.get(pid);
  if(p&&EA_L.lay.get(p.id)&&EA_L.lay.get(p.id).w*Math.max(cam.k,.6)<W)fitBox(bbox([p]),pr,1.6);
  else target(l.x,l.y,Math.max(cam.k,1),pr);
}

/* a click on a line between two boxes: show every real connection it stands for */
function eaOpenPair(h){
  const ids=[],nodes=new Set([h.a,h.b]),edges=new Set();
  for(const x of derived.edges){
    if(!x.vis||x.kind!=='link'||eaIsContain(x,EA_L.par))continue;
    const ta=EA_L.top.get(x.a),tb=EA_L.top.get(x.b);
    if(!((ta===h.a&&tb===h.b)||(ta===h.b&&tb===h.a)))continue;
    ids.push(x.id);edges.add(x.id);nodes.add(x.a);nodes.add(x.b);
  }
  if(!ids.length)return;
  const A=byId.get(h.a),B=byId.get(h.b);
  focusId=null;focusLinkId=null;linkEnds=null;editing=false;connView=false;
  pairView={a:h.a,b:h.b,ids};
  $('#panel').classList.add('open');document.body.classList.add('panel');
  recomputeVis();
  setOverlay({nodes,edges,title:`<b>${esc(label(A))}</b> and <b>${esc(label(B))}</b> · ${ids.length} connection${ids.length===1?'':'s'}`});
  renderPanel();need=true;
}

/* the part of the screen where the map can be seen: not under the panel, the top bar or the command bar */
function eaVisRect(){return {l:12,t:64,r:Math.max(200,W-panelPad()-12),b:H-72};}
const EA_ARROWS=['→','↘','↓','↙','←','↖','↑','↗'];
function eaDrawTags(){
  const vr=eaVisRect(),seen=new Set(),placed=[];
  ctx.font=`600 12px ${FONT}`;ctx.textAlign='left';ctx.textBaseline='middle';ctx.lineWidth=1;
  for(const p of EA_L.pend){
    if(seen.has(p.o.id))continue;seen.add(p.o.id);
    const dx=p.x1-p.x0,dy=p.y1-p.y0;if(!dx&&!dy)continue;
    const tx=dx>0?(vr.r-p.x0)/dx:(dx<0?(vr.l-p.x0)/dx:1e9),ty=dy>0?(vr.b-p.y0)/dy:(dy<0?(vr.t-p.y0)/dy:1e9),t=Math.max(0,Math.min(tx,ty));
    const ang=Math.atan2(dy,dx),arrow=EA_ARROWS[((Math.round(ang/(Math.PI/4))%8)+8)%8];
    const name=eaFit(label(p.o),190),text=`${arrow}  ${name}`,w=ctx.measureText(text).width+20,h=24;
    let x=p.x0+dx*t-w/2,y=p.y0+dy*t-h/2;
    x=Math.max(vr.l,Math.min(vr.r-w,x));y=Math.max(vr.t,Math.min(vr.b-h,y));
    for(let n=0;n<12&&placed.some(q=>x<q.x+q.w+4&&x+w+4>q.x&&y<q.y+q.h+3&&y+h+3>q.y);n++){y+=h+4;if(y+h>vr.b)y=Math.max(vr.t,vr.b-h-(n+1)*(h+4));}
    placed.push({x,y,w,h});EA_L.tags.push({x,y,w,h,o:p.o});
    const hot=hoverId===p.o.id;
    ctx.globalAlpha=1;ctx.fillStyle=hot?'rgba(30,40,80,.98)':'rgba(10,15,36,.95)';eaRR(x,y,w,h,12);ctx.fill();
    ctx.strokeStyle=rgbaOf(p.col,hot?1:.8);ctx.lineWidth=hot?2:1.3;ctx.stroke();
    ctx.fillStyle=hot?'#fff':'#dfe6fb';ctx.fillText(text,x+10,y+h/2+.5);
  }
}

function eaPlural(n){return /[^aeiou]y$/i.test(n)?n.slice(0,-1)+'ies':/(s|x|ch|sh)$/i.test(n)?n+'es':n+'s';}

/* connection labels are drawn after the cards, each moved along its line to a spot that covers no card and no other label */
function eaDrawPills(){
  if(!EA_L.pills.length)return;
  const k=cam.k,cards=[];
  for(const l of EA_L.lay.values()){if(l.box)continue;const w=l.w*k,h=l.h*k,x=SX(l.x)-w/2,y=SY(l.y)-h/2;if(x<W&&x+w>0&&y<H&&y+h>0)cards.push([x-2,y-2,x+w+2,y+h+2]);}
  for(const b of EA_L.boxes){const x=SX(b.x),y=SY(b.y),w=b.w*k,h=EA_HEAD*k;if(x<W&&x+w>0&&y<H&&y+h>0)cards.push([x,y-2,x+Math.min(w,260*Math.max(k,.7)),y+h+2]);} /* box title tabs */
  ctx.font=`11.5px ${FONT}`;
  const put=[];
  const at=(p,t)=>{const u=1-t;return {x:u*u*p.p0.x+2*u*t*p.c.x+t*t*p.p2.x,y:u*u*p.p0.y+2*u*t*p.c.y+t*t*p.p2.y};};
  for(const p of EA_L.pills){
    const w=Math.min(240,ctx.measureText(p.txt).width)+14,h=18;
    const free=(m)=>{const a=m.x-w/2,b=m.y-9,c=m.x+w/2,d=m.y+9;
      return !cards.some(r=>a<r[2]&&c>r[0]&&b<r[3]&&d>r[1])&&!put.some(r=>a<r[2]+3&&c>r[0]-3&&b<r[3]+3&&d>r[1]-3);};
    let m=null;
    for(const t of [.5,.4,.6,.3,.7,.22,.78,.15,.85]){const q=at(p,t);if(free(q)){m=q;break;}}
    if(!m){if(!p.force)continue;m=at(p,.5);}
    put.push([m.x-w/2,m.y-9,m.x+w/2,m.y+9]);
    eaPill(p.txt,m.x,m.y,p.col,p.al);
  }
}
