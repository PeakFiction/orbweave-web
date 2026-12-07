/* ---------------------------------------------------------------------------
   Connections as a list.
   One wide, readable list of every connection of an entry: who it points to
   or is pointed at by, how, and the details of each, all editable in place.
   New connections are always added at the bottom, next to the add bar.
   Also: the list behind a line between two boxes (pairView).
   --------------------------------------------------------------------------- */

/* every connection of e, in the order the person chose (default: oldest first, newest last) */
function connEdges(e,sort){
  const mode=sort||connSort;
  const list=derived.edges.filter(x=>x.kind==='link'&&(x.a===e.id||x.b===e.id));
  list.forEach((x,i)=>{x._i=i;});
  const other=x=>byId.get(x.a===e.id?x.b:x.a);
  const nm=x=>{const o=other(x);return o?label(o):'';};
  const cmp=(p,q)=>(p.t-q.t)||(p._i-q._i);
  const byName=(p,q)=>nm(p).localeCompare(nm(q),undefined,{numeric:true,sensitivity:'base'});
  if(mode==='name')list.sort((p,q)=>byName(p,q)||cmp(p,q));
  else if(mode==='rel')list.sort((p,q)=>{
    const rp=R(p.rel),rq=R(q.rel);
    return rp.name.localeCompare(rq.name)||((p.a===e.id)===(q.a===e.id)?0:(p.a===e.id?-1:1))||byName(p,q)||cmp(p,q);
  });
  else list.sort(cmp);
  return list;
}
function connMatches(e,x,q){
  if(!q)return true;
  const o=byId.get(x.a===e.id?x.b:x.a),r=R(x.rel);if(!o)return false;
  const link=findLink(x.id),l=link&&link.link;
  const hay=[label(o),o.full,T(o).name,r.name,invName(r),x.note,...(l&&l.d?Object.values(l.d):[])].join('\n').toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every(w=>hay.includes(w));
}
function connRowHTML(e,x){
  const out=x.a===e.id,o=byId.get(out?x.b:x.a);if(!o)return '';
  const r=R(x.rel);
  const opts=relations.map(rr=>{const nm=out?rr.name:invName(rr);return `<option value="${esc(rr.id)}" ${rr.id===x.rel?'selected':''}>${esc(nm)}</option>`;}).join('');
  const flds=(r.fields||[]).map(f=>lfieldHTML(x,r,f)).join('');
  const note=`<div class="lfld wide"><label class="lfl">Note</label><input class="lf" data-lid="${x.id}" data-f="note" placeholder="optional" value="${esc(x.note)}"></div>`;
  const setBtn=`<button class="btn sm ghost cvset" data-act="relset" data-rel="${esc(r.id)}" title="Change which details “${esc(r.name)}” connections have">⚙</button>`;
  return `<div class="crow${x.id===freshLid?' fresh':''}" data-rowlid="${x.id}">
    <div class="cmain">${r.sym?`<span class="cdir ${out?'o':'i'}" title="Reads the same both ways">${out?'→':'←'}</span>`:`<button class="cdir rv ${out?'o':'i'}" data-act="lreverse" data-lid="${x.id}" title="${out?esc(label(e))+' → '+esc(label(o)):esc(label(o))+' → '+esc(label(e))}. Click to reverse the direction.">${out?'→':'←'}</button>`}
      <select class="lrel" data-lid="${x.id}" title="Relationship">${opts}</select>
      ${eaLinkMark(x)?`<div class="cwho">${eaLinkMark(x)}</div>`:''}
      <div class="cwho"><button class="cn" data-act="goto" data-id="${o.id}" style="--c:${nodeColor(o)}" title="Open ${esc(label(o))}"><i class="dot"></i>${esc(label(o))}</button>
      <span class="ctype">${esc(T(o).name)}</span></div></div>
    <div class="cdet">${flds}${note}</div>
    <div class="cend">${setBtn}<button class="x" data-act="lunlink" data-lid="${x.id}" title="Remove this connection">✕</button></div></div>`;
}
function connRowsHTML(e){
  const all=connEdges(e),list=all.filter(x=>connMatches(e,x,connQ));
  if(!all.length)return '<div class="cvempty">No connections yet. Add the first one below.</div>';
  if(!list.length)return `<div class="cvempty">Nothing matches “${esc(connQ)}”. ${all.length} connection${all.length===1?'':'s'} in total.</div>`;
  return list.map(x=>connRowHTML(e,x)).join('');
}
function connHTML(e){
  const t=T(e),all=derived.edges.filter(x=>x.kind==='link'&&(x.a===e.id||x.b===e.id));
  const nOut=all.filter(x=>x.a===e.id).length,nIn=all.length-nOut;
  const sorts=[['added','Order added'],['name','A to Z'],['rel','By relationship']];
  return `<div class="cvhead"><button class="btn sm ghost" data-cv="back" title="Back to the entry">← Back</button>
      <div class="cvt"><span class="pill" style="--c:${t.color}"><i></i>${esc(t.name)}</span><h2>${esc(label(e))}</h2></div>
      <span class="cvn">${nOut} out · ${nIn} in</span></div>
    <div class="cvbar"><input class="f" id="cv-q" placeholder="Filter: a name, a category, a detail…" value="${esc(connQ)}" autocomplete="off">
      <div class="seg2">${sorts.map(([k,n])=>`<button data-cv="sort" data-k="${k}" class="${connSort===k?'on':''}">${n}</button>`).join('')}</div></div>
    <div id="cv-rows">${connRowsHTML(e)}</div>
    <div class="cvadd"><div class="sentence"><span class="subj" style="--c:${t.color}"><i class="dot"></i>${esc(label(e))}</span>
      <select class="f" id="f-rel" aria-label="How they connect">${relOptions(lastRelSel)}</select>
      <div class="rel"><input class="f" id="f-conn" placeholder="…what or who? Search, or type a new name" autocomplete="off"><div id="connlist" class="ac" hidden></div></div></div></div>`;
}
/* after adding: show the newest row, which is the last one, with the add bar right under it */
function connScrollEnd(){
  const body=$('#pbody');
  const rows=$('#cv-rows');
  if(connView&&focusId&&rows)rows.scrollTop=rows.scrollHeight;
  else{const s=$('.sentence');if(s)s.scrollIntoView({block:'end'});}
  clearTimeout(connScrollEnd.t);
  connScrollEnd.t=setTimeout(()=>{freshLid=null;document.querySelectorAll('.fresh').forEach(n=>n.classList.remove('fresh'));},2600);
}

/* ---------------- the list behind a line between two boxes ---------------- */
function pairHTML(){
  const p=pairView,A=byId.get(p.a),B=byId.get(p.b);
  if(!A||!B)return '';
  const rows=p.ids.map(id=>derived.edges.find(x=>x.id===id)).filter(Boolean).map(x=>{
    const f=byId.get(x.a),g=byId.get(x.b),r=R(x.rel);
    if(!f||!g)return '';
    return `<div class="prow" data-cv="link" data-lid="${x.id}" title="Open this connection">
      <button class="cn" data-cv="goto" data-id="${f.id}" style="--c:${nodeColor(f)}"><i class="dot"></i>${esc(label(f))}</button>
      <span class="prel" style="--c:${x.color}">${esc(r.name)} →</span>${r.sym?'':`<button class="x rev" data-act="lreverse" data-lid="${x.id}" title="Reverse the direction">⇄</button>`}
      <button class="cn" data-cv="goto" data-id="${g.id}" style="--c:${nodeColor(g)}"><i class="dot"></i>${esc(label(g))}</button>
      <span class="pnote">${esc(edgeText(x)===r.name?'':edgeText(x))}</span></div>`;
  }).join('');
  return `<div class="cvhead"><button class="btn sm ghost" data-cv="back">← Close</button>
    <div class="cvt"><h2><span style="color:${nodeColor(A)}">${esc(label(A))}</span> <span class="muted">and</span> <span style="color:${nodeColor(B)}">${esc(label(B))}</span></h2></div>
    <span class="cvn">${p.ids.length} connection${p.ids.length===1?'':'s'}</span></div>
    <div class="muted" style="font-size:12.5px;margin:2px 0 12px">Each line below is one real connection between something inside the first box and something inside the second. Click a row for its details, a name to open that entry.</div>
    ${rows}`;
}

/* ---------------- events ---------------- */
panelEl.addEventListener('click',ev=>{
  if(ev.target.closest('[data-act="lreverse"]'))return;   // handled by the panel's action handler
  const b=ev.target.closest('[data-cv]');if(!b)return;
  ev.stopPropagation();
  switch(b.dataset.cv){
    case 'open':if(focusId){connView=true;editing=false;renderPanel();$('#pbody').scrollTop=0;}break;
    case 'back':
      if(pairView){clearOverlay();if(pairView)unfocus();break;}
      connView=false;renderPanel();break;
    case 'sort':connSort=b.dataset.k;renderPanel();break;
    case 'goto':focus(b.dataset.id);break;
    case 'link':{const lid=b.dataset.lid;pairView=null;clearOverlay();focusLink(lid);break;}
  }
},true);
panelEl.addEventListener('input',ev=>{
  const t=ev.target;
  if(t.id==='cv-q'){
    connQ=t.value;const e=byId.get(focusId);if(!e)return;
    const box=$('#cv-rows');if(box)box.innerHTML=connRowsHTML(e);
  }
});
