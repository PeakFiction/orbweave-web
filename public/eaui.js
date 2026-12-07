'use strict';
/* =====================================================================
   ORBWEAVE enterprise architecture (UI): ArchiMate mapping, model check, matrix, layers, import/export
   Logic lives in ea.js (pure). This file only draws and wires it into the app.
   ===================================================================== */
const EA_ENTRY_COLS=['Domain','ArchiMate type','Layer','Owner','TOGAF state','ADM phase'];
const EA_LINK_COLS=['ArchiMate relationship','ArchiMate check'];
const eaEl=e=>EA.elOf(e,typeById);
const eaInfo=(owner,link)=>EA.linkInfo(owner,link,byId,typeById,relById);
const eaModelNow=()=>({types,relations,entries,ea:eaCfg});
const eaPlateauLabel=k=>(EA.PLATEAUS.find(p=>p[0]===k)||['',''])[1];
const EA_STATUS_TEXT={ok:'Allowed','invalid':'Not allowed by ArchiMate','unmapped-rel':'Connection type not mapped to ArchiMate','unmapped-el':'An end has no ArchiMate type'};
const relLabel=k=>EA.RELS[k]?EA.RELS[k].label:k;
const elLabel=k=>EA.ELEMENTS[k]?EA.ELEMENTS[k].label:'(no type)';
function eaEntryCols(e){const d=EA.ELEMENTS[eaEl(e)];return [e.domain?EA.DOMAIN[e.domain].name:'',d?d.label:'',d?EA.LAYER[d.layer].name:'',e.owner||'',eaPlateauLabel(e.plateau),e.adm?EA.admLabel(e.adm):''];}
function eaLinkCols(e,l){const i=eaInfo(e,l);return [i.relKey?(i.relKey+(i.rev?' (reversed)':'')):'',EA_STATUS_TEXT[i.status]+(i.status==='invalid'?': '+elLabel(i.src)+' to '+elLabel(i.tgt):'')];}

/* ---------------- ArchiMate-style icons (small, in the notation's spirit) ---------------- */
const EA_ICONS={
  ApplicationComponent:'<rect x="7" y="3" width="13" height="12"/><rect x="3" y="6" width="7" height="3" fill="var(--bg,#0d1326)"/><rect x="3" y="11" width="7" height="3" fill="var(--bg,#0d1326)"/>',
  interface:'<circle cx="16" cy="9" r="4"/><path d="M3 9h9"/>',
  collab:'<circle cx="9" cy="9" r="5.5"/><circle cx="15" cy="9" r="5.5"/>',
  service:'<rect x="3" y="4" width="18" height="10" rx="5"/>',
  func:'<path d="M12 2l8 5v9H4V7z"/>',
  process:'<path d="M3 6h11V3l7 6-7 6v-3H3z"/>',
  event:'<path d="M3 4h12a5 5 0 010 10H3l3-5z"/>',
  interaction:'<path d="M11 3a6 6 0 000 12zM13 3a6 6 0 010 12z"/>',
  object:'<rect x="3" y="2" width="18" height="14"/><path d="M3 6h18"/>',
  actor:'<circle cx="12" cy="4" r="2.4"/><path d="M12 6.5v6M7 9h10M12 12.5l-4 4M12 12.5l4 4"/>',
  role:'<ellipse cx="7" cy="9" rx="3" ry="5"/><path d="M7 4h11a3 5 0 010 10H7"/>',
  node:'<path d="M3 6l4-3h14v10l-4 3H3zM3 6h14v10M17 6l4-3"/>',
  device:'<rect x="3" y="3" width="18" height="10" rx="1"/><path d="M8 16h8M12 13v3"/>',
  sysSoft:'<circle cx="13" cy="9" r="6"/><circle cx="8" cy="6" r="3"/>',
  artifact:'<path d="M6 2h8l4 4v10H6zM14 2v4h4"/>',
  capability:'<rect x="3" y="11" width="4" height="4"/><rect x="8" y="11" width="4" height="4"/><rect x="13" y="11" width="4" height="4"/><rect x="8" y="6" width="4" height="4"/><rect x="13" y="6" width="4" height="4"/><rect x="13" y="1" width="4" height="4"/>',
  location:'<path d="M12 16s-5-5-5-8a5 5 0 0110 0c0 3-5 8-5 8z"/><circle cx="12" cy="8" r="1.6"/>',
  grouping:'<path d="M3 5h8v3h10v8H3z" stroke-dasharray="2.4 2"/>',
  goal:'<circle cx="12" cy="9" r="6.5"/><circle cx="12" cy="9" r="3.4"/><circle cx="12" cy="9" r=".8"/>',
  req:'<path d="M7 3h14l-4 12H3z"/>',
  constraint:'<path d="M7 3h14l-4 12H3zM10 3l-4 12"/>',
  principle:'<rect x="3" y="2" width="18" height="14" rx="2"/><path d="M12 5v5M12 12.5v.5"/>',
  driver:'<circle cx="12" cy="9" r="5.5"/><path d="M12 3.5v11M6.5 9h11M8 5l8 8M16 5l-8 8"/>',
  stakeholder:'<ellipse cx="17" cy="9" rx="3" ry="5"/><path d="M17 4H7a3 5 0 000 10h10"/>',
  assessment:'<circle cx="10" cy="8" r="5"/><path d="M14 12l6 5"/>',
  value:'<ellipse cx="12" cy="9" rx="9" ry="6"/>',
  workpackage:'<rect x="3" y="4" width="15" height="10" rx="3"/><path d="M18 6l4 3-4 3"/>',
  plateau:'<path d="M5 4h14M3 9h18M7 14h10"/>',
  gap:'<circle cx="12" cy="9" r="6"/><path d="M3 7h18M3 11h18"/>',
  generic:'<rect x="4" y="3" width="16" height="12" rx="1"/>'
};
const EA_ICON_OF={ApplicationComponent:'ApplicationComponent',ApplicationInterface:'interface',BusinessInterface:'interface',TechnologyInterface:'interface',
  ApplicationCollaboration:'collab',BusinessCollaboration:'collab',TechnologyCollaboration:'collab',
  ApplicationService:'service',BusinessService:'service',TechnologyService:'service',
  ApplicationFunction:'func',BusinessFunction:'func',TechnologyFunction:'func',ApplicationProcess:'process',BusinessProcess:'process',TechnologyProcess:'process',
  ApplicationEvent:'event',BusinessEvent:'event',TechnologyEvent:'event',ImplementationEvent:'event',ApplicationInteraction:'interaction',BusinessInteraction:'interaction',TechnologyInteraction:'interaction',
  DataObject:'object',BusinessObject:'object',Contract:'object',Representation:'object',Product:'object',BusinessActor:'actor',BusinessRole:'role',Node:'node',Device:'device',
  SystemSoftware:'sysSoft',Artifact:'artifact',Capability:'capability',Resource:'capability',ValueStream:'process',CourseOfAction:'process',Location:'location',Grouping:'grouping',
  Goal:'goal',Outcome:'goal',Requirement:'req',Constraint:'constraint',Principle:'principle',Driver:'driver',Stakeholder:'stakeholder',Assessment:'assessment',Meaning:'value',Value:'value',
  WorkPackage:'workpackage',Deliverable:'object',Plateau:'plateau',Gap:'gap',Equipment:'node',Facility:'node',Material:'object',DistributionNetwork:'func',CommunicationNetwork:'func',Path:'func'};
function eaIcon(el,color,w=24,h=18){
  const d=EA.ELEMENTS[el];if(!d)return '';
  const k=EA_ICON_OF[el]||'generic';
  return `<svg class="eaico" width="${w}" height="${h}" viewBox="0 0 24 18" fill="none" stroke="${color||EA.LAYER[d.layer].color}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${EA_ICONS[k]}</svg>`;
}

/* ---------------- mode switch + HUD ---------------- */
function eaApplyMode(){
  document.body.classList.toggle('ea-on',!!eaCfg.on);
  if(!eaCfg.on&&/^dom:/.test(String(activeLens)))activeLens='all';
  const bs=$('#brand span');if(bs)bs.textContent=eaCfg.on?'enterprise':'your map';
  const b=$('#seg button[data-v="layers"]');if(b)b.hidden=!eaCfg.on;
  if(!eaCfg.on&&viewMode==='layers')setView('map');
  const c=$('#counts');
  if(c&&eaCfg.on){
    const a=EA.audit(eaModelNow());
    const bits=[];
    if(a.invalid.length)bits.push(`<button class="lnk warnl" data-ea-check="1" title="ArchiMate does not allow these connections. Open the model check.">${a.invalid.length} not allowed</button>`);
    if(a.unmappedCats.length||a.unmappedRels.length)bits.push(`<button class="lnk" data-ea-check="1" title="Some categories or connection types are not mapped to ArchiMate.">unmapped</button>`);
    c.innerHTML+=` · <span class="eabadge">ArchiMate</span>`+(bits.length?' · '+bits.join(' · '):'');
  }
  eaDiagramSync();
  if(viewMode==='layers')eaLayersSoon();
}

$('#counts').addEventListener('click',ev=>{if(ev.target.closest('[data-ea-check]')){ix.tab='check';setView('index');}});

/* ---------------- read view: facts, badges, connection marks ---------------- */
function eaFactRows(e){
  if(!eaCfg.on)return [];
  const el=eaEl(e),d=EA.ELEMENTS[el],rows=[];
  rows.push(['Domain',e.domain?`<i class="dot" style="--c:${EA.DOMAIN[e.domain].color}"></i> ${esc(EA.DOMAIN[e.domain].name)}`:'<span class="muted">not set</span>']);
  rows.push(['ArchiMate',d?`${esc(d.label)} · ${esc(EA.LAYER[d.layer].name)}`:'<span class="muted">not mapped</span>']);
  if(e.owner)rows.push(['Owner',esc(e.owner)]);
  if(e.plateau)rows.push(['TOGAF state',esc(eaPlateauLabel(e.plateau))]);
  if(e.adm)rows.push(['TOGAF ADM phase',esc(EA.admLabel(e.adm))]);
  if(d&&EA.togafDomain(el))rows.push(['TOGAF domain',esc(EA.togafDomain(el))]);
  return rows;
}
function eaBadges(e){
  if(!eaCfg.on)return [];
  const out=[],el=eaEl(e);
  if(e.domain)out.push(`<span class="badge dom" style="--c:${EA.DOMAIN[e.domain].color}">${esc(EA.DOMAIN[e.domain].name)}</span>`);else out.push('<span class="badge warn" title="Every entry needs a domain. Open the editor and pick one.">No domain</span>');
  if(!el)out.push('<span class="badge">No ArchiMate type</span>');
  if(e.plateau)out.push(`<span class="badge plan">${esc(eaPlateauLabel(e.plateau))}</span>`);
  if(!EA.isRetired(e)){
    if(!String(e.owner||'').trim())out.push('<span class="badge warn">No owner</span>');
    const rv=EA.parseDate(e.reviewed);
    if(!String(e.reviewed||'').trim())out.push('<span class="badge warn" title="Never reviewed">Not reviewed</span>');
    else if(Number.isFinite(rv)&&Date.now()-rv>eaCfg.staleDays*864e5)out.push(`<span class="badge warn" title="Last reviewed ${esc(e.reviewed)}; the limit is ${eaCfg.staleDays} days">Review overdue</span>`);
  }
  return out;
}
function eaRelTag(r){
  if(!eaCfg.on)return '';
  const k=r.ea&&r.ea.rel;
  return k?` <span class="eatag" title="ArchiMate relationship">${esc(relLabel(k))}${r.ea.rev?' ⇄':''}</span>`:' <span class="eatag off" title="Not mapped to an ArchiMate relationship">unmapped</span>';
}
function eaLinkMark(x){
  if(!eaCfg.on)return '';
  const f=findLink(x.id);if(!f)return '';
  const i=eaInfo(f.owner,f.link);
  return i.status==='invalid'?` <span class="eawarn" title="${esc(relLabel(i.relKey))} from ${esc(elLabel(i.src))} to ${esc(elLabel(i.tgt))} is not allowed in ArchiMate">⚠ not allowed</span>`:'';
}
function eaLinkBlock(a,b,l,r){
  if(!eaCfg.on)return '';
  const i=eaInfo(a,l);
  const open='<button class="btn sm ghost" data-ea-open="1">Open the ArchiMate settings</button>';
  if(i.status==='unmapped-rel')return `<div class="eabox"><b>ArchiMate:</b> “${esc(r.name)}” is not mapped to an ArchiMate relationship yet. ${open}</div>`;
  if(i.status==='unmapped-el')return `<div class="eabox"><b>ArchiMate:</b> ${esc(relLabel(i.relKey))}. One end has no ArchiMate element type, so it cannot be checked. ${open}</div>`;
  const dirTxt=`${esc(relLabel(i.relKey))} from <b>${esc(elLabel(i.src))}</b> “${esc(label(i.sourceEntry))}” to <b>${esc(elLabel(i.tgt))}</b> “${esc(label(i.targetEntry))}”`;
  if(i.status==='ok')return `<div class="eabox ok"><b>ArchiMate:</b> ${dirTxt}. Allowed.</div>`;
  const fixes=i.legal.map(k=>`<button class="btn sm" data-ea-fix="${esc(k)}" data-lid="${esc(l.id)}">Make it ${esc(relLabel(k))}</button>`).join(' ');
  return `<div class="eabox bad"><b>Not allowed in ArchiMate:</b> ${dirTxt}.<br>Allowed between ${esc(elLabel(i.src))} and ${esc(elLabel(i.tgt))}: ${i.legal.map(k=>esc(relLabel(k))).join(', ')||'nothing'}.<div class="starters">${fixes}</div><div class="muted small">The file export turns a connection that is not allowed into an association and notes the original.</div></div>`;
}
$('#panel').addEventListener('click',ev=>{
  const nb=ev.target.closest('[data-eanew]');if(nb){eaQuickAdd(nb.dataset.eanew,nb.dataset.parent);return;}
  if(ev.target.closest('[data-ea-open]')){openSettings('ea');return;}
  const f=ev.target.closest('[data-ea-fix]');if(f){const found=findLink(f.dataset.lid);if(found){eaConvertLink(eaInfo(found.owner,found.link),found.owner,found.link,f.dataset.eaFix);if(focusLinkId===f.dataset.lid)renderPanel();}}
});

/* creating or changing a connection: warn, or block in strict mode */
function eaCheckHypo(owner,toId,relId){
  const i=EA.linkInfo(owner,{to:toId,rel:relId},byId,typeById,relById);
  return i;
}
let eaBlocked=false;
function eaRelChangeOK(f,relId){
  if(!eaCfg.on||!eaCfg.strict)return true;
  const i=EA.linkInfo(f.owner,{to:f.link.to,rel:relId},byId,typeById,relById);
  if(i.status!=='invalid')return true;
  toast(`ArchiMate does not allow ${relLabel(i.relKey)} from ${elLabel(i.src)} to ${elLabel(i.tgt)}. Strict mode kept the old type.`,{warn:true,ms:7000});
  return false;
}
function eaGuard(from,to,relId){
  if(!eaCfg.on||!from||!to)return true;
  const i=eaCheckHypo(from,to.id,relId);
  if(i.status!=='invalid')return true;
  const msg=`ArchiMate does not allow ${relLabel(i.relKey)} from ${elLabel(i.src)} to ${elLabel(i.tgt)}. Allowed: ${i.legal.map(relLabel).join(', ')||'nothing'}.`;
  if(eaCfg.strict){eaBlocked=true;toast(msg+' Not created. Choose another connection type, or turn strict mode off in Settings.',{warn:true,ms:9000});return false;}
  toast(msg+' Created anyway. It is flagged in the model check.',{warn:true,ms:8000});
  return true;
}

/* ---------------- entry editor: Architecture section ---------------- */
function eaElementOptions(sel,blank){
  return `<option value="">${esc(blank)}</option>`+EA.LAYERS.map(L=>{
    const els=EA.EL_LIST.filter(x=>x[2]===L.id);
    return els.length?`<optgroup label="${esc(L.name)}">${els.map(x=>`<option value="${x[0]}" ${sel===x[0]?'selected':''}>${esc(x[1])}</option>`).join('')}</optgroup>`:'';
  }).join('');
}
function eaEditHTML(e){
  const t=T(e),catEl=t.ea&&t.ea.el,cur=eaEl(e),sug=cur?EA.suggestedPhases(cur):[];
  const adm=`<option value="">—</option>`+EA.ADM_PHASES.map(([k,n])=>`<option value="${k}" ${e.adm===k?'selected':''}>${esc(n)}${sug.includes(k)?' (suggested)':''}</option>`).join('');
  const pl=`<option value="">—</option>`+EA.PLATEAUS.map(([k,n])=>`<option value="${k}" ${e.plateau===k?'selected':''}>${esc(n)}</option>`).join('');
  const d=EA.ELEMENTS[cur];
  return `<label class="l" for="f-eael">ArchiMate element type</label>
    <select class="f" id="f-eael">${eaElementOptions(e.eaEl,catEl?`Same as the category (${elLabel(catEl)})`:'Not mapped (set it on the category in Settings)')}</select>
    <div class="muted small" style="margin-top:4px">${d?`${eaIcon(cur,null,22,16)} ${esc(d.label)} · ${esc(EA.LAYER[d.layer].name)} layer · TOGAF domain: ${esc(EA.togafDomain(cur)||'—')}`:'No type yet, so connections to this entry cannot be checked.'}</div>
    <div class="two"><div><label class="l" for="f-owner">Owner (person or unit)</label><input class="f" id="f-owner" value="${esc(e.owner)}" autocomplete="off"></div>
    <div><label class="l" for="f-plateau">TOGAF state</label><select class="f" id="f-plateau">${pl}</select></div></div>
    <label class="l" for="f-adm">TOGAF ADM phase</label><select class="f" id="f-adm">${adm}</select>
    <div class="muted small" style="margin-top:4px">Lifecycle is the Status field and review date is Last reviewed, both under Details. Phase suggestions are a convenience, not part of the standard.</div>`;
}
$('#pbody').addEventListener('input',ev=>{
  const t=ev.target,e=byId.get(focusId);if(!e||!editing||!t.id)return;
  if(t.id==='f-eael'){e.eaEl=t.value;touch(e);derive();renderPanel();commit();}
  else if(t.id==='f-owner'){e.owner=t.value;touch(e);changedSoon(e);}
  else if(t.id==='f-plateau'){e.plateau=t.value;touch(e);changedSoon(e);}
  else if(t.id==='f-adm'){e.adm=t.value;touch(e);changedSoon(e);}
});

/* ---------------- converting links ---------------- */
function eaRelFor(key,directed){
  let r=relations.find(x=>x.ea&&x.ea.rel===key&&!x.ea.rev&&(key!=='Association'||(!x.sym)===directed));
  if(r)return r;
  const d=EA.RELS[key],sym=key==='Association'&&!directed;
  r=addConnectionType(d.phrase,sym?d.phrase:d.inverse,{sym,flow:d.moves});
  r.color=d.color;r.ea={rel:key,rev:false};
  r.fields=(EA.REL_FIELDS[key]||[]).map(f=>normField(f));
  return r;
}
/* make `link` (owned by `owner`) an ArchiMate relationship of type `key`; the link is re-created on the ArchiMate source entry */
function eaConvertLink(info,owner,link,key,batch=false){
  const src=info.sourceEntry||owner,tgt=info.targetEntry||byId.get(link.to);
  const rel=eaRelFor(key,false);
  const old=info.rel,details=linkVals(link,old).map(x=>`${x.f.label}: ${x.v}`).join('; ');
  const was=`Was “${old.name}”${details?' ('+details+')':''}`;
  owner.links=owner.links.filter(x=>x.id!==link.id);
  const nl={id:link.id,to:tgt.id,rel:rel.id,note:[link.note,was].filter(Boolean).join(' · '),d:{},xid:link.xid};
  if(src.links.some(x=>x.to===tgt.id&&x.rel===rel.id)){}else src.links.push(nl);
  touch(owner);touch(src);
  if(!batch){derive();reheat(.3);commit();toast(`Changed to ${relLabel(key)}.`,{ms:2400});refreshAfterSchema();}
}

/* ---------------- Settings: Architecture tab ---------------- */
const EA_UI={recolor:true};
function eaSettingsHTML(){
  const cfg=eaCfg,a=EA.audit(eaModelNow());
  const catRows=types.map(t=>{
    const n=entries.filter(e=>e.type===t.id).length,cur=t.ea&&t.ea.el,d=EA.ELEMENTS[cur];
    const own=EA.domKey(t.domain),auto=EA.domainOfEl(cur);
    const dopt=`<option value="" ${own?'':'selected'}>${auto?'Same as the element ('+esc(EA.DOMAIN[auto].name)+')':'Any domain'}</option>`+EA.DOMAINS.map(([k,nm])=>`<option value="${k}" ${own===k?'selected':''}>${esc(nm)}</option>`).join('');
    return `<tr><td>${shapeSVG(t.shape,t.color,20)} <b>${esc(t.name)}</b> <span class="muted">${n}</span></td><td><select class="f" data-eatype="${esc(t.id)}">${eaElementOptions(cur,'Not mapped')}</select></td><td><select class="f" data-eadom="${esc(t.id)}">${dopt}</select></td><td class="muted small">${d?esc(EA.LAYER[d.layer].name):''}</td></tr>`;
  }).join('')||'<tr><td colspan="4" class="muted">No categories yet.</td></tr>';
  const rc=new Map();for(const x of derived.edges)if(x.kind==='link')rc.set(x.rel,(rc.get(x.rel)||0)+1);
  const bad=new Map();for(const i of a.invalid)bad.set(i.rel.id,(bad.get(i.rel.id)||0)+1);
  const relRows=relations.map(r=>{
    const cur=r.ea&&r.ea.rel,n=rc.get(r.id)||0,b=bad.get(r.id)||0;
    return `<tr><td><i class="dot" style="--c:${r.color}"></i> <b>${esc(r.name)}</b>${r.sym?'':` <span class="muted small">/ ${esc(r.inverse)}</span>`} <span class="muted">${n}</span></td>
      <td><select class="f" data-earel="${esc(r.id)}"><option value="">Not mapped</option>${EA.REL_ORDER.map(k=>`<option value="${k}" ${cur===k?'selected':''}>${esc(relLabel(k))}</option>`).join('')}</select></td>
      <td><label class="chk small" title="Tick if ArchiMate reads it the other way round, for example “is part of”: ArchiMate puts the whole first."><input type="checkbox" data-earev="${esc(r.id)}" ${r.ea&&r.ea.rev?'checked':''} ${cur?'':'disabled'}> reversed</label></td>
      <td class="small ${b?'warnl':'muted'}">${cur&&n?(b?`${b} not allowed`:'all allowed'):''}</td></tr>`;
  }).join('');
  const have=new Set(types.map(t=>t.ea&&t.ea.el));
  const chips=EA.LAYERS.map(L=>{
    const els=EA.EL_LIST.filter(x=>x[2]===L.id&&!have.has(x[0]));
    return els.length?`<div class="muted small" style="margin:10px 0 2px"><i class="dot" style="--c:${L.color}"></i> ${esc(L.name)}</div><div class="starters">${els.map(x=>`<button class="tdot" data-eaadd="${x[0]}" style="--c:${L.color}">${eaIcon(x[0],L.color,20,14)}${esc(x[1])}</button>`).join('')}</div>`:'';
  }).join('');
  return `<div class="mb"><div class="scroll dtab wide">
    <div class="card"><h4>Enterprise mode (ArchiMate ${EA.VERSION})</h4>
      <p class="muted" style="font-size:13px;margin-top:0">Binds your categories to ArchiMate element types and your connection types to ArchiMate relationships. Orbweave then checks every connection against the ArchiMate relationship table, adds an Architecture section, a Layers view, a Matrix and a Model check, and can export and import the Open Group exchange file. Free-form maps are not affected while this is off.</p>
      <label class="chk"><input type="checkbox" data-eaon="1" ${cfg.on?'checked':''}> Turn on Enterprise mode for this file</label>
      <label class="chk" style="margin-top:6px"><input type="checkbox" data-eastrict="1" ${cfg.strict?'checked':''}> Strict: refuse to create a connection ArchiMate does not allow (otherwise it is created and flagged)</label>
      <div class="two" style="margin-top:10px"><div><label class="l" for="ea-stale">Review is overdue after (days)</label><input class="f" id="ea-stale" type="number" min="30" max="3650" data-eastale="1" value="${cfg.staleDays}"></div><div></div></div>
      <div class="btnrow"><button class="btn" data-eaact="tour">Enterprise tutorial</button><button class="btn" data-eaact="docs">Documentation</button><button class="btn" data-eaact="xmlout">Export ArchiMate XML…</button><button class="btn" data-eaact="xmlin">Import ArchiMate XML…</button><button class="btn" data-eaact="check">Open the model check (${a.invalid.length} not allowed, ${a.unmappedCats.length+a.unmappedRels.length} unmapped)</button></div></div>
    <div class="card"><h4>Getting started</h4><ol class="muted small" style="margin:0;padding-left:18px;line-height:1.8">
      <li>Tick the box above. Orbweave suggests an ArchiMate element for each category by its name.</li>
      <li>Check the two tables below. Change a row with its drop-down; nothing here needs code.</li>
      <li>Use <b>Layers</b> at the top to read the whole model without the tangle, and <b>＋</b> there to add things in place.</li>
      <li>Open <b>Index → Model check</b> to see anything ArchiMate would not allow, and fix whole groups at once.</li></ol></div>
    <div class="card"><h4>Category → ArchiMate element</h4>
      <p class="muted small" style="margin-top:0">Every entry in a category gets its element type from here. One entry can override it in its own Architecture section. A category sits inside one domain; entries can also have a domain and no category at all.</p>
      <table class="eatbl"><thead><tr><th>Category</th><th>ArchiMate element</th><th>Domain</th><th>Layer</th></tr></thead><tbody>${catRows}</tbody></table>
      <label class="chk" style="margin-top:8px"><input type="checkbox" data-earecolor="1" ${EA_UI.recolor?'checked':''}> When I pick an element, also give the category that layer’s colour and the matching shape</label>
      <div class="btnrow"><button class="btn" data-eaact="suggest">Suggest from category names</button><button class="btn" data-eaact="recolor">Colour mapped categories by layer</button><button class="btn" data-eaact="filldom">Fill in missing entry domains${a.noDomain.length?' ('+a.noDomain.length+')':''}</button></div></div>
    <div class="card"><h4>Connection type → ArchiMate relationship</h4>
      <p class="muted small" style="margin-top:0">Direction matters. ArchiMate relationships run from source to target, and the connection is checked in that direction.</p>
      <table class="eatbl"><thead><tr><th>Connection type</th><th>ArchiMate relationship</th><th></th><th>Check</th></tr></thead><tbody>${relRows}</tbody></table>
      <div class="btnrow"><button class="btn" data-eaact="starterconn">Add the standard ArchiMate connection types</button><button class="btn" data-eaact="statuses">Add lifecycle suggestions to Status</button></div></div>
    <div class="card"><h4>Add a category for an ArchiMate element</h4>${chips||'<div class="muted small">All element types already have a category.</div>'}</div>
    <div class="card"><h4>Notes</h4><p class="muted small" style="margin:0;line-height:1.6">The allowed-relationship table is ArchiMate ${EA.VERSION}, taken from the open-source Archi project (MIT, see NOTICE). TOGAF tags (state, ADM phase, domain) are properties on entries and are exported as properties, not as standard ArchiMate concepts. Diagrams are not part of the model export in this version.</p></div>
  </div></div>`;
}
/* one saved view per ArchiMate layer in use, so the map can show a single layer at a time */
function eaEnsureLenses(){
  const byLayer=new Map();
  for(const t of types){const d=t.ea&&EA.ELEMENTS[t.ea.el];if(!d)continue;if(!byLayer.has(d.layer))byLayer.set(d.layer,[]);byLayer.get(d.layer).push(t.id);}
  lenses=lenses.filter(l=>!/^ea-layer-/.test(l.id)||byLayer.has(l.id.slice(9)));
  if(byLayer.size<2){lenses=lenses.filter(l=>!/^ea-layer-/.test(l.id));return;}
  for(const [layer,ids] of byLayer){
    const id='ea-layer-'+layer,hidden=types.filter(t=>!ids.includes(t.id)).map(t=>t.id);
    const v={id,name:EA.LAYER[layer].name+' layer only',hiddenTypes:hidden,hiddenRels:[],mentions:true};
    const i=lenses.findIndex(l=>l.id===id);
    if(i<0)lenses.push(normLens(v));else Object.assign(lenses[i],{hiddenTypes:hidden,name:v.name});
  }
}
function eaSuggestAll(){
  let n=0;
  for(const t of types)if(!(t.ea&&t.ea.el)){const k=EA.suggestElement(t.name);if(k){t.ea={el:k};n++;if(EA_UI.recolor)eaStyle(t,k);}}
  return n;
}
function eaStyle(t,k){const d=EA.ELEMENTS[k];if(d){t.color=d.color;t.shape=d.shape;}}
$('#modal').addEventListener('change',ev=>{
  if(SET.tab!=='ea')return;
  const t=ev.target,ds=t.dataset||{};
  const done=()=>{eaCfg.on&&eaEnsureLenses();derive();refreshAfterSchema();rerenderKeepingFocus();};
  if(ds.eaon){
    eaCfg.on=t.checked;
    if(eaCfg.on&&!types.some(x=>x.ea&&x.ea.el)){const n=eaSuggestAll();if(n)toast(`Suggested an ArchiMate type for ${n} categor${n===1?'y':'ies'}. Check them below.`,{ms:6000});}
    if(eaCfg.on){const nd=EA.fillDomains(eaModelNow());if(nd)toast(`Gave ${nd} entr${nd===1?'y':'ies'} a domain from its category. Check the ones still marked “No domain”.`,{ms:6000});}
    if(eaCfg.on&&!relations.some(x=>x.ea&&x.ea.rel)){const b=relById.get('related');if(b&&!b.ea)b.ea={rel:'Association',rev:false};}
    done();return;}
  if(ds.eastrict){eaCfg.strict=t.checked;commit();return;}
  if(ds.eastale){const v=Math.round(+t.value);if(Number.isFinite(v)){eaCfg.staleDays=Math.max(30,Math.min(3650,v));commit();renderHud();}return;}
  if(ds.earecolor){EA_UI.recolor=t.checked;return;}
  if(ds.eatype){const ty=typeById.get(ds.eatype);if(!ty)return;ty.ea=t.value?{el:t.value}:undefined;if(t.value&&EA_UI.recolor)eaStyle(ty,t.value);done();return;}
  if(ds.eadom){const ty=typeById.get(ds.eadom);if(!ty)return;if(t.value)ty.domain=t.value;else delete ty.domain;done();return;}
  if(ds.earel){const r=relById.get(ds.earel);if(!r)return;r.ea=t.value?{rel:t.value,rev:!!(r.ea&&r.ea.rev)}:undefined;done();return;}
  if(ds.earev){const r=relById.get(ds.earev);if(r&&r.ea){r.ea.rev=t.checked;done();}return;}
});
$('#modal').addEventListener('click',ev=>{
  if(SET.tab!=='ea')return;
  const b=ev.target.closest('[data-eaact],[data-eaadd]');if(!b)return;
  const done=()=>{eaCfg.on&&eaEnsureLenses();derive();refreshAfterSchema();renderSettings();};
  if(b.dataset.eaadd){
    const k=b.dataset.eaadd,d=EA.ELEMENTS[k],t=addCategory(d.label);t.ea={el:k};eaStyle(t,k);done();return;}
  switch(b.dataset.eaact){
    case 'check':if(draft&&draft.dirty){toast('Save or revert your settings changes first.',{warn:true});return;}closeModal();ix.tab='check';setView('index');break;
    case 'xmlout':case 'xmlin':
      if(draft&&draft.dirty){toast('Save or revert your settings changes first.',{warn:true});return;}
      closeModal();b.dataset.eaact==='xmlout'?eaExportFlow():eaImportFlow();break;
    case 'tour':closeModal();startTutorial({mode:'enterprise'});break;
    case 'docs':openDocs('ent-overview');break;
    case 'suggest':{const n=eaSuggestAll();toast(n?`Suggested ${n} mapping${n===1?'':'s'}.`:'Nothing more to suggest from the names.',{ms:3000});done();break;}
    case 'filldom':{const n=EA.fillDomains(eaModelNow());toast(n?`Gave ${n} entr${n===1?'y':'ies'} a domain.`:'Nothing more can be worked out from the categories. Open an entry and pick its domain.',{ms:4200});done();break;}
    case 'recolor':for(const t of types)if(t.ea&&t.ea.el)eaStyle(t,t.ea.el);done();break;
    case 'starterconn':{
      const add=EA.starterConnections(eaModelNow());
      for(const r of add){
        const nr=normRel(Object.assign({},r,{fields:r.fields}));
        if(relById.has(nr.id))nr.id=uid('r');
        relations.push(nr);relById.set(nr.id,nr);
      }
      const base=relById.get('related');if(base&&!base.ea)base.ea={rel:'Association',rev:false};
      toast(add.length?`Added ${add.length} ArchiMate connection type${add.length===1?'':'s'}.`:'All standard ArchiMate connection types are already there.',{ms:3200});
      done();break;}
    case 'statuses':{
      for(const s of ['Planned','In development','Active','Phasing out','Retired'])if(!choices.status.some(x=>x.toLowerCase()===s.toLowerCase()))choices.status.push(s);
      commit();toast('Lifecycle suggestions added to the Status list.',{ms:2600});break;}
  }
});

/* ---------------- Index: Model check ---------------- */
function eaIndexTabs(){
  if(!eaCfg.on)return '';
  return `<button class="tab ${ix.tab==='check'?'on':''}" data-tab="check">Model check</button><button class="tab ${ix.tab==='matrix'?'on':''}" data-tab="matrix">Matrix</button>`;
}
function eaIndexBar(){return '';}
const EA_FILTERS=[['noowner','No owner'],['nolife','No lifecycle'],['stale','Review overdue'],['unreviewed','Never reviewed'],['nodomain','No domain'],['unmapped','No ArchiMate type'],['invalid','Has a connection not allowed']];
const ixFilters=()=>eaCfg.on?IX_FILTERS.concat(EA_FILTERS):IX_FILTERS;
function eaPass(e){
  if(!eaCfg.on)return undefined;
  const f=ix.filter;
  if(!EA_FILTERS.some(x=>x[0]===f))return undefined;
  if(f==='nodomain')return !e.domain;
  if(f==='unmapped')return !eaEl(e);
  if(EA.isRetired(e)&&f!=='invalid')return false;
  if(f==='noowner')return !String(e.owner||'').trim();
  if(f==='nolife')return !String(e.status||'').trim();
  if(f==='unreviewed')return !String(e.reviewed||'').trim();
  if(f==='stale'){const rv=EA.parseDate(e.reviewed);return String(e.reviewed||'').trim()&&Number.isFinite(rv)&&Date.now()-rv>eaCfg.staleDays*864e5;}
  if(f==='invalid')return e.links.some(l=>byId.has(l.to)&&eaInfo(e,l).status==='invalid')||entries.some(o=>o.links.some(l=>l.to===e.id&&eaInfo(o,l).status==='invalid'));
  return true;
}
const eaGroupKey=i=>[i.rel.id,i.src,i.tgt,i.rev?1:0].join('|');
function eaCheckHTML(){
  const a=EA.audit(eaModelNow());
  const stat=(n,t,cls='')=>`<div class="eastat ${cls}"><b>${n}</b><span>${esc(t)}</span></div>`;
  const mapped=a.entries-a.unmappedEntries.length;
  const layers=EA.LAYERS.filter(L=>a.byLayer[L.id]).map(L=>`<span class="pillf" style="border-color:${L.color}"><i class="dot" style="--c:${L.color}"></i> ${esc(L.name)} ${a.byLayer[L.id]}</span>`).join(' ');
  const groups=new Map();
  for(const i of a.invalid){const k=eaGroupKey(i);if(!groups.has(k))groups.set(k,{k,i,items:[]});groups.get(k).items.push(i);}
  const gl=[...groups.values()].sort((x,y)=>y.items.length-x.items.length);
  const gHTML=gl.length?`<table class="eatbl"><thead><tr><th>Connection</th><th>From → To (ArchiMate direction)</th><th>Count</th><th>Allowed instead</th><th>Change all to</th></tr></thead><tbody>${gl.map(g=>{
      const i=g.i;
      return `<tr class="eagrp"><td>${esc(i.rel.name)} <span class="eatag">${esc(relLabel(i.relKey))}${i.rev?' ⇄':''}</span></td><td>${esc(elLabel(i.src))} → ${esc(elLabel(i.tgt))}</td><td><b>${g.items.length}</b></td>
        <td class="small">${i.legal.map(relLabel).join(', ')||'<span class="warnl">nothing</span>'}</td>
        <td>${i.legal.length?`<select class="f" data-eagsel="${esc(g.k)}">${i.legal.map(k=>`<option value="${k}" ${k==='Association'?'selected':''}>${esc(relLabel(k))}</option>`).join('')}</select> <button class="btn sm" data-eagfix="${esc(g.k)}">Change ${g.items.length}</button>`:''}</td></tr>`;}).join('')}</tbody></table>
      <div class="muted small" style="margin-top:6px">“Change all” moves each connection to the entry that is the ArchiMate source, keeps its note, and records what it used to be in the note. Undo with Ctrl/⌘+Z.</div>
      <details style="margin-top:10px"><summary class="muted">Show the first 200 connections</summary><table class="eatbl"><thead><tr><th>From</th><th>Connection</th><th>To</th></tr></thead><tbody>${a.invalid.slice(0,200).map(i=>`<tr><td><a class="ref" data-go="${i.owner.id}" style="--c:${nodeColor(i.owner)}">${esc(label(i.owner))}</a></td><td>${esc(i.rel.name)}</td><td><a class="ref" data-go="${i.target.id}" style="--c:${nodeColor(i.target)}">${esc(label(i.target))}</a></td></tr>`).join('')}</tbody></table></details>
      <div class="btnrow"><button class="btn sm" data-eacsv="invalid">Download this list (.csv)</button></div>`
    :`<div class="muted">${a.links?'Every mapped connection is allowed by ArchiMate.':'No connections yet.'}</div>`;
  const fl=(f,n,t)=>`<button class="pillf" data-eaflt="${f}" ${n?'':'disabled'}>${esc(t)} <b>${n}</b></button>`;
  return `<div class="eachk">
    <div class="eastats">${stat(mapped+' / '+a.entries,'entries have an ArchiMate type',mapped===a.entries?'good':'')}${stat(a.ok+' / '+a.links,'connections allowed',a.ok===a.links&&a.links?'good':'')}${stat(a.invalid.length,'not allowed',a.invalid.length?'bad':'good')}${stat(a.unmappedLinks,'cannot be checked (unmapped)',a.unmappedLinks?'warn':'good')}</div>
    <div class="eaby">${layers||'<span class="muted">No entries have an ArchiMate type yet.</span>'}</div>
    <div class="eaby" style="margin-top:6px">${EA.DOMAINS.map(([k,n,c])=>`<span class="pillf" style="border-color:${c}"><i class="dot" style="--c:${c}"></i> ${esc(n)} domain ${a.byDomain[k]||0}</span>`).join(' ')}${a.noDomain.length?` <span class="pillf warnl">${a.noDomain.length} without a domain</span> <button class="btn sm" data-eaact3="filldom">Fill in from categories</button>`:''}</div>
    ${a.unmappedCats.length||a.unmappedRels.length?`<h4>Not mapped yet</h4><div class="muted small">${a.unmappedCats.length?'Categories: '+a.unmappedCats.map(t=>`<b>${esc(t.name)}</b>`).join(', ')+'. ':''}${a.unmappedRels.length?'Connection types: '+a.unmappedRels.map(t=>`<b>${esc(t.name)}</b>`).join(', ')+'. ':''} <button class="btn sm" data-ea-open="1">Map them in Settings</button></div>`:''}
    <h4>Connections ArchiMate does not allow</h4>${gHTML}
    <h4>Governance</h4><div class="eafl">${fl('noowner',a.noOwner.length,'No owner')}${fl('nolife',a.noLifecycle.length,'No lifecycle status')}${fl('unreviewed',a.neverReviewed.length,'Never reviewed')}${fl('stale',a.stale.length,'Review overdue (>'+eaCfg.staleDays+' days)')}${fl('nodomain',a.noDomain.length,'No domain')}${fl('unmapped',a.unmappedEntries.length,'No ArchiMate type')}</div>
    <div class="muted small" style="margin-top:6px">Retired and archived entries are left out of the owner, lifecycle and review checks. ${a.orphans.length} entr${a.orphans.length===1?'y has':'ies have'} no connections.</div>
  </div>`;
}
/* ---------------- Index: Matrix ---------------- */
const EA_MX={row:'ApplicationComponent',col:'ApplicationComponent',rel:'',q:'',linked:true};
const EA_REL_SHORT={Composition:'C',Aggregation:'Ag',Assignment:'As',Realization:'R',Serving:'S',Access:'Ac',Influence:'In',Triggering:'T',Flow:'F',Specialization:'Sp',Association:'·'};
function eaMatrixHTML(){
  const usedEls=[...new Set(entries.map(eaEl).filter(Boolean))].sort((a,b)=>elLabel(a).localeCompare(elLabel(b)));
  if(!usedEls.length)return '<div class="empty">Map your categories to ArchiMate elements first (Settings, Enterprise).</div>';
  if(!usedEls.includes(EA_MX.row))EA_MX.row=usedEls[0];
  if(!usedEls.includes(EA_MX.col))EA_MX.col=usedEls[0];
  const opts=sel=>usedEls.map(k=>`<option value="${k}" ${sel===k?'selected':''}>${esc(elLabel(k))}</option>`).join('');
  const cells=new Map(),rowsUsed=new Set(),colsUsed=new Set();
  const q=EA_MX.q.trim().toLowerCase();
  const keep=e=>!q||e.name.toLowerCase().includes(q)||e.full.toLowerCase().includes(q);
  for(const e of entries)for(const l of e.links){
    const o=byId.get(l.to);if(!o)continue;
    const i=eaInfo(e,l);if(!i.relKey||!i.src||!i.tgt)continue;
    if(i.src!==EA_MX.row||i.tgt!==EA_MX.col)continue;
    if(EA_MX.rel&&i.relKey!==EA_MX.rel)continue;
    const s=i.sourceEntry,t=i.targetEntry,k=s.id+'|'+t.id;
    if(!cells.has(k))cells.set(k,[]);cells.get(k).push(i);rowsUsed.add(s.id);colsUsed.add(t.id);
  }
  const rowsAll=entries.filter(e=>eaEl(e)===EA_MX.row&&keep(e)&&(!EA_MX.linked||rowsUsed.has(e.id))).sort((a,b)=>label(a).localeCompare(label(b)));
  const colsAll=entries.filter(e=>eaEl(e)===EA_MX.col&&keep(e)&&(!EA_MX.linked||colsUsed.has(e.id))).sort((a,b)=>label(a).localeCompare(label(b)));
  const CAP=120,rows=rowsAll.slice(0,CAP),cols=colsAll.slice(0,CAP);
  const relOpts=`<option value="">Any relationship</option>`+EA.REL_ORDER.map(k=>`<option value="${k}" ${EA_MX.rel===k?'selected':''}>${esc(relLabel(k))}</option>`).join('');
  const bar=`<div class="bar" style="padding:0 0 10px"><span class="muted small">Rows</span><select class="f" id="mx-row" style="max-width:200px">${opts(EA_MX.row)}</select><span class="muted small">Columns</span><select class="f" id="mx-col" style="max-width:200px">${opts(EA_MX.col)}</select>
    <select class="f" id="mx-rel" style="max-width:170px">${relOpts}</select><input id="mx-q" placeholder="Filter by name…" value="${esc(EA_MX.q)}" style="max-width:200px">
    <label class="chk small"><input type="checkbox" id="mx-linked" ${EA_MX.linked?'checked':''}> only entries with a connection here</label></div>`;
  const note=(rowsAll.length>CAP||colsAll.length>CAP)?`<div class="muted small" style="margin-bottom:6px">Showing the first ${CAP} of ${rowsAll.length} rows and ${colsAll.length} columns. Filter by name to narrow it.</div>`:'';
  if(!rows.length||!cols.length)return `<div class="eamx">${bar}<div class="empty">No ${esc(EA_MX.rel?relLabel(EA_MX.rel)+' ':'')}connections from ${esc(elLabel(EA_MX.row))} to ${esc(elLabel(EA_MX.col))}.</div></div>`;
  const body=rows.map(r=>`<tr><th class="rh"><a class="ref" data-go="${r.id}" style="--c:${nodeColor(r)}">${esc(label(r))}</a></th>${cols.map(c=>{
    const v=cells.get(r.id+'|'+c.id);
    if(!v)return '<td></td>';
    const t=v.map(i=>`${relLabel(i.relKey)}: ${i.owner===i.sourceEntry?label(i.owner)+' → '+label(i.target):label(i.target)+' → '+label(i.owner)} (${i.rel.name})${i.status==='invalid'?' — not allowed':''}`).join('\n');
    return `<td class="hit ${v.some(i=>i.status==='invalid')?'bad':''}" title="${esc(t)}">${[...new Set(v.map(i=>EA_REL_SHORT[i.relKey]))].join(' ')}</td>`;}).join('')}</tr>`).join('');
  return `<div class="eamx">${bar}${note}<div class="mxwrap"><table class="eamt"><thead><tr><th class="rh"></th>${cols.map(c=>`<th class="ch"><div><a class="ref" data-go="${c.id}" style="--c:${nodeColor(c)}">${esc(label(c))}</a></div></th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>
    <div class="muted small" style="margin-top:6px">Read across: the row entry is the ArchiMate source. ${EA.REL_ORDER.map(k=>`${EA_REL_SHORT[k]} = ${k}`).join(' · ')}</div></div>`;
}
/* events for the two index tabs */
$('#index').addEventListener('change',ev=>{
  const t=ev.target;
  if(t.id==='mx-row'){EA_MX.row=t.value;renderIndexBody();}
  else if(t.id==='mx-col'){EA_MX.col=t.value;renderIndexBody();}
  else if(t.id==='mx-rel'){EA_MX.rel=t.value;renderIndexBody();}
  else if(t.id==='mx-linked'){EA_MX.linked=t.checked;renderIndexBody();}
});
$('#index').addEventListener('input',ev=>{if(ev.target.id==='mx-q'){EA_MX.q=ev.target.value;const p=ev.target.selectionStart;renderIndexBody();const n=$('#mx-q');if(n){n.focus();try{n.setSelectionRange(p,p);}catch(_){}}}});
$('#index').addEventListener('click',ev=>{
  if(ev.target.closest('[data-ea-open]')){openSettings('ea');return;}
  const fd=ev.target.closest('[data-eaact3]');if(fd){const n=EA.fillDomains(eaModelNow());toast(n?`Gave ${n} entr${n===1?'y':'ies'} a domain.`:'Nothing more can be worked out from the categories. Open an entry and pick its domain.',{ms:4200});if(n){derive();commit();renderIndex();}return;}
  const xb=ev.target.closest('[data-eaact2]');if(xb){xb.dataset.eaact2==='export'?eaExportFlow():eaImportFlow();return;}
  const f=ev.target.closest('[data-eaflt]');if(f&&!f.disabled){ix.tab='entries';ix.filter=f.dataset.eaflt;ix.type=null;ix.q='';renderIndex();return;}
  const g=ev.target.closest('[data-eagfix]');
  if(g){
    const k=g.dataset.eagfix,sel=$$('[data-eagsel]').find(x=>x.dataset.eagsel===k),key=sel?sel.value:'Association';
    const a=EA.audit(eaModelNow()),items=a.invalid.filter(i=>eaGroupKey(i)===k);
    if(!items.length)return;
    if(!confirm(`Change ${items.length} connection${items.length===1?'':'s'} to ${relLabel(key)}? Each keeps its note and records what it was.`))return;
    for(const i of items)eaConvertLink(i,i.owner,i.link,key,true);
    derive();reheat(.4);commit();toast(`Changed ${items.length} connection${items.length===1?'':'s'} to ${relLabel(key)}.`,{ms:4000});renderHud();renderIndex();return;
  }
  const c=ev.target.closest('[data-eacsv]');
  if(c){
    const a=EA.audit(eaModelNow());
    const rows=[['From','From type','Connection','ArchiMate relationship','To','To type','Allowed instead']];
    for(const i of a.invalid)rows.push([i.owner.name,elLabel(eaEl(i.owner)),i.rel.name,i.relKey+(i.rev?' (reversed)':''),i.target.name,elLabel(eaEl(i.target)),i.legal.map(relLabel).join('; ')]);
    downloadBlob(new Blob([toCSV(rows)],{type:'text/csv'}),'orbweave-not-allowed-'+stamp()+'.csv');
  }
});

/* ---------------- Layers view ---------------- */
const EA_LV={q:'',group:'parent',hideRetired:false};
let layersT=0;
function eaLayersSoon(){clearTimeout(layersT);layersT=setTimeout(()=>{if(viewMode==='layers')renderLayers();},160);}
function eaParents(){
  const parent=new Map();
  for(const e of entries)for(const l of e.links){
    const r=relById.get(l.rel),k=r&&r.ea&&r.ea.rel;
    if(k!=='Aggregation'&&k!=='Composition')continue;
    const o=byId.get(l.to);if(!o)continue;
    const whole=r.ea.rev?o:e,part=r.ea.rev?e:o;
    if(!parent.has(part.id))parent.set(part.id,whole);
  }
  return parent;
}
function renderLayers(){
  const el=$('#layers');if(!el)return;
  if(!eaCfg.on){el.innerHTML='';return;}
  const parent=eaParents(),q=EA_LV.q.trim().toLowerCase();
  const bad=new Set();
  for(const e of entries)for(const l of e.links)if(byId.has(l.to)&&eaInfo(e,l).status==='invalid'){bad.add(e.id);bad.add(l.to);}
  const kidCount=new Map();for(const [p,w] of parent)kidCount.set(w.id,(kidCount.get(w.id)||0)+1);
  const CAP=1500;let shown=0,total=0;
  const lanes=[];
  for(const L of EA.LAYERS){
    let items=entries.filter(e=>{const k=eaEl(e);return k&&EA.ELEMENTS[k].layer===L.id;});
    items=items.filter(e=>(!EA_LV.hideRetired||!EA.isRetired(e))&&(!q||e.name.toLowerCase().includes(q)||e.full.toLowerCase().includes(q)||(parent.get(e.id)&&parent.get(e.id).name.toLowerCase().includes(q))));
    total+=items.length;
    if(!items.length)continue;
    const clusters=new Map();
    for(const e of items){
      let key='',title='';
      if(EA_LV.group==='parent'){const p=parent.get(e.id);key=p?p.id:'';title=p?label(p):'(not part of anything)';}
      else if(EA_LV.group==='category'){key=e.type;title=T(e).name;}
      else if(EA_LV.group==='domain'){key=e.domain||'';title=e.domain?EA.DOMAIN[e.domain].name:'(no domain)';}
      else{key='';title='';}
      if(!clusters.has(key))clusters.set(key,{key,title,items:[],p:EA_LV.group==='parent'?parent.get(e.id):null});
      clusters.get(key).items.push(e);
    }
    const cl=[...clusters.values()].sort((a,b)=>(a.key===''?1:0)-(b.key===''?1:0)||a.title.localeCompare(b.title));
    const cHTML=cl.map(c=>{
      const cards=c.items.sort((a,b)=>label(a).localeCompare(label(b))).map(e=>{
        if(shown>=CAP)return '';shown++;
        const k=eaEl(e),kc=kidCount.get(e.id);
        return `<button class="eacard ${EA.isRetired(e)?'old':''}" data-go="${e.id}" style="--c:${L.color}" title="${esc(elLabel(k))}${e.status?' · '+esc(e.status):''}${e.owner?' · '+esc(e.owner):''}">${eaIcon(k,L.color,20,15)}<span class="n">${esc(label(e))}</span>${kc?`<span class="kc" title="${kc} part${kc===1?'':'s'}">${kc}</span>`:''}${bad.has(e.id)?'<span class="eawarn" title="Has a connection ArchiMate does not allow">⚠</span>':''}</button>`;}).join('');
      const head=c.title?`<div class="eaclh">${c.p?`<a class="ref" data-go="${c.p.id}" style="--c:${nodeColor(c.p)}">${eaIcon(eaEl(c.p),null,18,13)} ${esc(c.title)}</a>`:esc(c.title)} <span class="muted small">${c.items.length}</span>${c.p?eaAddButtons(L.id,c.p.id):''}</div>`:'';
      return `<div class="eacl">${head}<div class="eacards">${cards}</div></div>`;
    }).join('');
    lanes.push(`<section class="ealane" style="--c:${L.color}"><div class="ealh"><i class="dot" style="--c:${L.color}"></i><b>${esc(L.name)}</b><span class="muted small">${items.length}</span>${eaAddButtons(L.id,'')}</div>${cHTML}</section>`);
  }
  const untyped=entries.filter(e=>!eaEl(e)&&(!q||e.name.toLowerCase().includes(q)||e.full.toLowerCase().includes(q)));
  if(untyped.length){
    total+=untyped.length;
    const cards=untyped.sort((a,b)=>label(a).localeCompare(label(b))).map(e=>{if(shown>=CAP)return '';shown++;const dc=e.domain?EA.DOMAIN[e.domain].color:'#a8b3cf';return `<button class="eacard" data-go="${e.id}" style="--c:${dc}" title="No ArchiMate type yet${e.domain?' · '+esc(EA.DOMAIN[e.domain].name)+' domain':''}"><i class="dot" style="--c:${dc}"></i><span class="n">${esc(label(e))}</span></button>`;}).join('');
    lanes.push(`<section class="ealane" style="--c:#a8b3cf"><div class="ealh"><i class="dot" style="--c:#a8b3cf"></i><b>No ArchiMate type yet</b><span class="muted small">${untyped.length}</span></div><div class="eacl"><div class="eacards">${cards}</div></div></section>`);
  }
  const bar=`<div class="bar" style="padding-bottom:6px"><b style="font-size:16px;margin-right:8px">Layers</b><input id="lv-q" placeholder="Filter by name or by what it is part of…" value="${esc(EA_LV.q)}" autocomplete="off">
    <select id="lv-g" class="f" style="max-width:230px"><option value="parent" ${EA_LV.group==='parent'?'selected':''}>Group by what it is part of</option><option value="category" ${EA_LV.group==='category'?'selected':''}>Group by category</option><option value="domain" ${EA_LV.group==='domain'?'selected':''}>Group by domain</option><option value="none" ${EA_LV.group==='none'?'selected':''}>No grouping</option></select>
    <label class="chk small"><input type="checkbox" id="lv-r" ${EA_LV.hideRetired?'checked':''}> hide retired</label></div>`;
  el.innerHTML=bar+`<div class="scroll" id="lv-body">${lanes.join('')||'<div class="empty">No entries have an ArchiMate type yet. Map your categories in Settings, Enterprise.</div>'}${shown<total?`<div class="muted small" style="padding:10px">Showing ${shown} of ${total}. Filter to see the rest.</div>`:''}</div>`;
}
$('#layers').addEventListener('input',ev=>{
  if(ev.target.id==='lv-q'){EA_LV.q=ev.target.value;const p=ev.target.selectionStart,sc=$('#lv-body').scrollTop;renderLayers();const n=$('#lv-q');if(n){n.focus();try{n.setSelectionRange(p,p);}catch(_){}}}
});
$('#layers').addEventListener('change',ev=>{
  if(ev.target.id==='lv-g'){EA_LV.group=ev.target.value;renderLayers();}
  else if(ev.target.id==='lv-r'){EA_LV.hideRetired=ev.target.checked;renderLayers();}
});
function eaAddButtons(layer,parentId){
  const ts=types.filter(t=>t.ea&&EA.ELEMENTS[t.ea.el]&&EA.ELEMENTS[t.ea.el].layer===layer);
  if(!ts.length)return '';
  return `<span class="eaadd">${ts.slice(0,4).map(t=>`<button class="eaplus" data-eanew="${esc(t.id)}" data-parent="${esc(parentId)}" title="${parentId?'Add a new '+esc(t.name)+' inside this group':'Add a new '+esc(t.name)}" style="--c:${t.color}">＋ ${esc(t.name)}</button>`).join('')}</span>`;
}
/* read panel: "add a part inside this entry", for the categories ArchiMate lets it contain */
function eaPartsHTML(e){
  if(!eaCfg.on)return '';
  const r=relations.find(x=>x.ea&&!x.sym&&(x.ea.rel==='Aggregation'||x.ea.rel==='Composition'));if(!r)return '';
  const whole=eaEl(e);if(!whole)return '';
  const ts=types.filter(t=>t.ea&&(EA.isLegal(whole,t.ea.el,r.ea.rel)));
  if(!ts.length)return '';
  return `<h4>Add inside this</h4><div class="starters">${ts.slice(0,5).map(t=>`<button class="eaplus" data-eanew="${esc(t.id)}" data-parent="${esc(e.id)}" style="--c:${t.color}">＋ ${esc(t.name)}</button>`).join('')}</div>`;
}
async function eaQuickAdd(typeId,parentId){
  const t=typeById.get(typeId),parent=parentId?byId.get(parentId):null;
  const name=await askText('New '+(t?t.name:'entry'),parent?`It will be added inside “${label(parent)}”.`:'Type its name. You can fill in the rest later.','');
  if(!name||!name.trim())return;
  if(entries.some(e=>e.type===typeId&&e.name.trim().toLowerCase()===name.trim().toLowerCase())){toast('There is already one with that name.',{warn:true});return;}
  const n=await addEntry({name:name.trim(),type:typeId,domain:(parent&&parent.domain)||''},{focus:false});
  if(!n)return;
  if(parent){
    const r=relations.find(x=>x.ea&&!x.sym&&(x.ea.rel==='Aggregation'||x.ea.rel==='Composition'));
    if(r){r.ea.rev?addLink(n.id,parent.id,r.id):addLink(parent.id,n.id,r.id);}
    else toast('Added. To place it inside a group, map a connection type like “is part of” in Settings, Enterprise.',{ms:6000});
  }
  derive();commit();renderHud();renderLayers();focus(n.id,{edit:true,fly:false});
}
$('#layers').addEventListener('click',ev=>{const nb=ev.target.closest('[data-eanew]');if(nb){ev.stopPropagation();eaQuickAdd(nb.dataset.eanew,nb.dataset.parent);return;}const g=ev.target.closest('[data-go]');if(g){ev.stopPropagation();focus(g.dataset.go);}});

/* ---------------- ArchiMate exchange file: export and import ---------------- */
async function eaExportFlow(){
  if(practice){toast('Not available in the practice map.',{warn:true});return;}
  await flushNowAsync();
  const model=serialize(),r=EA.toExchangeXML(model,{name:store.name||'Orbweave model'}),s=r.stats;
  if(!s.elements){toast('No entry has an ArchiMate type yet. Map your categories in Settings, Enterprise.',{warn:true,ms:6000});return;}
  const lines=[`<b>${s.elements}</b> elements and <b>${s.relationships}</b> relationships will be written.`];
  if(s.skippedEntries)lines.push(`${s.skippedEntries} entr${s.skippedEntries===1?'y':'ies'} without an ArchiMate type are left out.`);
  if(s.downgraded)lines.push(`${s.downgraded} connection${s.downgraded===1?'':'s'} ArchiMate does not allow ${s.downgraded===1?'is':'are'} written as an association, with the original noted in a property.`);
  for(const [k,v] of Object.entries(s.skippedReasons))lines.push(`${v} connection${v===1?'':'s'} left out: ${esc(k)}.`);
  const res=await showDlg({title:'Export an ArchiMate exchange file',msg:lines.join('<br>')+'<br><br><span class="muted">Open Group Model Exchange File Format. Diagrams are not included. The file is plain XML and is not encrypted.</span>',buttons:[{id:'cancel',label:'Cancel'},{id:'ok',label:'Save the file…',primary:true}]});
  if(!res)return;
  const name=(store.name||'orbweave')+'-archimate-'+stamp()+'.xml';
  downloadBlob(new Blob([r.xml],{type:'application/xml'}),name);
}
function eaImportFlow(){
  if(practice){toast('Not available in the practice map.',{warn:true});return;}
  const inp=document.createElement('input');inp.type='file';inp.accept='.xml,application/xml,text/xml';
  inp.onchange=async()=>{
    const f=inp.files[0];if(!f)return;
    let parsed;
    try{parsed=EA.parseExchange(await f.text());}catch(err){toast(err.message||'Could not read that file.',{warn:true,ms:7000});return;}
    if(!parsed.elements.length){toast('That file has no elements to import.',{warn:true});return;}
    const lines=[`<b>${parsed.elements.filter(x=>!x.skipped).length}</b> elements and <b>${parsed.relationships.length}</b> relationships found${parsed.name?` in “${esc(parsed.name)}”`:''}.`,
      'Entries with the same identifier are updated; everything else is added. Nothing is deleted. You can undo the whole import with Ctrl/⌘+Z.'];
    if(parsed.hasViews)lines.push('Diagrams in the file are not imported, only the model.');
    if(parsed.warnings.length)lines.push(`${parsed.warnings.length} item${parsed.warnings.length===1?'':'s'} skipped: ${esc(parsed.warnings.slice(0,3).join(' '))}${parsed.warnings.length>3?' …':''}`);
    const res=await showDlg({title:'Import an ArchiMate exchange file',msg:lines.join('<br><br>'),buttons:[{id:'cancel',label:'Cancel'},{id:'ok',label:'Import',primary:true}]});
    if(!res)return;
    flushNow();
    const merged=EA.mergeImport(serialize(),parsed,{uid});
    loadData(merged.model);derive();seedPositions();settle(40);need=true;
    afterRestore();commit();
    const s=merged.stats;
    toast(`Imported: ${s.added} new, ${s.updated} updated entries; ${s.linksAdded} new, ${s.linksUpdated} updated connections.`,{ms:8000});
    if(!$('#modal').hidden)renderSettings();
  };
  inp.click();
}

/* ---------------- ArchiMate notation on the map ---------------- */
const EA_NOTATION={
  Composition:{dash:null,src:'diamondFill'},
  Aggregation:{dash:null,src:'diamondHollow'},
  Assignment:{dash:null,src:'dot',tgt:'arrowFill'},
  Realization:{dash:[2,4],tgt:'triHollow'},
  Serving:{dash:null,tgt:'arrowOpen'},
  Access:{dash:[2,3],tgt:'arrowOpen'},
  Influence:{dash:[6,4],tgt:'arrowOpen'},
  Triggering:{dash:null,tgt:'arrowFill'},
  Flow:{dash:[6,4],tgt:'arrowFill'},
  Specialization:{dash:null,tgt:'triHollow'},
  Association:{dash:null}
};
/* x is a derived edge: a = the entry that owns the link, b = its target. ArchiMate's source is b when the connection type is "reversed". */
function eaNotation(x){
  const r=relById.get(x.rel),k=r&&r.ea&&r.ea.rel,d=k&&EA_NOTATION[k];
  if(!d)return null;
  const rev=!!r.ea.rev;
  return {dash:d.dash,src:d.src,tgt:d.tgt,srcEnd:rev?'b':'a',tgtEnd:rev?'a':'b'};
}
function eaMarker(ctx,kind,px,py,ux,uy,sz,stroke,bg){
  if(!kind)return;
  const nx=-uy,ny=ux;
  ctx.setLineDash([]);ctx.lineWidth=1.3;ctx.strokeStyle=stroke;ctx.fillStyle=stroke;ctx.beginPath();
  if(kind==='arrowFill'){ctx.moveTo(px,py);ctx.lineTo(px-ux*sz+nx*sz*.55,py-uy*sz+ny*sz*.55);ctx.lineTo(px-ux*sz-nx*sz*.55,py-uy*sz-ny*sz*.55);ctx.closePath();ctx.fill();}
  else if(kind==='arrowOpen'){ctx.moveTo(px-ux*sz+nx*sz*.6,py-uy*sz+ny*sz*.6);ctx.lineTo(px,py);ctx.lineTo(px-ux*sz-nx*sz*.6,py-uy*sz-ny*sz*.6);ctx.stroke();}
  else if(kind==='triHollow'){ctx.moveTo(px,py);ctx.lineTo(px-ux*sz*1.3+nx*sz*.7,py-uy*sz*1.3+ny*sz*.7);ctx.lineTo(px-ux*sz*1.3-nx*sz*.7,py-uy*sz*1.3-ny*sz*.7);ctx.closePath();ctx.fillStyle=bg;ctx.fill();ctx.stroke();}
  else if(kind==='diamondFill'||kind==='diamondHollow'){const h=sz*.55;ctx.moveTo(px,py);ctx.lineTo(px-ux*sz+nx*h,py-uy*sz+ny*h);ctx.lineTo(px-ux*sz*2,py-uy*sz*2);ctx.lineTo(px-ux*sz-nx*h,py-uy*sz-ny*h);ctx.closePath();if(kind==='diamondHollow')ctx.fillStyle=bg;ctx.fill();ctx.stroke();}
  else if(kind==='dot'){ctx.arc(px-ux*sz*.45,py-uy*sz*.45,sz*.42,0,TAU);ctx.fill();}
}
/* pa / pb: {px,py,ux,uy} at the ArchiMate-neutral A and B ends of a line; u points out of the line into the node */
function eaDrawEndsAt(ctx,nt,pa,pb,col,al,sz){
  const stroke=rgbaOf(col,Math.min(1,al+.1)),bg='rgba(8,12,28,.96)';
  const at=end=>end==='a'?pa:pb;
  if(nt.src){const q=at(nt.srcEnd);eaMarker(ctx,nt.src,q.px,q.py,q.ux,q.uy,sz,stroke,bg);}
  if(nt.tgt){const q=at(nt.tgtEnd);eaMarker(ctx,nt.tgt,q.px,q.py,q.ux,q.uy,sz,stroke,bg);}
}
function eaDrawEnds(ctx,nt,ax,ay,cx,cy,bx,by,A,B,L,col,al){
  const kz=Math.max(.35,Math.min(2.2,cam.k)),sz=5+Math.min(4,cam.k*2.4);
  const at=(end)=>{
    const node=end==='b'?B:A;
    const tt=end==='b'?Math.max(.3,Math.min(.95,1-(node.r*kz+6)/L)):Math.min(.7,Math.max(.05,(node.r*kz+6)/L));
    const u=1-tt,px=u*u*ax+2*u*tt*cx+tt*tt*bx,py=u*u*ay+2*u*tt*cy+tt*tt*by;
    let tx=2*u*(cx-ax)+2*tt*(bx-cx),ty=2*u*(cy-ay)+2*tt*(by-cy);const tl=Math.hypot(tx,ty)||1;tx/=tl;ty/=tl;
    if(end==='a'){tx=-tx;ty=-ty;}
    return {px,py,ux:tx,uy:ty};
  };
  eaDrawEndsAt(ctx,nt,at('a'),at('b'),col,al,sz);
}

/* ---------------- a new file starts ready for architecture ---------------- */
/* categories already mapped to ArchiMate and the usual connection types, all editable in Settings */
function eaNewModel(){
  const T=(id,name,shape,color,el)=>({id:'t-'+id,name,shape,color,fields:[],ea:{el}});
  const types=[
    T('capability','Capability','circle','#6ea8ff','Capability'),
    T('process','Business Process','diamond','#ff7eb6','BusinessProcess'),
    T('group','Group','square','#b79cff','Grouping'),
    T('application','Application','hexagon','#5eeb9b','ApplicationComponent'),
    T('service','Application Service','circle','#4cc9f0','ApplicationService'),
    T('data','Data Object','diamond','#ffd166','DataObject'),
    T('platform','Platform','square','#ff8a5c','Node')
  ];
  const keep=['Flow','Triggering','Realization','Serving','Access','Association'];
  const starters=EA.starterConnections({relations:[]}).filter(r=>keep.includes(r.ea.rel));
  for(const r of starters)if(r.ea.rel==='Flow'){r.name='sends data to';r.inverse='receives data from';}
  const relations=[{id:'r-part',name:'is part of',inverse:'contains',color:'#a8b3cf',ea:{rel:'Aggregation',rev:true}}].concat(starters);
  return {app:'orbweave',v:1,types,relations,lenses:[],entries:[],ea:{on:true,diagram:true}};
}
