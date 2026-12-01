/* Milestone · trip.js: Trip summary: where you start, each stop, the turnaround and the finish, with the
   distance to each. While Follow me is on it updates from your location: miles done, miles to go, next stop.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
const TRIP={key:'',cum:null,i:0,off:0,live:false};
const tripMi=km=>(km/KM).toFixed(1);
function tripCum(c){const a=[0];for(let i=1;i<c.length;i++)a.push(a[i-1]+hav({lat:c[i-1][0],lon:c[i-1][1]},{lat:c[i][0],lon:c[i][1]}));return a}
/* the points along the route, in order, each with how far in it is */
function tripPoints(){const d=last.data,co=last.coords,cum=TRIP.cum,tot=cum[cum.length-1],loop=d.trip==='round'||(d.trip==='to'&&d.back);
 const at=p=>cum[nearestOn(co,p).i];const pts=[];
 pts.push({k:'start',name:d.label&&!/^(my|your) location|^current/i.test(d.label)?d.label.split(',')[0]:'Start',km:0});
 (d.vias||[]).forEach(v=>pts.push({k:'stop',name:v.name,type:v.type,km:at(v)}));
 (d.stopRes||[]).forEach(s=>{if(s.pick&&(s.via||s.where==='end')&&!pts.some(p=>p.name===s.pick.name))pts.push({k:'stop',name:s.pick.name,type:s.kind,km:s.via?at(s.pick):Math.min(tot,at(s.pick)),planned:1})});
 if(d.trip==='half')pts.push({k:'turn',name:'Turn round',km:cum[d.c.length-1]});
 if(d.trip==='to'&&d.back&&d.dest)pts.push(d.stay?{k:'night',name:d.dest.name,km:at(d.dest),sub:'Overnight'}:{k:'turn',name:d.dest.name,km:at(d.dest),sub:'Your destination'});
 const fin=loop?'Back at the start':d.trip==='to'?(d.dest?d.dest.name:'Your destination'):d.trip==='half'?'Back at the start':d.place?d.place.name+(d.place.type==='station'?' station':''):'Finish';
 pts.push(d.stay&&!d.back?{k:'night',name:fin,km:tot,sub:'Overnight, then home by train, bus or taxi'}:{k:'end',name:fin,km:tot});
 return pts.sort((a,b)=>a.km-b.km||(a.k==='end')-(b.k==='end'))}
function renderTrip(){const sec=$('#tripSec');if(!sec)return;if(!last||!last.data||!last.coords){sec.hidden=true;return}
 const key=(last.data.t||0)+'|'+last.coords.length+'|'+(last.data.vias||[]).length;
 if(key!==TRIP.key){TRIP.key=key;TRIP.cum=tripCum(last.coords);TRIP.i=0;TRIP.off=0;TRIP.live=false}
 const pts=tripPoints(),tot=TRIP.cum[TRIP.cum.length-1],done=TRIP.live?TRIP.cum[TRIP.i]:0,speed={hike:4.8,road:22,trail:14}[last.act]||4.8;
 const nextIx=TRIP.live?pts.findIndex(p=>p.km>done+0.05):-1;
 const dot={start:'S',stop:'★',turn:'↺',night:'🛏',end:'F'},ni=pts.findIndex(p=>p.k==='night');
 const rows=pts.map((p,i)=>{const leg=i?p.km-pts[i-1].km:0,past=TRIP.live&&i<nextIx,nx=i===nextIx;
  const sub=p.k==='start'?'Where you set off':tripMi(leg)+' mi from '+(i===1?'the start':esc(pts[i-1].name));
  const kind=p.k==='stop'?(p.type==='pub'?'Pub':'Café')+' stop · ':p.sub?p.sub+' · ':'';
  const togo=nx?`<span class="tnext">Next · ${tripMi(p.km-done)} mi · about ${Math.max(1,Math.round((p.km-done)/speed*60))} min</span>`:'';
  return(ni>=0&&ni<pts.length-1&&i===0?'<p class="tday">Day 1</p>':'')+(ni>=0&&ni<pts.length-1&&i===ni+1?`<p class="tday">Day 2 · ${new Date(stayDay2(last.data)).toLocaleDateString('en-GB',{weekday:'long'})} from 9:00</p>`:'')+`<div class="trow ${p.k}${past?' past':''}${nx?' next':''}"><span class="tdot">${past?'✓':dot[p.k]}</span><div class="tinfo"><b>${esc(p.name)}</b><small>${kind}${sub}</small>${togo}</div><span class="tmi">${tripMi(p.km)}<small>mi</small></span></div>`}).join('');
 const nStops=pts.filter(p=>p.k==='stop').length;
 const bar=TRIP.live?`<div class="tprog"><div class="tbar"><i style="width:${Math.min(100,done/tot*100).toFixed(1)}%"></i></div>
  <div class="tnums"><span><b>${tripMi(done)}</b> mi done</span><span><b>${tripMi(Math.max(0,tot-done))}</b> mi to go</span></div>
  ${TRIP.off>0.25?`<p class="note" style="margin:6px 0 0;color:#ff8fb1">You’re about ${distTxt(TRIP.off)} off the route.</p>`:''}</div>`
  :ni>=0&&ni<pts.length-1?`<div class="daysplit"><span><b>${tripMi(pts[ni].km)} mi</b>Day 1</span><span><b>${tripMi(tot-pts[ni].km)} mi</b>Day 2</span><span><b>${tripMi(tot)} mi</b>In all</span></div>`:`<div class="tnums"><span><b>${tripMi(tot)}</b> mi in all</span><span>${nStops?nStops+' stop'+(nStops===1?'':'s'):'No stops yet'}</span></div>`;
 const btn=followId==null?`<button type="button" class="pill hot" id="tripTrack">${ic('nav')}${TRIP.live?'Carry on tracking':'Track my progress'}</button>`:'';
 $('#tripCard').innerHTML=bar+`<div class="tlist">${rows}</div>`+(btn?`<div class="pills" style="margin-top:10px">${btn}</div>`:'');
 sec.hidden=false;
 if(TRIP.live&&document.body.classList.contains('mapmode')&&GOSTATE==='going'){const b=$('#mapBack'),nx=pts[nextIx];
  if(b)b.lastChild.textContent=`${tripMi(done)} of ${tripMi(tot)} mi`+(nx&&nx.k!=='end'?` · ${nx.name} in ${tripMi(nx.km-done)} mi`:'')}}
/* where you are along the route: search near the last spot first, so out-and-back routes don't jump */
function tripLive(ll){if(!last||!last.coords)return;if(!TRIP.cum)renderTrip();const co=last.coords,p={lat:ll[0],lon:ll[1]};
 let bi=TRIP.i,bd=1e9;const lo=Math.max(0,TRIP.i-15),hi=Math.min(co.length-1,TRIP.i+400);
 for(let i=lo;i<=hi;i++){const d=hav(p,{lat:co[i][0],lon:co[i][1]});if(d<bd){bd=d;bi=i}}
 if(bd>0.4){const n=nearestOn(co,p);if(n.d<bd-0.1){bi=n.i;bd=n.d}}
 TRIP.i=bi;TRIP.off=bd;TRIP.live=true;renderTrip()}
document.addEventListener('click',e=>{if(e.target.closest('#tripTrack')){if(followId==null)follow();setGo('going');$('#map').scrollIntoView({behavior:'smooth',block:'start'})}});
