/* Milestone · pubs.js: Pubs & cafés along the route: find, show, add a detour.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
/* ---- Pubs & cafés: on the map, pick one, reroute ---- */
const NEAR={};
async function nearGo(p){if(!p)return;const me=NEAR.me;statusMsg('Working out the way…','busy');
 let r=null;try{r=await route([me,{lat:p.lat,lon:p.lon}],NEAR.act==='hike'?'hike':NEAR.act)}catch(e){}
 const pts=r?r.coords.map(x=>[x[0],x[1]]):[[me.lat,me.lon],[p.lat,p.lon]];
 if(!helpLayer)helpLayer=L.layerGroup().addTo(map);
 helpLayer.eachLayer(l=>{if(l instanceof L.Polyline)helpLayer.removeLayer(l)});
 L.polyline(pts,{color:'#f5a524',weight:6,dashArray:'8 10'}).addTo(helpLayer);
 map.fitBounds(L.polyline(pts).getBounds(),{padding:[60,40],maxZoom:17});$('#map').scrollIntoView({behavior:'smooth',block:'start'});
 const km=r?r.km:hav(me,p)*1.3,speed={hike:4.8,road:22,trail:14}[NEAR.act]||4.8,mins=Math.max(1,Math.round(km/speed*60)),step=pts[Math.min(pts.length-1,4)];
 statusMsg(`${p.name}: head ${compass(brgTo(me,{lat:step[0],lon:step[1]}))} for ${distTxt(km)}, about ${mins} min. The way is drawn in amber.`)}

let poiLayer=null;const PX={list:[],mode:'off',busy:0,open:false};
function poiPlace(e,eta){const t=e.tags,kh=t['opening_hours:kitchen']||t.kitchen_hours||t['food:opening_hours']||'';
 const addr=[[t['addr:housenumber'],t['addr:street']].filter(Boolean).join(' '),t['addr:city']||t['addr:village']||t['addr:town']||t['addr:suburb'],t['addr:postcode']].filter(Boolean).join(', ');
 return{name:t.name,lat:e.lat,lon:e.lon,type:t.amenity==='cafe'?'cafe':'pub',hours:t.opening_hours||'',open:ohState(t.opening_hours,eta),kitchen:kh,kopen:kh?ohState(kh,eta):null,food:kh||YES(t.food)||t.amenity==='cafe'||!!t.cuisine,facts:facts(t),addr,phone:t.phone||t['contact:phone']||'',web:t.website||t['contact:website']||'',eta:+eta}}
const poiGoogle=p=>`https://www.google.com/maps/search/${encodeURIComponent(p.name+(p.addr?', '+p.addr:''))}/@${p.lat},${p.lon},17z`;
function poiOpenTxt(p,onRoute){const o=p.open||{st:'unknown'},when=onRoute?'when you’d get there (~'+hhmm(new Date(p.eta))+')':'now';
 return o.st==='open'?`<span class="badge2 open">Open ${when}</span>`:o.st==='closed'?`<span class="badge2 closed">Closed ${when}</span>`:'<span class="badge2 unknown">Opening hours not listed</span>'}
/* mark the place nearest halfway, and those near the finish/turnaround */
function poiTags(list,trip){list.forEach(p=>p.tag='');
 if(trip==='half'){list.forEach(p=>{if(p.frac>=0.85)p.tag='at the turnaround'});return}
 let b=null;list.forEach(p=>{if(Math.abs(p.frac-0.5)<=0.2&&(!b||Math.abs(p.frac-0.5)<Math.abs(b.frac-0.5)))b=p});if(b)b.tag='≈ halfway';
 list.forEach(p=>{if(!p.tag&&p.frac>=0.85)p.tag=trip==='full'?'near the finish':'near the end'})}
/* the map card: name, what/where, open badge, the action, then tidy Phone / Website / Reviews rows */
const webHost=u=>{try{return new URL(u).hostname.replace(/^www\./,'')}catch(e){return 'Website'}};
function poiPop(p,k,onRoute){const w=webOf(p),row=(l,v)=>`<div class="pprow"><span>${l}</span>${v}</div>`;
 return`<div class="poipop"><b>${esc(p.name)}</b><div class="ppsub">${p.type==='pub'?'Pub':'Café'}${p.tag?' · '+p.tag:''} · ${onRoute?(p.off<0.03?'on your route':distTxt(p.off)+' off your route'):distTxt(p.off)+' away'}</div>${poiOpenTxt(p,onRoute)}
 <button type="button" class="pb" data-poisel="${k}">${onRoute?'Add to my route':'Take me there'}</button>
 <div class="pprows">${row('Phone',p.phone?`<a href="tel:${telOf(p)}">${esc(p.phone.split(';')[0])}</a>`:`<a href="${findPhone(p)}" target="_blank" rel="noopener">Find number</a>`)}${w?row('Website',`<a href="${esc(w)}" target="_blank" rel="noopener">${esc(webHost(w))}</a>`):''}${row('Reviews',`<a href="${poiGoogle(p)}" target="_blank" rel="noopener">Google reviews &amp; photos</a>`)}</div></div>`}
async function poiRefresh(){const mode=val('poi');PX.mode=mode;const note=$('#poiNote');
 if(!poiLayer)poiLayer=L.layerGroup().addTo(map);poiLayer.clearLayers();PX.list=[];$('#poiPick').hidden=true;
 if(mode==='off'){note.textContent=PX.open?'Choose cafés, pubs or both to see them along your route.':'';return}
 const gen=++PX.busy,kinds=mode==='both'?['cafe','pub']:[mode],re=mode==='both'?'^(cafe|pub|bar)$':STOPQ[mode];
 const onRoute=!!(last&&last.data&&last.data.c);let q,base=null,act=(last&&last.act)||val('act');
 note.innerHTML='<span class="spin"></span> '+(onRoute?'Looking along your route…':'Finding you…');
 try{
  let bb;
  if(onRoute){const c=last.data.c,la=c.map(x=>x[0]),lo=c.map(x=>x[1]),pad=act==='hike'?0.006:0.01;
   bb={s:Math.min(...la)-pad,w:Math.min(...lo)-pad*1.6,n:Math.max(...la)+pad,e:Math.max(...lo)+pad*1.6};
   q=`nwr["amenity"~"${re}"]["name"](${bb.s.toFixed(4)},${bb.w.toFixed(4)},${bb.n.toFixed(4)},${bb.e.toFixed(4)});out center tags;`}
  else{base=await hereNow();const r=act==='hike'?0.0145:0.036;bb={s:base.lat-r,n:base.lat+r,w:base.lon-r*1.6,e:base.lon+r*1.6};q=`nwr["amenity"~"${re}"]["name"](around:${act==='hike'?1610:4000},${base.lat},${base.lon});out center tags;`;NEAR.me=base;NEAR.act=act;
   if(youMarker)youMarker.setLatLng([base.lat,base.lon]);else youMarker=L.circleMarker([base.lat,base.lon],{radius:8,color:'#fff',weight:3,fillColor:'#3d8bff',fillOpacity:1}).addTo(map)}
  if(gen===PX.busy)note.innerHTML='<span class="spin"></span> Looking for '+(mode==='both'?'pubs and cafés':STOPN[mode]+'s')+'…';
  let j;try{j=await overpassRace(q,15)}catch(e){if(gen===PX.busy)note.innerHTML='<span class="spin"></span> Main map server busy, trying the backup…';j=await photonPlaces(kinds,bb);if(!j.elements.length)throw new Error('busy')}
  if(gen!==PX.busy||val('poi')!==mode)return;
  const d=onRoute?last.data:null,c=onRoute?d.c:null,leave=onRoute?Math.max(Date.now(),+d.leave||0):Date.now(),H=onRoute?estHours(d):0,len=onRoute?c.length-1:1;
  const seen={};PX.list=j.elements.map(pt).filter(e=>e.lat&&e.tags.name&&e.tags.access!=='private'&&e.tags.disused!=='yes').map(e=>{
   let off=0,frac=0,i=0;if(onRoute){const n=nearestOn(c,e);off=n.d;i=n.i;frac=n.i/len}else off=hav(base,e);
   const eta=new Date(leave+H*(d&&d.trip==='half'?frac/2:frac)*3600e3);return{...poiPlace(e,onRoute?eta:new Date()),off,frac,i}})
   .filter(p=>!onRoute||p.off<=(act==='hike'?0.45:0.9)).filter(p=>{const k=p.name+'|'+p.type;if(seen[k])return false;seen[k]=1;return true})
   .sort((a,b)=>onRoute?a.frac-b.frac:a.off-b.off).slice(0,40);
  PX.onRoute=onRoute;PX.fromPhoton=!!j.fromPhoton;
  if(onRoute)poiTags(PX.list,d.trip);
  if(!PX.list.length){note.textContent=`No ${mode==='both'?'pubs or cafés':STOPN[mode]+'s'} found ${onRoute?'within '+(act==='hike'?'¼ mile':'½ mile')+' of your route':'within '+(act==='hike'?'1 mile':'2½ miles')+' of you'}.`;return}
  PX.list.forEach((p,k)=>{const cl=p.open&&p.open.st==='closed';
   L.marker([p.lat,p.lon],{icon:L.divIcon({className:'altpin',html:`<span class="${cl?'cl':p.type}">${p.type==='pub'?'P':'C'}</span>`,iconSize:[24,24],iconAnchor:[12,12]}),title:p.name}).addTo(poiLayer)
    .bindPopup(poiPop(p,k,onRoute))});
  try{const pts=PX.list.map(p=>[p.lat,p.lon]);if(onRoute)last.data.c.forEach(x=>pts.push([x[0],x[1]]));map.fitBounds(L.latLngBounds(pts),{paddingTopLeft:[30,110],paddingBottomRight:[30,30]});$('#map').scrollIntoView({behavior:'smooth',block:'start'})}catch(e){}
  const nOpen=PX.list.filter(p=>p.open&&p.open.st==='open').length;
  note.innerHTML=`${PX.list.length} ${PX.list.length===1?(mode==='both'?'pub or café':STOPN[mode]):(mode==='both'?'pubs and cafés':STOPN[mode]+'s')} ${onRoute?'along your route':'near you'}${nOpen?` (${nOpen} open${onRoute?' when you’d pass':' now'})`:''}. <span class="lg cafe"></span>Café <span class="lg pub"></span>Pub <span class="lg cl"></span>Closed. Tap one on the map, or pick below.`+(PX.fromPhoton?' (Backup map data: opening hours not available.)':'');
  const sel=$('#poiSel');sel.innerHTML='<option value="">Choose a pub or café…</option>'+PX.list.map((p,k)=>`<option value="${k}">${p.type==='pub'?'🍺':'☕'} ${esc(p.name)} · ${onRoute?(p.frac*((d.trip==='half'?d.km*2:d.km)/KM)*(d.trip==='half'?0.5:1)).toFixed(1)+' mi in':distTxt(p.off)}${p.tag?' · '+p.tag:''}${p.open&&p.open.st==='closed'?' · closed':''}</option>`).join('');
  $('#poiPick').hidden=false;$('#poiInfo').innerHTML='';
 }catch(e){if(gen===PX.busy)note.innerHTML=/location/i.test(e.message||'')?esc(e.message):e.message==='busy'?'The map data services are busy right now. <button type="button" class="pill" id="poiRetry">Try again</button>':'Something went wrong showing them ('+esc(String(e.message||e).slice(0,80))+'). <button type="button" class="pill" id="poiRetry">Try again</button>'}}
document.addEventListener('click',e=>{if(e.target.closest('#poiRetry'))poiRefresh()});
/* ring ahead / book: Call when the map has a number, otherwise a quick way to find it; plus the website if listed */
const telOf=p=>p.phone?esc(p.phone.split(';')[0].replace(/[^\d+]/g,'')):'';
const webOf=p=>{const w=String(p.web||'').split(';')[0].trim();return w?(/^https?:\/\//i.test(w)?w:'https://'+w):''};
const findPhone=p=>`https://www.google.com/search?q=${encodeURIComponent(p.name+' '+(p.addr||'')+' phone number')}`;
function poiContact(p,cls){const c=cls||'pill';return(p.phone?`<a class="${c} hot" href="tel:${telOf(p)}">${ic('phone')}Call ${esc(p.phone.split(';')[0])}</a>`:`<a class="${c}" href="${findPhone(p)}" target="_blank" rel="noopener">${ic('phone')}Find phone number</a>`)+(webOf(p)?`<a class="${c}" href="${esc(webOf(p))}" target="_blank" rel="noopener">${ic('ext')}Website / book</a>`:'')}
function poiShow(k){const p=PX.list[+k];if(!p)return;const on=PX.onRoute;$('#poiSel').value=String(k);
 const mode=(last&&last.act)==='hike'||!last?'walking':'bicycling',extra=on?Math.max(0.05,p.off*2.4):0;
 $('#poiInfo').innerHTML=`<div class="poicard"><b>${p.type==='pub'?'🍺':'☕'} ${esc(p.name)}</b>${p.tag?`<span class="badge2 unknown">${p.tag}</span>`:''}<small>${on?(p.off<0.03?'Right on your route':distTxt(p.off)+' off your route, so about '+distTxt(extra)+' extra there and back'):distTxt(p.off)+' from you'}${p.addr?' · '+esc(p.addr):''}</small>${poiOpenTxt(p,on)}${p.hours?`<span class="hours">Hours: ${esc(p.hours)}</span>`:''}${p.kitchen?`<span class="hours">Food: ${esc(p.kitchen)}</span>`:p.food?'<span class="hours">Serves food</span>':''}
  <div class="pills"><button type="button" class="pill hot" data-poigo="${k}">${ic('route')}${on?'Add to my route':'Take me there'}</button><a class="pill" href="${poiGoogle(p)}" target="_blank" rel="noopener">${ic('ext')}Reviews</a><a class="pill" href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}&travelmode=${mode}" target="_blank" rel="noopener">${ic('nav')}Directions</a></div><div class="pills" style="margin-top:6px">${poiContact(p)}</div><p class="note" style="margin:6px 0 0">Ring ahead to book a table, especially at weekends or with a group.</p></div>`;
 try{map.setView([p.lat,p.lon],Math.max(map.getZoom(),15))}catch(e){}}
async function poiAdd(k){const p=PX.list[+k];if(!p)return;
 if(!PX.onRoute||!last||!last.data){NEAR.me=NEAR.me||await hereNow();NEAR.act=NEAR.act||val('act');return nearGo(p)}
 const d=last.data,c=d.c;if(p.off<0.03){statusMsg(p.name+' is right on your route already.');return}
 statusMsg('Adding '+p.name+' to your route…','busy');
 const i=Math.min(Math.max(0,p.i),c.length-2),A={lat:c[i][0],lon:c[i][1]},B={lat:c[i+1][0],lon:c[i+1][1]};
 let r;try{r=await route([A,{lat:p.lat,lon:p.lon},B],d.act)}catch(e){statusMsg('Couldn’t work out the way to '+p.name+'. Try another.','err');return}
 const nc=c.slice(0,i).concat(r.coords.map(x=>[+x[0].toFixed(5),+x[1].toFixed(5),x[2]==null?null:Math.round(x[2])])).concat(c.slice(i+2));
 const base=d.preStops||{c:d.c,km:d.km,asc:d.asc,fp:d.fp,vias:d.vias||[],check:d.check||null};
 const nd={...d,c:nc,km:d.km-hav(A,B)+r.km,asc:d.asc==null?null:d.asc+(r.ascent||0),vias:(d.vias||[]).concat([{name:p.name,lat:p.lat,lon:p.lon,poi:true,phone:p.phone||'',web:p.web||'',addr:p.addr||''}]),preStops:base,check:mergeCheck(d.check,r.check),t:Date.now()};
 nd.fp=nd.asc==null?d.fp:Math.round(nd.asc*3.281/((nd.trip==='half'?nd.km*2:nd.km)/KM));
 PX.lastMode=val('poi');PX.open=false;setRadio('poi','off');if(poiLayer)poiLayer.clearLayers();$('#poiPick').hidden=true;$('#poiNote').textContent='';
 render(nd,false,true);poiAddedUi();poiSectionUi();statusMsg(`Added ${p.name}: your route now goes there and back onto the path (+${distTxt(Math.max(0,nd.km-d.km)*(d.trip==='half'?2:1))}). The ★ marks it.`);
 $('#resCard').scrollIntoView({behavior:'smooth',block:'start'})}
document.querySelectorAll('input[name=poi]').forEach(r=>r.addEventListener('change',poiRefresh));
$('#poiSel').addEventListener('change',e=>{if(e.target.value!=='')poiShow(e.target.value);else $('#poiInfo').innerHTML=''});
document.addEventListener('click',e=>{const a=e.target.closest('[data-poisel]');if(a){map.closePopup();poiShow(a.dataset.poisel);poiAdd(a.dataset.poisel);return}
 const g=e.target.closest('[data-poigo]');if(g)poiAdd(g.dataset.poigo)});
window.addEventListener('error',e=>{try{statusMsg('Something went wrong: '+(e.message||'unknown error'),'err')}catch(_){}});
window.addEventListener('unhandledrejection',e=>{try{const m=e.reason&&e.reason.message;if(m)statusMsg('Something went wrong: '+m,'err')}catch(_){}});

function poiAddedUi(){const box=$('#poiAdded');if(!box)return;const d=last&&last.data,added=d&&d.preStops?(d.vias||[]).filter(v=>v.poi):[];
 if(!added.length){box.hidden=true;box.innerHTML='';poiSectionUi();return}
 box.hidden=false;box.innerHTML=`<div class="poiadded"><b>On your route:</b> ${added.map(v=>'★ '+esc(v.name)).join(', ')}${added.map(v=>`<div class="pills" style="margin-top:8px">${poiContact(v)}</div>`).join('')}<div class="pills" style="margin-top:8px"><button type="button" class="pill" data-poiclear>${ic('route')}Remove and choose again</button></div></div>`;poiSectionUi()}
function poiClear(){const d=last&&last.data;if(!d||!d.preStops)return;const b=d.preStops,nd={...d,c:b.c,km:b.km,asc:b.asc,fp:b.fp,vias:b.vias,check:b.check||d.check,t:Date.now()};delete nd.preStops;
 render(nd,false,true);poiAddedUi();setRadio('poi',PX.lastMode||'both');poiSectionUi();poiRefresh();statusMsg('Stops removed: back to your original route. Pick another from the map or the list.');$('#poiSec').scrollIntoView({behavior:'smooth',block:'start'})}
document.addEventListener('click',e=>{if(e.target.closest('[data-poiclear]'))poiClear()});

function poiSectionUi(){const sec=$('#poiSec');if(!sec)return;const has=!!(last&&last.data);sec.hidden=!has;if(!has)return;
 const on=PX.open||val('poi')!=='off';$('#poiBox').hidden=!on;$('#poiOpen').hidden=on;
 const planned=!$('#stopSec').hidden,added=!$('#poiAdded').hidden;
 $('#poiOpen').lastChild.textContent=added||planned?'Find a different pub or café':'Add a pub or café stop'}
/* opening the section starts with nothing picked: you choose cafés, pubs or both */
$('#poiOpen').addEventListener('click',()=>{PX.open=true;setRadio('poi','off');poiSectionUi();poiRefresh()});
document.querySelectorAll('input[name=poi]').forEach(r=>r.addEventListener('change',()=>{if(val('poi')==='off'){PX.open=false;poiSectionUi()}}));
