'use strict';
/* =====================================================================
   ORBWEAVE documentation viewer: chapters on the left, text on the right, search on top.
   The text itself is in docs-content.js. Opened by the ? button, the ? key, Help → How Orbweave works,
   the start screen and Settings. Esc closes it.
   ===================================================================== */
const DV={id:'welcome',q:''};
const docsOpen=()=>{const w=$('#docsview');return !!w&&!w.hidden;};
const dvModeTag=m=>m==='classic'?'Classic mode':m==='enterprise'?'Enterprise mode':'Both modes';
const dvPlain=h=>h.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim();
const dvText=new Map();   // chapter id -> lower-case plain text, built once
function dvIndex(){if(dvText.size)return;for(const c of DOCS)dvText.set(c.id,(c.title+' '+dvPlain(c.html)).toLowerCase());}
function dvSearch(q){
  dvIndex();
  const words=q.toLowerCase().split(/\s+/).filter(w=>w.length>1);
  if(!words.length)return [];
  const out=[];
  for(const c of DOCS){
    const t=dvText.get(c.id);
    if(!words.every(w=>t.includes(w)))continue;
    const inTitle=words.every(w=>c.title.toLowerCase().includes(w));
    const plain=dvPlain(c.html),i=plain.toLowerCase().indexOf(words[0]);
    const snip=i<0?plain.slice(0,110):(i>50?'… ':'')+plain.slice(Math.max(0,i-50),i+90)+'…';
    out.push({c,score:(inTitle?100:0)+words.reduce((n,w)=>n+(t.split(w).length-1),0),snip});
  }
  return out.sort((a,b)=>b.score-a.score);
}
function dvNavHTML(){
  if(DV.q.trim()){
    const r=dvSearch(DV.q);
    if(!r.length)return `<div class="dvnone">Nothing matches “${esc(DV.q)}”. Try fewer or different words.</div>`;
    return `<div class="dvres">${r.map(x=>`<button class="dvi ${x.c.id===DV.id?'on':''}" data-dvgo="${x.c.id}"><b>${esc(x.c.title)}</b><span class="dvm">${dvModeTag(x.c.mode)}</span><span class="dvs">${esc(x.snip)}</span></button>`).join('')}</div>`;
  }
  return DOCS_GROUPS.map(([g,name])=>{
    const items=DOCS.filter(c=>c.group===g);
    return items.length?`<div class="dvg">${esc(name)}</div>`+items.map(c=>`<button class="dvi ${c.id===DV.id?'on':''}" data-dvgo="${c.id}">${esc(c.title)}</button>`).join(''):'';
  }).join('');
}
function dvHighlight(root,q){
  const words=q.toLowerCase().split(/\s+/).filter(w=>w.length>1);
  if(!words.length)return null;
  const re=new RegExp('('+words.map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+')','gi');
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes=[];
  while(walker.nextNode())nodes.push(walker.currentNode);
  let first=null;
  for(const n of nodes){
    if(!re.test(n.nodeValue)){re.lastIndex=0;continue;}
    re.lastIndex=0;
    const frag=document.createDocumentFragment();let last=0,m;
    const v=n.nodeValue;
    while((m=re.exec(v))){
      frag.appendChild(document.createTextNode(v.slice(last,m.index)));
      const mk=document.createElement('mark');mk.textContent=m[0];frag.appendChild(mk);if(!first)first=mk;
      last=m.index+m[0].length;if(m[0].length===0)re.lastIndex++;
    }
    frag.appendChild(document.createTextNode(v.slice(last)));
    n.parentNode.replaceChild(frag,n);
  }
  return first;
}
function dvRender(){
  const w=$('#docsview'),c=DOCS.find(x=>x.id===DV.id)||DOCS[0];
  DV.id=c.id;
  $('#dv-list',w).innerHTML=dvNavHTML();
  $('#dv-h',w).textContent=c.title;
  const tag=$('#dv-mode',w);tag.textContent=dvModeTag(c.mode);tag.dataset.mode=c.mode;
  const body=$('#dv-body',w);body.innerHTML=c.html;
  const i=DOCS.indexOf(c),prev=DOCS[i-1],next=DOCS[i+1];
  $('#dv-foot',w).innerHTML=`${prev?`<button class="btn sm" data-dvgo="${prev.id}">← ${esc(prev.title)}</button>`:'<span></span>'}${next?`<button class="btn sm" data-dvgo="${next.id}">${esc(next.title)} →</button>`:'<span></span>'}`;
  const first=DV.q.trim()?dvHighlight(body,DV.q):null;
  if(first)first.scrollIntoView({block:'center'});else body.scrollTop=0;
}
function openDocs(id,q=''){
  const w=$('#docsview');
  if(!w)return;
  if(id&&DOCS.some(c=>c.id===id))DV.id=id;
  DV.q=q;
  w.innerHTML=`<div class="dvbox glass" role="dialog" aria-modal="true" aria-label="Orbweave documentation" tabindex="-1">
    <nav class="dvnav"><div class="dvtitle">Documentation</div>
      <input id="dv-q" type="search" placeholder="Search the documentation…" autocomplete="off" spellcheck="false" value="${esc(q)}">
      <div id="dv-list"></div></nav>
    <section class="dvmain"><header class="dvhead"><h2 id="dv-h"></h2><span id="dv-mode" class="dvtag"></span><button class="x" data-dvclose="1" aria-label="Close">✕</button></header>
      <article class="dvbody" id="dv-body"></article><footer class="dvfoot" id="dv-foot"></footer></section></div>`;
  w.hidden=false;
  dvRender();
  setTimeout(()=>{const b=$('.dvbox',w);if(b&&document.activeElement!==$('#dv-q',w))b.focus();},30);
}
function closeDocs(){const w=$('#docsview');if(w){w.hidden=true;w.innerHTML='';}}
document.addEventListener('click',ev=>{
  const w=$('#docsview');if(!w||w.hidden)return;
  if(ev.target===w||ev.target.closest('[data-dvclose]')){closeDocs();return;}
  const g=ev.target.closest('[data-dvgo]');
  if(g){DV.id=g.dataset.dvgo;dvRender();return;}
  const l=ev.target.closest('#dv-body [data-doc]');
  if(l){ev.preventDefault();DV.id=l.dataset.doc;DV.q='';const qi=$('#dv-q',w);if(qi)qi.value='';dvRender();}
});
document.addEventListener('input',ev=>{
  if(!docsOpen()||ev.target.id!=='dv-q')return;
  DV.q=ev.target.value;
  const w=$('#docsview');$('#dv-list',w).innerHTML=dvNavHTML();
  if(DV.q.trim()){const r=dvSearch(DV.q);if(r.length)DV.id=r[0].c.id;}   // show the best match straight away
  dvRender();
});
/* while the documentation is open it owns the keyboard, so Orbweave's own shortcuts (F, I, E…) do not fire behind it */
addEventListener('keydown',ev=>{
  if(!docsOpen())return;
  ev.stopPropagation();
  if(ev.key==='Escape'){ev.preventDefault();if(ev.target.id==='dv-q'&&DV.q){DV.q='';ev.target.value='';dvRender();}else closeDocs();}
},true);
