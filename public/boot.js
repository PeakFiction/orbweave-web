'use strict';
/* =====================================================================
   ORBWEAVE boot (web edition): sign in first, then open the last workspace or show the list
   ===================================================================== */
addEventListener('resize',()=>{resize();need=true;});
(async function boot(){
  resize();
  document.body.classList.add('nofile');
  loadData(null);derive();seedPositions();settle(10);fitAll(true);
  requestAnimationFrame(frame);
  wireHost();
  await OrbWeb.authGate();
  OrbWeb.mountChrome();
  const st=await store.host.status();store.info=st;
  if(st.last)await openFlow(st.last,{auto:true});
  if(!store.file)await showStart();
})();
