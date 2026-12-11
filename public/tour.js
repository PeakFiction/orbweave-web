'use strict';
/* =====================================================================
   ORBWEAVE tutorials: two short guided tours (Classic and Enterprise), each on a PRACTICE model.
   Each one opens by itself the first time a file of that kind is opened (see maybeFirstTutorial in files.js).
   The user's own map is parked untouched while the tour runs and put back
   when it ends, so the tutorial is safe in a new empty file and in a file
   full of entries alike. Nothing done in the practice map is ever saved.
   ===================================================================== */
let tourStash=null,tourStep=0,tourTimer=0,tourFirst=false,tourResolve=null,tourN0=0,tourStatus='',tourMode='classic',TOUR=[];

/* ---------------- practice map: park the real data, show a sample ---------------- */
async function enterPractice(mode){
  if(store.file)await flushNowAsync();
  clearTimeout(commitT);clearTimeout(persistT);
  tourStash={eaCfg,types,relations,lenses,stakeholders,concerns,viewpoints,views,activeArch,archScope,choices,entries,hidden:new Set(hidden),hiddenDom:new Set(hiddenDom),relOff:new Set(relOff),onlyStarred,viewMinImp,viewTags:viewTags.slice(),activeLens,
    focusId,editing,hist:hist.slice(),hi,viewMode,lastType,lastDomain,lastRelSel,undoStack,redoStack,lastSnap,cam:{x:cam.x,y:cam.y,k:cam.k},ix:Object.assign({},ix)};
  tourStatus=$('#status').textContent;
  practice=true;
  loadData(sampleModel(mode));
  hidden.clear();hiddenDom.clear();relOff.clear();onlyStarred=false;viewMinImp=0;viewTags=[];activeLens='all';
  focusId=null;focusLinkId=null;linkEnds=null;hoverEdge=null;hoverId=null;editing=false;overlay=null;searchHL=null;pathMode=false;hist=[];hi=-1;
  undoStack=[];redoStack=[];lastType='';lastDomain='';lastRelSel='related|f';
  $('#panel').classList.remove('open');document.body.classList.remove('panel');
  setView('map');renderOvl();derive();seedPositions();settle(260);eaApplyMode();fitAll(true);renderHud();updateNav();
  lastSnap=snapNow();
  setStatus('Practice map, not saved');
}
function leavePractice(){
  const s=tourStash;practice=false;tourStash=null;
  clearTimeout(commitT);clearTimeout(persistT);
  eaCfg=s.eaCfg;types=s.types;relations=s.relations;lenses=s.lenses;stakeholders=s.stakeholders;concerns=s.concerns;viewpoints=s.viewpoints;views=s.views;activeArch=s.activeArch;archScope=s.archScope;choices=s.choices;entries=s.entries;
  hidden.clear();s.hidden.forEach(x=>hidden.add(x));hiddenDom.clear();s.hiddenDom.forEach(x=>hiddenDom.add(x));relOff.clear();s.relOff.forEach(x=>relOff.add(x));
  onlyStarred=s.onlyStarred;viewMinImp=s.viewMinImp;viewTags=s.viewTags;activeLens=s.activeLens;
  hist=s.hist;hi=s.hi;lastType=s.lastType;lastDomain=s.lastDomain;lastRelSel=s.lastRelSel;undoStack=s.undoStack;redoStack=s.redoStack;lastSnap=s.lastSnap;
  Object.assign(ix,s.ix);
  focusId=null;focusLinkId=null;linkEnds=null;hoverEdge=null;hoverId=null;editing=false;overlay=null;searchHL=null;pathMode=false;
  $('#panel').classList.remove('open');document.body.classList.remove('panel');
  reindex();derive();renderOvl();eaApplyMode();
  setView(s.viewMode);
  cam.x=s.cam.x;cam.y=s.cam.y;cam.k=s.cam.k;camT.active=false;
  if(s.focusId&&byId.has(s.focusId))focus(s.focusId,{push:false,edit:false,fly:false});
  renderHud();updateNav();updateWelcome();
  setStatus(tourStatus||'');need=true;
}

/* ---------------- steps ---------------- */
const TOURS={
/* Classic: the free map. Seven steps. */
classic:[
  {title:'Welcome to Orbweave',place:'center',
   body:'This is a short tour on a <b>practice map</b>. Click around freely: nothing you do here is saved, and your own map is not touched. It takes about two minutes. Press Esc at any time to leave.'},
  {title:'The map',place:'center',
   enter(){clearOverlay();unfocus();setView('map');},
   body:'Every shape is an <b>entry</b>: a person, a task, an idea, anything. The lines are <b>connections</b>. Drag the background to move around, scroll to zoom, drag a shape to move it, and double-click empty space to add an entry.<br><br><b>Try it:</b> click any shape.',
   expect:()=>focusId!==null,done:'Good. That opened it.'},
  {title:'An entry',anchor:'#panel',place:'left',
   enter(){if(!focusId||!byId.has(focusId))focus('sx-e-maya');else{editing=false;renderPanel();}},
   body:'The side panel shows everything about an entry: what it is, its description, and everything it connects to. Names written inside a description become <b>links</b>: click one to jump there. The pencil (or the E key) edits, the star marks favourites.'},
  {title:'Add anything',anchor:'#cmdbox',place:'top',
   enter(){unfocus();setView('map');tourN0=entries.length;setTimeout(()=>cmd.focus(),80);},
   body:'This bar finds and adds. Type a name, press Enter, and pick its category. Categories are yours: a new file starts with none, and the pencil in the left panel makes them.<br><br><b>Try it:</b> type any name and press Enter.',
   expect:()=>entries.length>tourN0,done:'Added. It only exists in the practice map.'},
  {title:'Connect things',anchor:'.sentence',place:'left',
   enter(){cmd.blur();secOpen.add('conn');focus('sx-e-maya',{edit:true});renderPanel();setTimeout(()=>{const el=$('.sentence');if(el)el.scrollIntoView({block:'center'});},80);},
   body:'Two ways. <b>On their own:</b> write another entry’s name inside a description and the two connect. <b>On purpose:</b> read it as a sentence, <b>Maya</b> [works with] [who or what?]: pick the words in the middle, then search for the other entry or type a new name. The words come from Settings → Connections, where you make your own.'},
  {title:'Follow what moves',anchor:'.tracebar',place:'left',
   enter(){editing=false;focus('sx-e-research');},
   body:'Connections that carry something (work, information, money) show moving dots. <b>Where it leads</b> follows them along the whole chain. <b>Path to…</b> finds the shortest chain between any two entries.<br><br><b>Try it:</b> press “Where it leads”.',
   expect:()=>!!overlay,done:'The whole chain is lit up. Esc clears it.'},
  {title:'That’s enough to start',place:'center',last:true,
   enter(){clearOverlay();unfocus();setView('map');},
   body:'Also worth knowing: <b>Index</b> (top, or press I) is an A–Z table with filters and CSV export; <b>filters</b> (left) save ways of narrowing the map; your changes are saved by themselves (for editors, they are sent to an admin for review). The <b>?</b> button opens the full documentation, and Settings → Tutorial replays this tour. Finish returns you to your own map, exactly as you left it.'}
],
/* Enterprise: the ArchiMate diagram. Seven steps. */
enterprise:[
  {title:'Welcome to Enterprise mode',place:'center',
   body:'Enterprise mode draws your application architecture as a <b>diagram you can read</b>, in ArchiMate and TOGAF terms. This tour runs on a <b>practice model</b> of a made-up retailer. Click around freely: nothing here is saved and your own file is not touched. About three minutes. Esc leaves at any time.'},
  {title:'The map is a diagram',place:'screen-bottom',
   enter(){clearOverlay();unfocus();setView('map');eaCfg.diagram=true;eaDiagramSync();fitAll(true);},
   body:'Boxes hold what is <b>part of</b> them: Sales Systems holds Storefront and Payments, which hold the applications. It is laid out for you, so there is nothing to drag. Scroll to zoom; names and details appear as you do. The bar at the bottom finds and adds.<br><br><b>Try it:</b> click any card.',
   expect:()=>focusId!==null,done:'Good. That selected it.'},
  {title:'Its connections',place:'screen-bottom',
   enter(){clearOverlay();focus('sx-e-cart');},
   body:'Everything else dims and this card’s own connections are drawn in ArchiMate notation (data flow is dashed with an arrowhead, triggering is solid, and so on), with labels. A line that leaves the screen ends in a tag with the name of the other end: click the tag to go there.<br><br><b>Try it:</b> click one of the lines.',
   expect:()=>focusLinkId!==null,done:'That opened the connection.'},
  {title:'Lines between boxes',place:'screen-bottom',
   enter(){clearOverlay();unfocus();setView('map');fitAll(true);},
   body:'With nothing selected, only the <b>strongest links between the big boxes</b> are drawn, each with a count, so the picture stays calm however much is in it.<br><br><b>Try it:</b> click a dashed line or its number.',
   expect:()=>!!pairView,done:'Those are all the real connections behind that one line.'},
  {title:'All connections, as a list',anchor:'#panel',place:'left',
   enter(){clearOverlay();focus('sx-e-cart');connView=true;renderPanel();tourN0=derived.edges.filter(x=>x.kind==='link').length;},
   body:'<b>Open as a list</b>, in any entry’s panel, shows every connection of that entry in one place: direction, relationship, who, every detail and a note. Edit in place, filter, sort. New connections always land at the <b>bottom</b>.<br><br><b>Try it:</b> in the bar at the bottom, choose how, type a name and press Enter.',
   expect:()=>derived.edges.filter(x=>x.kind==='link').length>tourN0,done:'Added at the bottom of the list. It only exists in the practice model.'},
  {title:'Mapped to ArchiMate once',anchor:'#mbox',place:'screen-bottom',
   enter(){connView=false;unfocus();setView('map');openSettings('ea');},
   body:'<b>Settings → Enterprise</b> maps each category to an ArchiMate element and each connection type to an ArchiMate relationship, once. Connections ArchiMate does not allow are flagged (or blocked in strict mode); this practice model has one. You can add your own categories and connection types in the same place.'},
  {title:'That’s enough to start',place:'center',last:true,
   enter(){closeModal();ix.tab='check';setView('index');},
   body:'Also worth knowing: <b>Index → Model check</b> lists what needs attention, <b>Matrix</b> shows who connects to whom, <b>Layers</b> groups the model by ArchiMate layer, and <b>Diagram / Free</b> switches between this view and the floating map. Export and import use the standard ArchiMate exchange file. The <b>?</b> button opens the full documentation, and Settings → Tutorial replays this tour. Finish returns you to your own file, exactly as you left it.'}
]};
TOUR=TOURS.classic;

/* ---------------- running it ---------------- */
function startTutorial(opts={}){
  if(tourOn||!store.host)return Promise.resolve();
  tourMode=opts.mode==='enterprise'||opts.mode==='classic'?opts.mode:(store.file?curMode():'classic');
  TOUR=TOURS[tourMode];
  const done=new Promise(res=>{tourResolve=res;});
  (async()=>{
    try{
      tourFirst=!!opts.first;
      closeModal();$('#dlg').hidden=true;
      $('#start').hidden=true;document.body.classList.remove('nofile');
      await enterPractice(tourMode);
      tourOn=true;tourStep=0;
      $('#tour').hidden=false;document.body.classList.add('tour');
      renderTour();
      tourTimer=setInterval(tourTick,150);
    }catch(err){
      console.error('tutorial failed to start',err);
      if(tourStash){try{leavePractice();}catch(_){practice=false;}}
      practice=false;tourOn=false;
      if(!store.file){document.body.classList.add('nofile');}
      const r=tourResolve;tourResolve=null;if(r)r();
    }
  })();
  return done;
}
async function endTutorial(){
  if(!tourOn)return;
  tourOn=false;clearInterval(tourTimer);
  $('#tour').hidden=true;document.body.classList.remove('tour');
  closeModal();$('#dlg').hidden=true;
  if(tourStash)leavePractice();else practice=false;
  try{const r=await store.host.tutorialDone(tourMode);if(store.info)store.info.tutorials=(r&&r.tutorials)||Object.assign({},store.info.tutorials,{[tourMode]:true});}catch(_){}
  if(!store.file){document.body.classList.add('nofile');await showStart();}
  else toast('Tutorial finished. Your own map is exactly as you left it.');
  const r=tourResolve;tourResolve=null;if(r)r();
}
function goTour(i){
  const prev=TOUR[tourStep];
  tourStep=Math.max(0,Math.min(TOUR.length-1,i));
  const st=TOUR[tourStep];
  if(!st.anchor||st.anchor!=='#mbox')closeModal();
  if(st.enter)st.enter();
  renderTour();
}
function tourEl(st){
  if(!st.anchor)return null;
  const el=document.querySelector(st.anchor);
  if(!el)return null;
  const r=el.getBoundingClientRect();
  return r.width>2&&r.height>2?el:null;
}
function renderTour(){
  const st=TOUR[tourStep],card=$('#tour-card'),n=TOUR.length;
  card.innerHTML=`<div class="tcount">${tourStep+1} of ${n}</div><h3>${esc(st.title)}</h3><div class="tbody">${st.body}</div>
    <div class="tdone" id="tour-done" hidden>${esc(st.done||'')}</div>
    <div class="tbtns"><button class="btn ghost sm" data-t="skip">${st.last?'':'Skip tutorial'}</button><span style="flex:1"></span>
      ${tourStep>0?'<button class="btn sm" data-t="back">Back</button>':''}<button class="btn primary sm" data-t="${st.last?'finish':'next'}">${st.last?'Finish':(tourStep===0?'Start':'Next')}</button></div>`;
  tourLayout();
}
$('#tour-card').addEventListener('click',ev=>{
  const b=ev.target.closest('[data-t]');if(!b)return;
  const k=b.dataset.t;
  if(k==='next')goTour(tourStep+1);
  else if(k==='back')goTour(tourStep-1);
  else endTutorial();
});
function tourLayout(){
  if(!tourOn)return;
  const st=TOUR[tourStep],card=$('#tour-card'),spot=$('#tour-spot'),vw=innerWidth,vh=innerHeight;
  const el=tourEl(st);let rect=null;
  if(el){const r=el.getBoundingClientRect(),p=8;rect={l:Math.max(4,r.left-p),t:Math.max(4,r.top-p),r:Math.min(vw-4,r.right+p),b:Math.min(vh-4,r.bottom+p)};}
  if(rect){spot.style.cssText=`left:${rect.l}px;top:${rect.t}px;width:${rect.r-rect.l}px;height:${rect.b-rect.t}px;opacity:1`;}
  else{spot.style.cssText=`left:${vw/2}px;top:${vh/2}px;width:0;height:0;opacity:${st.place==='center'?1:0}`;} /* steps that point at the map leave it undimmed */
  const cw=card.offsetWidth||340,ch=card.offsetHeight||200,g=16;
  let x,y;
  if(st.place==='screen-bottom'){x=24;y=vh-ch-84;} /* bottom-left, under the category list, clear of the map and the panel */
  else if(!rect||st.place==='center'){x=(vw-cw)/2;y=(vh-ch)/2;}
  else if(st.place==='right'){x=rect.r+g;y=rect.t;}
  else if(st.place==='left'){x=rect.l-g-cw;y=rect.t+8;}
  else if(st.place==='top'){x=(rect.l+rect.r)/2-cw/2;y=rect.t-g-ch;}
  else{x=(rect.l+rect.r)/2-cw/2;y=rect.b+g;}
  x=Math.max(12,Math.min(vw-cw-12,x));y=Math.max(12,Math.min(vh-ch-12,y));
  card.style.left=x+'px';card.style.top=y+'px';
}
function tourTick(){
  if(!tourOn)return;
  const st=TOUR[tourStep];
  if(st.expect){const d=$('#tour-done');if(d){const ok=!!st.expect();d.hidden=!ok;}}
  tourLayout();
}
addEventListener('resize',()=>{if(tourOn)tourLayout();});
