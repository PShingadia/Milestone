/* Milestone · home.js: Getting home (trains, taxis) and the elevation chart.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
/* ---------- getting home ---------- */
const slug=n=>n.toLowerCase().replace(/&/g,'and').replace(/['’.,()]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
function gettingHome(end,act){
 const box=$('#homeCard');$('#homeSec').hidden=false;
 const home=nearSt(start,10)[0]||null;
 let ends=nearSt(end,6).slice(0,3),far=false;
 if(!ends.length){const n=nearSt(end,100)[0];if(n){ends=[n];far=true}}
 const transit=a=>`https://www.google.com/maps/dir/?api=1&origin=${a.lat},${a.lon}&destination=${start.lat},${start.lon}&travelmode=transit`;
 const links=s=>{const same=home&&home.crs===s.crs;
  const tl=home&&!same?`https://www.thetrainline.com/train-times/${slug(s.name)}-to-${slug(home.name)}`:'https://www.thetrainline.com/';
  const nr=home&&!same?`https://www.nationalrail.co.uk/journey-planner/?type=single&origin=${encodeURIComponent(s.crs)}&destination=${encodeURIComponent(home.crs)}&leavingType=departing`:`https://www.nationalrail.co.uk/live-trains/departures/${encodeURIComponent(s.crs)}/`;
  return{tl,nr}};
 const homeName=home?home.name:'your start';
 const stHtml=ends.map((s,i)=>{const{tl,nr}=links(s);
  const where=s.d<0.3?'You finish here':far?`${(s.d/KM).toFixed(1)} miles from the finish, so a short taxi ride`:`${(s.d/KM).toFixed(1)} miles from the finish`;
  if(i===0)return`<div class="trip"><div class="leg"><div><small>From</small><b>${esc(s.name)}</b><span>${esc(s.crs)} · ${where}</span></div>
   <div class="arrow">${ic('train')}</div>
   <div><small>To</small><b>${esc(homeName)}</b><span>${home?esc(home.crs)+' · '+(home.d/KM).toFixed(1)+' mi from your start':'Nearest to your start'}</span></div></div>
   ${home&&home.crs!==s.crs?'<div class="live" id="liveDeps"></div>':''}
   <div class="pills"><a class="pill hot" href="${tl}" target="_blank" rel="noopener">${ic('ticket')}Trainline</a><a class="pill" href="${nr}" target="_blank" rel="noopener">National Rail</a><a class="pill" href="${transit(s)}" target="_blank" rel="noopener">Full route home</a></div></div>
   ${ends.length>1?'<p class="lbl" style="margin-top:16px">Other stations near the finish</p>':''}`;
  return`<div class="item"><div class="dot">${ic('train')}</div><div><b>${esc(s.name)} → ${esc(homeName)}</b><small>${where}</small>
  <div class="pills"><a class="pill" href="${tl}" target="_blank" rel="noopener">${ic('ticket')}Trainline</a><a class="pill" href="${nr}" target="_blank" rel="noopener">National Rail</a></div></div></div>`}).join('');
 box.innerHTML=` <section><p class="lbl">${ic('train')}Train home</p>${home?'':'<p class="note" style="margin:-4px 0 12px">No station within 6 miles of your start, so use Full route home for buses.</p>'}${stHtml||'<p class="note">No stations found.</p>'}
 ${act!=='hike'?'<p class="note">Bikes on trains: many operators need a free bike reservation, and space is limited at busy times. Book ahead where you can.</p>':''}</section>
 <section id="taxiSec"></section>`;
 loadTaxis(end);
 if(home&&ends[0]&&home.crs!==ends[0].crs)loadDeps(ends[0],home)}
/* live departures (Huxley 2 proxy for National Rail Darwin) */
const HUX='https://huxley2.azurewebsites.net';
const hhmm=d=>d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
let depMode='now',depTimer=null;
async function loadDeps(from,to,quiet){
 const box=$('#liveDeps');if(!box){clearInterval(depTimer);return}
 clearInterval(depTimer);depTimer=setInterval(()=>{if(document.visibilityState==='visible')loadDeps(from,to,true)},60000);
 const lv=last?.data?.leave?new Date(last.data.leave):new Date(),finish=new Date(+lv+Math.round((last?.hours||0)*60)*60000),finMin=Math.round((finish-Date.now())/60000);
 const off=depMode==='now'?0:clamp(finMin-20,0,119);
 const tabs=`<div class="seg2"><button type="button" data-m="now" class="${depMode==='now'?'on':''}">Leaving now</button><button type="button" data-m="finish" class="${depMode==='finish'?'on':''}">When I finish (~${hhmm(finish)})</button></div>`;
 const bind=()=>{box.querySelectorAll('.seg2 button').forEach(b=>b.addEventListener('click',()=>{depMode=b.dataset.m;loadDeps(from,to)}));const r=$('#depRefresh');if(r)r.addEventListener('click',()=>loadDeps(from,to))};
 if(quiet&&box.querySelector('.deps')){/* keep current list while refreshing */}
 if(!quiet)box.innerHTML=`<div class="livehead"><b>Live trains</b></div>${tabs}<div class="status"><span class="spin"></span><span>Checking live departures…</span></div>`;
 let tok='';try{tok=localStorage.getItem('milestone-nre')||''}catch(e){}
 try{
  const j=await getJSON(`${HUX}/departures/${encodeURIComponent(from.crs)}/to/${encodeURIComponent(to.crs)}/8?expand=true&timeOffset=${off}&timeWindow=120${tok?'&accessToken='+encodeURIComponent(tok):''}`,{},15000);
  const sv=(j.trainServices||[]).map(t=>{
   const [h,m]=(t.std||'00:00').split(':').map(Number),dep=new Date();dep.setHours(h,m,0,0);if(dep-Date.now()<-6*3600e3)dep.setDate(dep.getDate()+1);
   const cps=(t.subsequentCallingPoints||[]).flatMap(x=>x.callingPoint||[]),cp=cps.find(c=>c.crs===to.crs);
   const late=/^\d/.test(t.etd||'')?t.etd:null;
   return{std:t.std,etd:t.etd||'',plat:t.platform||'',cancelled:t.isCancelled||/cancel/i.test(t.etd||''),arr:cp?(/^\d/.test(cp.et||'')?cp.et:cp.st):'',dep,late,op:t.operator||''}});
  const ok=sv.filter(x=>!x.cancelled);const mine=depMode==='finish'?ok.find(x=>x.dep>=finish):ok[0];
  const msg=(j.nrccMessages||[]).map(m=>(m.value||'').replace(/<[^>]+>/g,'')).filter(Boolean)[0];
  box.innerHTML=`<div class="livehead"><b>Live trains</b><span>Updated ${hhmm(new Date())} · refreshes every minute</span></div>${tabs}`+
   (sv.length?`<div class="deps">${sv.map(x=>`<div class="dep${x===mine?' mine':''}${x.cancelled?' gone':''}"><span class="t">${esc(x.std)}</span><span class="info">${x.arr?'arrives '+esc(x.arr):esc(x.op)}${x.plat?' · Plat '+esc(x.plat):''}${x===mine?(depMode==='finish'?' <i>Your train</i>':' <i>Next</i>'):''}</span><span class="st ${x.cancelled?'bad':x.late?'warn':'good'}">${x.cancelled?'Cancelled':x.late?'Exp '+esc(x.late):esc(x.etd||'')}</span></div>`).join('')}</div>`
   :`<p class="note" style="margin:6px 0 0">No direct trains to ${esc(to.name)} around then. You may need to change; check National Rail.</p>`)+
   (msg?`<p class="note" style="margin:8px 0 0">${esc(msg.slice(0,220))}</p>`:'')+
   `<div class="pills"><button type="button" class="pill" id="depRefresh">${ic('shuffle')}Refresh</button></div>`+
   (depMode==='finish'&&finMin>140?`<p class="note" style="margin:8px 0 0">Live times only reach about 4 hours ahead, so check again on the way.</p>`:'');
 }catch(e){
  if(quiet&&box.querySelector('.deps'))return;
  box.innerHTML=`<div class="livehead"><b>Live trains</b></div>${tabs}
  <p class="note" style="margin:6px 0 0">Live train times aren’t available right now.</p>
  <div class="pills"><button type="button" class="pill hot" id="depRefresh">${ic('shuffle')}Retry</button></div>
  <details class="tok"><summary>Use your own free National Rail key</summary><p class="note">If live times keep failing, get a free key from the National Rail Data Portal (Live Departure Board web service), paste it here and tap Save. It stays on this phone.</p><div class="row"><input id="tokIn" type="text" placeholder="Paste your key" value="${esc(tok)}"><button type="button" class="pill hot" id="tokSave">Save</button></div></details>`;
  const ts=$('#tokSave');if(ts)ts.addEventListener('click',()=>{try{localStorage.setItem('milestone-nre',$('#tokIn').value.trim())}catch(e){}loadDeps(from,to)})}
 bind()}
/* taxi firms: all map servers at once, Photon as backup, never longer than ~16 s */
let TAXIGEN=0;
async function taxiFind(end){const q=`(nwr["amenity"="taxi"](around:8000,${end.lat},${end.lon});nwr["office"="taxi"](around:15000,${end.lat},${end.lon});nwr["shop"="taxi"](around:15000,${end.lat},${end.lon}););out center tags;`;
 const cap=new Promise((_,no)=>setTimeout(()=>no(new Error('busy')),16000));
 try{return await Promise.race([overpassRace(q,12),cap])}catch(e){
  const r=0.12,j=await Promise.race([getJSON(`https://photon.komoot.io/api/?q=taxi&limit=30&lat=${end.lat}&lon=${end.lon}&bbox=${(end.lon-r*1.6).toFixed(4)},${(end.lat-r).toFixed(4)},${(end.lon+r*1.6).toFixed(4)},${(end.lat+r).toFixed(4)}`,{},8000),new Promise((_,no)=>setTimeout(()=>no(new Error('busy')),9000))]);
  const els=(j.features||[]).filter(f=>f.properties&&f.properties.name&&/taxi|cab|car/i.test((f.properties.osm_value||'')+' '+f.properties.name)).map(f=>({lat:f.geometry.coordinates[1],lon:f.geometry.coordinates[0],tags:{name:f.properties.name,amenity:f.properties.osm_value==='taxi'?'taxi':''}}));
  if(!els.length)throw new Error('busy');return{elements:els}}}
window.__ms=Object.assign(window.__ms||{},{loadTaxis:e=>loadTaxis(e)});
async function loadTaxis(end){
 const gen=++TAXIGEN,sec=$('#taxiSec');if(!sec)return;
 sec.innerHTML=`<p class="lbl">${ic('taxi')}Taxi</p><div class="status"><span class="spin"></span><span>Looking up local taxi firms…</span></div>`;
 const st=start||end;let roadKm=hav(end,st)*1.3,taxis=[],failed=false;
 const [r1,r2]=await Promise.allSettled([
  getJSON(`https://routing.openstreetmap.de/routed-car/route/v1/driving/${end.lon},${end.lat};${st.lon},${st.lat}?overview=false`,{},12000),
  taxiFind(end)]);
 if(gen!==TAXIGEN||!$('#taxiSec'))return;const sec2=$('#taxiSec');
 if(r1.status==='fulfilled')try{roadKm=r1.value.routes[0].distance/1000||roadKm}catch(e){}
 if(r2.status==='fulfilled')taxis=r2.value.elements.map(pt).filter(e=>e.lat&&(e.tags.name||e.tags.phone||e.tags['contact:phone'])).map(e=>({...e,d:hav(end,e),ph:e.tags.phone||e.tags['contact:phone']})).sort((a,b)=>(!!b.ph-!!a.ph)||a.d-b.d).slice(0,5);
 else failed=true;
 const fare=3+1.45*roadKm,lo=Math.max(5,Math.round(fare*0.85/5)*5),hi=Math.max(lo+5,Math.round(fare*1.2/5)*5);
 const list=taxis.length?taxis.map(t=>`<div class="item"><div class="dot">${ic('taxi')}</div><div><b>${esc(t.tags.name||'Taxi rank')}</b><small>${(t.d/KM).toFixed(1)} miles away${t.tags.amenity==='taxi'?' · taxi rank':''}</small>${t.ph?`<div class="pills"><a class="pill hot" href="tel:${esc(t.ph.replace(/[^\d+]/g,''))}">${ic('phone')}${esc(t.ph)}</a></div>`:''}</div></div>`).join('')
  :failed?`<div class="item"><div class="dot">${ic('taxi')}</div><div><b>Local taxi firms didn’t load</b><small>The map data service is busy. Use Find taxis nearby above, or retry.</small><div class="pills"><button class="pill hot" type="button" id="taxiRetry">${ic('shuffle')}Retry</button></div></div></div>`
  :`<p class="note">No local taxi firms with phone numbers are on the map here. Use Find taxis nearby.</p>`;
 sec2.innerHTML=`<p class="lbl">${ic('taxi')}Taxi</p><div class="item"><div class="dot">${ic('taxi')}</div><div><span class="fare">£${lo}–£${hi}</span><small style="display:block">About ${(roadKm/KM).toFixed(0)} miles by road back to your start. Rough guide only.</small><div class="pills"><a class="pill" href="https://www.google.com/maps/search/taxi/@${end.lat},${end.lon},13z" target="_blank" rel="noopener">${ic('search')}Find taxis nearby</a><a class="pill" href="https://www.google.com/maps/dir/?api=1&origin=${end.lat},${end.lon}&destination=${st.lat},${st.lon}&travelmode=driving" target="_blank" rel="noopener">Drive time</a></div></div></div>
 <div style="margin-top:8px">${list}</div>`;
 const rb=$('#taxiRetry');if(rb)rb.addEventListener('click',()=>loadTaxis(end))}

/* ---------- elevation ---------- */
function drawElev(){const box=$('#elevBox'),svg=$('#elev');
 if(!last||!last.prof){box.hidden=true;return}box.hidden=false;
 const W=svg.clientWidth,H=svg.clientHeight;if(!W)return;
 const p=last.prof,maxD=p[p.length-1][0]||1;let lo=Infinity,hi=-Infinity;for(const q of p){lo=Math.min(lo,q[1]);hi=Math.max(hi,q[1])}
 if(hi-lo<30)hi=lo+30;
 const x=d=>(d/maxD*W).toFixed(1),y=e=>(H-4-(e-lo)/(hi-lo)*(H-12)).toFixed(1);
 const line=p.map((q,i)=>(i?'L':'M')+x(q[0])+','+y(q[1])).join('');
 svg.innerHTML=`<defs><linearGradient id="eg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff9a1f" stop-opacity=".35"/><stop offset="1" stop-color="#ff9a1f" stop-opacity="0"/></linearGradient></defs><path d="${line}L${W},${H}L0,${H}Z" fill="url(#eg)"/><path d="${line}" fill="none" stroke="#ff9a1f" stroke-width="2" stroke-linejoin="round"/>`;
 $('#elevLo').textContent=`${Math.round(lo*3.281)} ft`;$('#elevHi').textContent=`${Math.round(hi*3.281)} ft high`}
const ro=new ResizeObserver(drawElev);ro.observe($('#elev'));
function profile(coords){if(coords[0]?.[2]==null)return null;let d=0;const out=[[0,+coords[0][2]]];
 for(let i=1;i<coords.length;i++){d+=hav({lat:coords[i-1][0],lon:coords[i-1][1]},{lat:coords[i][0],lon:coords[i][1]});out.push([d,+coords[i][2]])}
 const step=Math.ceil(out.length/300);return out.filter((_,i)=>i%step===0||i===out.length-1)}
