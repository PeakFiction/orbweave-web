'use strict';
/* =====================================================================
   ORBWEAVE mode chooser: shown when a new file is created.
   Classic    = the free-floating map, no enterprise features (the original Orbweave).
   Enterprise = the ArchiMate diagram, model check, layers, matrix and exchange file.
   Each card has a small live preview drawn on a canvas. The previews are illustrations
   drawn for this screen (they do not read your data); they only show the look.
   The choice is stored in the file itself (the enterprise switch in Settings), so a file
   always opens the way it was made, and either kind can be switched later.
   ===================================================================== */

/* ---------------- previews ---------------- */
const PV_W=330,PV_H=200;
function pvSetup(cv){
  const dpr=Math.min(2,window.devicePixelRatio||1);
  cv.width=PV_W*dpr;cv.height=PV_H*dpr;
  const c=cv.getContext&&cv.getContext('2d');if(!c)return null;
  c.setTransform(dpr,0,0,dpr,0,0);return c;
}
function pvRR(c,x,y,w,h,r){c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();}
/* Classic: floating shapes and lines that drift gently, like the real map */
const PV_CLASSIC={
  nodes:[
    {x:.50,y:.46,r:15,c:'#ff7eb6',s:'circle',n:'Maya'},{x:.22,y:.30,r:11,c:'#4cc9f0',s:'square',n:'Draft'},{x:.78,y:.28,r:11,c:'#4cc9f0',s:'square',n:'Review'},
    {x:.30,y:.70,r:12,c:'#ffd166',s:'circle',n:'Thesis'},{x:.72,y:.72,r:12,c:'#5eeb9b',s:'octagon',n:'Shared Drive'},{x:.12,y:.52,r:8,c:'#b79cff',s:'diamond'},
    {x:.90,y:.52,r:8,c:'#ff8a5c',s:'triangle'},{x:.52,y:.12,r:8,c:'#7be0c3',s:'star'},{x:.52,y:.88,r:8,c:'#ff7eb6',s:'circle'},{x:.38,y:.50,r:7,c:'#b79cff',s:'diamond'},{x:.64,y:.52,r:7,c:'#ffd166',s:'circle'}],
  links:[[0,1],[0,2],[0,3],[0,4],[1,2],[1,5],[2,6],[0,7],[4,8],[3,9],[0,9],[0,10],[10,4],[10,2],[3,5]]
};
function pvShape(c,s,x,y,r){
  c.beginPath();
  if(s==='square'){c.rect(x-r*.85,y-r*.85,r*1.7,r*1.7);}
  else if(s==='diamond'){c.moveTo(x,y-r*1.1);c.lineTo(x+r*1.1,y);c.lineTo(x,y+r*1.1);c.lineTo(x-r*1.1,y);c.closePath();}
  else if(s==='triangle'){c.moveTo(x,y-r*1.1);c.lineTo(x+r,y+r*.8);c.lineTo(x-r,y+r*.8);c.closePath();}
  else if(s==='octagon'){for(let i=0;i<8;i++){const a=Math.PI/8+i*Math.PI/4;c[i?'lineTo':'moveTo'](x+Math.cos(a)*r*1.05,y+Math.sin(a)*r*1.05);}c.closePath();}
  else if(s==='star'){for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,k=i%2?.5:1.15;c[i?'lineTo':'moveTo'](x+Math.cos(a)*r*k,y+Math.sin(a)*r*k);}c.closePath();}
  else c.arc(x,y,r,0,Math.PI*2);
}
function pvDrawClassic(c,t){
  c.clearRect(0,0,PV_W,PV_H);
  const P=PV_CLASSIC.nodes.map((n,i)=>({n,x:n.x*PV_W+Math.sin(t*.7+i*1.7)*5,y:n.y*PV_H+Math.cos(t*.6+i*2.3)*4}));
  c.lineWidth=1;
  for(const [a,b] of PV_CLASSIC.links){c.strokeStyle='rgba(150,165,210,.38)';c.beginPath();c.moveTo(P[a].x,P[a].y);c.lineTo(P[b].x,P[b].y);c.stroke();}
  /* a dot travels along two of the lines, like a connection that carries something */
  [[1,2,0],[0,4,.5]].forEach(([a,b,off])=>{const u=(t*.35+off)%1,x=P[a].x+(P[b].x-P[a].x)*u,y=P[a].y+(P[b].y-P[a].y)*u;c.fillStyle='#4cc9f0';c.beginPath();c.arc(x,y,2.6,0,7);c.fill();});
  c.font='600 10px system-ui,sans-serif';c.textAlign='center';c.textBaseline='top';
  for(const p of P){
    const g=c.createRadialGradient(p.x,p.y,0,p.x,p.y,p.n.r*2.4);g.addColorStop(0,p.n.c+'55');g.addColorStop(1,p.n.c+'00');
    c.fillStyle=g;c.beginPath();c.arc(p.x,p.y,p.n.r*2.4,0,7);c.fill();
    pvShape(c,p.n.s,p.x,p.y,p.n.r);c.fillStyle='#0b1022';c.fill();c.lineWidth=2;c.strokeStyle=p.n.c;c.stroke();
    if(p.n.n){c.fillStyle='#cfd7f1';c.fillText(p.n.n,p.x,p.y+p.n.r+4);}
  }
}
/* Enterprise: boxes inside boxes, ArchiMate-style cards, dashed labelled arrows */
function pvCard(c,x,y,w,h,col,name,act){
  pvRR(c,x,y,w,h,5);c.fillStyle=act?'rgba(94,235,155,.14)':'rgba(8,12,28,.9)';c.fill();c.lineWidth=act?1.8:1.2;c.strokeStyle=col;c.stroke();
  c.fillStyle='#e4eaff';c.font='600 9px system-ui,sans-serif';c.textAlign='left';c.textBaseline='middle';c.fillText(name,x+6,y+h/2+.5);
  c.strokeStyle=col;c.lineWidth=1;c.strokeRect(x+w-13,y+h/2-3.5,8,7);c.fillStyle=col;c.fillRect(x+w-15,y+h/2-1.5,4,1.6);c.fillRect(x+w-15,y+h/2+1,4,1.6);
}
function pvBox(c,x,y,w,h,col,title){
  pvRR(c,x,y,w,h,8);c.fillStyle=col+'18';c.fill();c.lineWidth=1.2;c.strokeStyle=col+'aa';c.stroke();
  c.font='600 9.5px system-ui,sans-serif';const tw=c.measureText(title).width+16;
  pvRR(c,x+8,y-1,tw,17,6);c.fillStyle='#0b1022';c.fill();c.strokeStyle=col+'aa';c.stroke();
  c.fillStyle='#e4eaff';c.textAlign='left';c.textBaseline='middle';c.fillText(title,x+16,y+8);
}
function pvDrawEnterprise(c,t){
  c.clearRect(0,0,PV_W,PV_H);
  const G='#b79cff',A='#5eeb9b',B='#4cc9f0',Y='#ffd166';
  pvBox(c,8,12,208,168,G,'Sales Systems');
  pvBox(c,16,38,92,132,G,'Storefront');pvCard(c,22,62,80,22,A,'Web Shop');pvCard(c,22,92,80,22,A,'Cart Service',true);pvCard(c,22,122,80,22,A,'Search');
  pvBox(c,116,38,92,132,G,'Payments');pvCard(c,122,62,80,22,A,'Gateway');pvCard(c,122,92,80,22,A,'Fraud Check');pvCard(c,122,122,80,22,A,'Invoicing');
  pvBox(c,226,12,96,84,B,'Logistics');pvCard(c,234,40,80,22,A,'Warehouse');
  pvBox(c,226,108,96,72,Y,'Data Objects');pvCard(c,234,136,80,22,Y,'Order');
  /* dashed arrows with a moving dash, so it reads as live data flow */
  const off=-(t*14)%12;
  const arrow=(x0,y0,x1,y1,col,lab,lx,ly)=>{
    c.save();c.strokeStyle=col;c.lineWidth=1.6;c.setLineDash([5,4]);c.lineDashOffset=off;c.beginPath();c.moveTo(x0,y0);c.lineTo(x1,y1);c.stroke();c.restore();
    const a=Math.atan2(y1-y0,x1-x0);c.fillStyle=col;c.beginPath();c.moveTo(x1,y1);c.lineTo(x1-8*Math.cos(a-.4),y1-8*Math.sin(a-.4));c.lineTo(x1-8*Math.cos(a+.4),y1-8*Math.sin(a+.4));c.closePath();c.fill();
    if(lab){c.font='9px system-ui,sans-serif';const w=c.measureText(lab).width+10;pvRR(c,lx-w/2,ly-7,w,14,7);c.fillStyle='rgba(8,12,28,.95)';c.fill();c.lineWidth=1;c.strokeStyle=col;c.stroke();c.fillStyle='#d6def8';c.textAlign='center';c.textBaseline='middle';c.fillText(lab,lx,ly+.5);}
  };
  arrow(102,98,122,73,B);
  arrow(202,70,234,52,B);
  arrow(102,108,234,144,Y,'accesses',175,170);
}
let pvRaf=0;
function pvStart(root){
  const a=root.querySelector('#pv-classic'),b=root.querySelector('#pv-enterprise');
  const ca=a&&pvSetup(a),cb=b&&pvSetup(b);
  if(!ca&&!cb)return;
  const t0=performance.now();
  const loop=()=>{const t=(performance.now()-t0)/1000;if(ca)pvDrawClassic(ca,t);if(cb)pvDrawEnterprise(cb,t);pvRaf=requestAnimationFrame(loop);};
  loop();
}
function pvStop(){cancelAnimationFrame(pvRaf);pvRaf=0;}

/* ---------------- the chooser ---------------- */
function askMode(){
  return new Promise(res=>{
    const w=$('#modepick');
    w.innerHTML=`<div class="mpbox glass" role="dialog" aria-modal="true" aria-label="Choose how this workspace starts">
      <h2>How do you want to start?</h2>
      <p class="mpsub">Both are stored in the workspace on the server. You can switch later in Settings → Enterprise, and nothing you have made is lost when you do.</p>
      <div class="mpcards">
        <button class="mpcard" data-mode="classic" type="button">
          <canvas id="pv-classic" aria-hidden="true"></canvas>
          <b class="mpt">Classic</b>
          <span class="mpd">Map anything you want to understand: people, ideas, projects, tools, and how they connect. A free-floating map you arrange and explore.</span>
          <ul><li>Start empty and make your own categories</li><li>Drag, zoom, follow what moves</li><li>Filters, search, an A–Z index</li></ul>
          <span class="btn primary mpgo">Start with Classic</span>
        </button>
        <button class="mpcard" data-mode="enterprise" type="button">
          <canvas id="pv-enterprise" aria-hidden="true"></canvas>
          <b class="mpt">Enterprise</b>
          <span class="mpd">Draw your application architecture as a diagram you can read, in ArchiMate ${EA.VERSION} and TOGAF terms: boxes inside boxes, not a tangle.</span>
          <ul><li>Ready-made categories mapped to ArchiMate</li><li>Connections checked against the ArchiMate rules</li><li>Layers, model check, matrix, ArchiMate XML in and out</li></ul>
          <span class="btn primary mpgo">Start with Enterprise</span>
        </button>
      </div>
      <p class="mpfoot">The pictures above are illustrations of the look. <button class="btn ghost sm" data-mode="" type="button">Cancel</button></p>
    </div>`;
    w.hidden=false;
    const prev=document.activeElement;
    const done=m=>{pvStop();w.hidden=true;w.innerHTML='';w.onclick=null;w.onkeydown=null;if(prev&&prev.focus)try{prev.focus();}catch(_){}res(m);};
    w.onclick=ev=>{const b=ev.target.closest('[data-mode]');if(b)done(b.dataset.mode||null);else if(ev.target===w)done(null);};
    w.onkeydown=ev=>{
      ev.stopPropagation();
      if(ev.key==='Escape'){ev.preventDefault();done(null);}
      else if(ev.key==='1'||ev.key==='c'||ev.key==='C'){ev.preventDefault();done('classic');}
      else if(ev.key==='2'||ev.key==='e'||ev.key==='E'){ev.preventDefault();done('enterprise');}
      else if(ev.key==='ArrowLeft'||ev.key==='ArrowRight'){const cs=[...w.querySelectorAll('.mpcard')],i=cs.indexOf(document.activeElement);cs[(i<0?0:(i+(ev.key==='ArrowRight'?1:-1)+cs.length))%cs.length].focus();ev.preventDefault();}
    };
    pvStart(w);
    setTimeout(()=>{const f=w.querySelector('.mpcard');if(f)f.focus();},40);
  });
}

/* ---------------- first run of each mode ---------------- */
/* The first time a file of a kind is opened, its tutorial starts by itself. The flags live in the app's own
   settings (see host:tutorialDone), one per mode; the old single flag counts as Classic. */
function maybeFirstTutorial(){
  const t=store.info&&store.info.tutorials;
  if(!t||practice||tourOn)return;
  const m=curMode();
  if(t[m])return;
  setTimeout(()=>{if(!tourOn&&!practice&&store.file&&curMode()===m&&!(store.info.tutorials||{})[m])startTutorial({first:true,mode:m});},500);
}
