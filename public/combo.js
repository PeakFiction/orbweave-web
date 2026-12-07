/* Custom dropdown for every input marked data-combo.
   Lists come from the map's own `choices` (editable in Settings > Dropdown lists), from entry names, or from a category field's options. */
(function(){
const pop=document.createElement('div');
pop.id='combo-pop';pop.setAttribute('role','listbox');pop.hidden=true;document.body.appendChild(pop);
let cur=null,shown=[],act=-1,filtering=false,programmatic=false;
const norm=s=>String(s).toLowerCase();
const managed=k=>k==='fld'||Object.prototype.hasOwnProperty.call(DEFAULT_CHOICES,k);
function fieldOf(inp){
  const h=inp.dataset.owner==='rel'?relById.get(inp.dataset.oid):typeById.get(inp.dataset.oid);
  return (h&&h.fields.find(f=>f.key===inp.dataset.fkey))||null;
}

function source(inp){
  const k=inp.dataset.combo;
  if(k==='entries')return entries.filter(e=>e.id!==focusId&&e.name).map(e=>e.name).sort((a,b)=>a.localeCompare(b));
  if(k==='fld'){const f=fieldOf(inp);return f?f.options.split(',').map(s=>s.trim()).filter(Boolean):[];}
  return choices[k]||[];
}
function entryKinds(){const m=new Map();for(const e of entries){const n=e.name;if(!n)continue;const t=T(e).name;m.set(n,m.has(n)&&m.get(n)!==t?'several categories':t);}return m;}
function hl(x,q){
  if(!q)return esc(x);
  const i=norm(x).indexOf(q);if(i<0)return esc(x);
  return esc(x.slice(0,i))+'<mark>'+esc(x.slice(i,i+q.length))+'</mark>'+esc(x.slice(i+q.length));
}
function build(){
  if(!cur||!cur.isConnected){close();return;}
  const k=cur.dataset.combo,all=source(cur),raw=cur.value.trim(),val=norm(raw),q=filtering?val:'';
  shown=(q?all.filter(x=>norm(x).includes(q)):all.slice()).slice(0,3000);
  if(act>=shown.length)act=shown.length-1;
  const kinds=k==='entries'?entryKinds():null;
  let h=shown.map((x,i)=>`<button type="button" class="ci${norm(x)===val?' sel':''}${i===act?' act':''}" data-i="${i}" role="option"><span class="ct">${hl(x,q)}</span>${kinds&&kinds.get(x)?`<span class="ck2">${esc(kinds.get(x))}</span>`:''}${norm(x)===val?'<b class="ck">✓</b>':''}</button>`).join('');
  if(!shown.length)h+=`<div class="cempty">${all.length?'Nothing matches. Keep typing to use your own text.':(k==='entries'?'No other entries yet.':'This list is empty.')}</div>`;
  if(managed(k)){
    if(raw&&!all.some(x=>norm(x)===val))h+=`<button type="button" class="ci add" data-add="1"><span class="ct">＋ Add “${esc(raw)}” to this list</span></button>`;
    h+=`<div class="csep"></div><button type="button" class="ci edit" data-edit="1"><span class="ct">✎ Edit this list…</span></button>`;
  }
  pop.innerHTML=h;
  place();
  const a=pop.querySelector('.ci.act');if(a)a.scrollIntoView({block:'nearest'});
}
function place(){
  const w=cur.closest('.combo')||cur,r=w.getBoundingClientRect();
  pop.style.minWidth=Math.max(r.width,220)+'px';
  pop.style.maxHeight='280px';pop.hidden=false;
  const ph=pop.offsetHeight,below=innerHeight-r.bottom-12,above=r.top-12;
  let top,mh=280;
  if(ph>below&&above>below){mh=Math.min(280,above);top=r.top-Math.min(ph,mh)-4;}
  else{mh=Math.min(280,below);top=r.bottom+4;}
  pop.style.maxHeight=Math.max(120,mh)+'px';
  pop.style.top=Math.max(8,top)+'px';
  pop.style.left=Math.max(8,Math.min(r.left,innerWidth-pop.offsetWidth-8))+'px';
}
function open(inp,all){cur=inp;filtering=!all;act=-1;build();}
function close(){pop.hidden=true;cur=null;act=-1;}
function fire(inp){programmatic=true;inp.dispatchEvent(new Event('input',{bubbles:true}));inp.dispatchEvent(new Event('change',{bubbles:true}));programmatic=false;}
function pick(v){const inp=cur;if(!inp)return;inp.value=v;close();fire(inp);}
function addCurrent(){
  const k=cur.dataset.combo;let v=cur.value.trim();
  if(!v||!managed(k))return;
  if(k==='fld'){
    const f=fieldOf(cur);if(!f)return;
    v=v.replace(/,/g,' ');
    const L=f.options.split(',').map(s=>s.trim()).filter(Boolean);
    if(!L.some(x=>norm(x)===norm(v)))f.options=L.concat(v).join(', ');
    cur.value=v;
  }else if(!choices[k].some(x=>norm(x)===norm(v)))choices[k].push(v);
  commit();pick(v);
}

document.addEventListener('focusin',ev=>{const t=ev.target;if(t.matches&&t.matches('input[data-combo]'))open(t,true);});
document.addEventListener('click',ev=>{const t=ev.target;if(t.matches&&t.matches('input[data-combo]')&&pop.hidden)open(t,true);});
document.addEventListener('input',ev=>{
  const t=ev.target;if(programmatic||!(t.matches&&t.matches('input[data-combo]')))return;
  cur=t;filtering=true;act=-1;build();
});
document.addEventListener('focusout',ev=>{
  const t=ev.target;if(!(t.matches&&t.matches('input[data-combo]')))return;
  setTimeout(()=>{if(cur&&document.activeElement!==cur)close();},120);
});
document.addEventListener('mousedown',ev=>{
  const t=ev.target;
  const cv=t.closest&&t.closest('.combo .cv');
  if(cv){
    ev.preventDefault();
    const inp=cv.parentNode.querySelector('input[data-combo]'),wasOpen=!pop.hidden&&cur===inp;
    if(wasOpen){close();return;}
    inp.focus();open(inp,true);return;
  }
  if(pop.hidden)return;
  if(pop.contains(t)){
    ev.preventDefault();
    const b=t.closest('.ci');if(!b)return;
    if(b.dataset.add)addCurrent();
    else if(b.dataset.edit){
      const k=cur.dataset.combo,o=cur.dataset.owner,id=cur.dataset.oid,fk=cur.dataset.fkey;close();
      if(k==='fld'&&o==='rel'){SET.selRel=id;openSettings('rels',{field:fk});}
      else if(k==='fld'){openSettings('types',{select:id,field:fk});}
      else openSettings('types',{list:k});
    }
    else if(b.dataset.i!==undefined)pick(shown[+b.dataset.i]);
    return;
  }
  if(!(cur&&cur.closest('.combo')&&cur.closest('.combo').contains(t)))close();
},true);
addEventListener('keydown',ev=>{
  const t=ev.target,inp=t&&t.matches&&t.matches('input[data-combo]')?t:null;
  if(!inp)return;
  const isOpen=!pop.hidden&&cur===inp;
  if(ev.key==='ArrowDown'||ev.key==='ArrowUp'){
    ev.preventDefault();ev.stopPropagation();
    if(!isOpen){open(inp,true);return;}
    const n=shown.length;if(n){act=ev.key==='ArrowDown'?(act+1)%n:(act<=0?n-1:act-1);build();}
    return;
  }
  if(ev.key==='Enter'&&isOpen&&act>=0&&shown[act]!==undefined){ev.preventDefault();ev.stopPropagation();pick(shown[act]);return;}
  if(ev.key==='Escape'&&isOpen){ev.preventDefault();ev.stopPropagation();close();return;}
  if(ev.key==='Tab'&&isOpen)close();
},true);
addEventListener('scroll',()=>{if(cur&&!pop.hidden){if(cur.isConnected)place();else close();}},true);
addEventListener('resize',()=>{if(cur&&!pop.hidden)place();});
})();
