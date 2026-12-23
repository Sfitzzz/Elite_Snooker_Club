/* === FILL IN YOUR 3 DETAILS BELOW === */
const SB_URL = 'https://rbrtmeaheghiauquitox.supabase.co';
const SB_KEY = 'sb_publishable_joiuywvRRLCiAYAr0i2gzw_Ayil_giz';
const UPI_ID = '6260203958@pthdfc';
const CLUB_NAME = 'Elite Snooker Corner';
/* ==================================== */

const KEY='snooker-v3', $=s=>document.querySelector(s), uid=()=>crypto.randomUUID(), now=()=>new Date().toISOString();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const rs=n=>'₹'+Math.round(n).toLocaleString('en-IN');

const DEFAULTS=[
  {id:1,name:'Table 1',hourly_rate:220,frame_rate:3.67},
  {id:2,name:'Table 2',hourly_rate:170,frame_rate:2.84},
  {id:3,name:'Table 3',hourly_rate:150,frame_rate:2.50},
  {id:4,name:'Pool Table',hourly_rate:100,frame_rate:1.67}
];
const blank=d=>({id:d.id,name:d.name,status:'free',rate_type:'hourly',hourly_rate:d.hourly_rate,frame_rate:d.frame_rate,start_time:null,total_paused_ms:0,last_paused_at:null,frame_count:0,active_players:[],session_token:null});

let db=JSON.parse(localStorage.getItem(KEY)||'null');
if(!db){
  const old=JSON.parse(localStorage.getItem('snooker-v2')||localStorage.getItem('snooker-v1')||'null');
  db={
    tables:DEFAULTS.map(blank),
    players:old?.players||[],
    sessions:old?.sessions||[],
    session_splits:old?.session_splits||[],
    cfg:{club:old?.cfg?.club||CLUB_NAME,upi:old?.cfg?.upi||UPI_ID,min:old?.cfg?.min??1,url:SB_URL,key:SB_KEY},
    dirty:false
  };
}
if(!db.cfg.url) db.cfg.url=SB_URL;
if(!db.cfg.key) db.cfg.key=SB_KEY;
if(!db.cfg.upi) db.cfg.upi=UPI_ID;

const qrTableId=Number(new URLSearchParams(location.search).get('table'))||null;
let tab='tables', C=null, q='', sb=null, timer, pSplit=1, pCheckout=false;

const store=()=>localStorage.setItem(KEY,JSON.stringify(db));
function save(){db.dirty=true;store();clearTimeout(timer);timer=setTimeout(sync,600);render()}
const player=id=>db.players.find(p=>p.id===id), table=id=>db.tables.find(t=>t.id===id);

const elapsed=(t,at=Date.now())=>t.start_time?Math.max(0,(t.status==='paused'?Date.parse(t.last_paused_at):at)-Date.parse(t.start_time)-t.total_paused_ms):0;
const mins=(t,at)=>Math.round(elapsed(t,at)/60000);
const bill=(t,at)=>Math.round(Math.max(db.cfg.min,mins(t,at))*(Number(t.frame_rate)||Number(t.hourly_rate)/60));
const clock=ms=>[ms/36e5,ms/6e4%60,ms/1e3%60].map(n=>String(Math.floor(n)).padStart(2,'0')).join(':');
const btn=(label,js,cls='')=>`<button class="${cls}" onclick="${js}">${label}</button>`;
const rateText=t=>`₹${t.hourly_rate}/hr • ₹${Number(t.frame_rate).toFixed(2)}/min`;
const upiLink=am=>`upi://pay?pa=${db.cfg.upi}&pn=${encodeURIComponent(db.cfg.club||CLUB_NAME)}&am=${am.toFixed(2)}&cu=INR`;

/* ========== PLAYER QR MODE (?table=1..4) ========== */
function renderPlayerMode(){
  $('#nav').innerHTML='';
  const t=table(qrTableId);
  if(!t){$('#app').innerHTML='<div class="card"><h2>Invalid Table QR</h2><p>Please scan a valid table QR code.</p></div>';return}

  if(t.status==='free'){
    pCheckout=false; pSplit=1;
    $('#app').innerHTML=`<div class="card free"><h1>${esc(t.name)}</h1><p class="mute">${rateText(t)}</p><h3>Status: Available</h3>${btn('▶ Start Playing','playerStart()','go')}</div>`;
    return;
  }
  if(!t.session_token||localStorage.getItem('tbl_tok_'+t.id)!==t.session_token){
    $('#app').innerHTML=`<div class="card running" style="text-align:center"><h1>${esc(t.name)}</h1><h2>🔒 Currently Occupied</h2><p class="mute">Please check another free table or ask at the counter.</p>${btn('🔄 Refresh Status','pullPlayerTable()','on')}</div>`;
    return;
  }

  const total=bill(t), perHead=Math.ceil(total/pSplit);
  if(localStorage.getItem('tbl_done_'+t.id)===t.session_token){
    $('#app').innerHTML=`<div class="card free" style="text-align:center"><h1>✓ Session Ended</h1><p>Total Bill: <b>${rs(total)}</b> (${rs(perHead)} × ${pSplit})</p><p class="due">Show this screen (and any UPI confirmation) at the counter before leaving.</p></div>`;
    return;
  }
  const splitBtns=[1,2,3,4].map(n=>btn(`${n} Player${n>1?'s':''}`,`pSplit=${n};renderPlayerMode()`,pSplit===n?'on':'')).join('');

  if(!pCheckout){
    $('#app').innerHTML=`<div class="card running">
      <div class="row"><h2>${esc(t.name)}</h2><span class="due">● Live</span></div>
      <div class="mute">${rateText(t)}</div>
      <div class="row" style="margin:14px 0"><div class="big" data-clock="${t.id}">${clock(elapsed(t))}</div><div class="money" data-bill="${t.id}">${rs(total)}</div></div>
      <div class="card"><b>Split Between (1–4 Players)</b>
        <div class="row" style="margin-top:8px">${splitBtns}</div>
        <div class="row" style="margin-top:10px"><span>Each Pays (${pSplit}x):</span><b class="money" data-split="${t.id}">${rs(perHead)}</b></div>
      </div>
      ${btn('⏹ Stop & Pay Bill','pCheckout=true;renderPlayerMode()','stop')}
    </div>`;
    return;
  }

  $('#app').innerHTML=`<div class="card">
    <h1>${esc(t.name)} — Bill Summary</h1>
    <p>${clock(elapsed(t))} played (${mins(t)} min)</p>
    <div class="row"><b>Total Bill:</b><span class="money">${rs(total)}</span></div>
    <hr><b>Split Between:</b>
    <div class="row" style="margin:8px 0">${splitBtns}</div>
    <div class="row"><b>Per Player Share:</b><span class="money">${rs(perHead)}</span></div>
    ${db.cfg.upi?`<div style="text-align:center;margin:16px 0;padding:12px;background:#fff;color:#000;border-radius:12px">
      <div id="pqr" style="display:inline-block"></div>
      <p style="margin:6px 0 0;font-weight:bold">Scan with GPay / PhonePe / Paytm</p>
      <p style="margin:2px 0;font-size:13px">Pay ${rs(perHead)} ${pSplit>1?'each ':''}to ${esc(db.cfg.upi)}</p>
      <a class="btn" href="${esc(upiLink(perHead))}">Open UPI App</a>
    </div>
    ${btn('✓ Done — Show Payment to Counter','playerFinish()','go')}`:'<p class="due">Counter UPI not configured. Please pay at the counter.</p>'}
    <div class="row" style="margin-top:8px">${btn('💵 Pay Cash / Udhaar at Counter','playerFinish()','on')}${btn('← Back to Timer','pCheckout=false;renderPlayerMode()')}</div>
  </div>`;
  if(db.cfg.upi&&window.QRCode) new QRCode($('#pqr'),{text:upiLink(perHead),width:200,height:200});
}

async function playerStart(){
  await pullPlayerTable();
  const t=table(qrTableId);
  if(t.status!=='free') return alert('Sorry, someone just started this table!');
  const tok=uid();
  localStorage.setItem('tbl_tok_'+t.id,tok);
  Object.assign(t,{status:'running',rate_type:'hourly',start_time:now(),total_paused_ms:0,last_paused_at:null,frame_count:0,session_token:tok});
  store(); renderPlayerMode();
  if(sb){const {error}=await sb.from('tables').upsert(t);if(error)alert('Could not sync. Please tell the counter.')}
}

/* Stops the clock only. The counter settles it, so it gets saved in History. */
async function playerFinish(){
  const t=table(qrTableId);
  if(t.status==='running'){t.status='paused';t.last_paused_at=now()}
  localStorage.setItem('tbl_done_'+t.id,t.session_token);
  store(); renderPlayerMode();
  if(sb){const {error}=await sb.from('tables').upsert(t);if(error)alert('Could not sync. Please tell the counter.')}
}

async function pullPlayerTable(){
  if(!sb) return;
  const {data}=await sb.from('tables').select('*').eq('id',qrTableId).single();
  if(data){Object.assign(table(qrTableId),data);store();renderPlayerMode()}
}

/* ========== COUNTER / ADMIN MODE ========== */
function card(t){
  const i=t.id, names=t.active_players.map(id=>esc(player(id)?.name)).join(', ')||'No players';
  let h=`<section class="card ${t.status}"><div class="row"><div><h2>${esc(t.name)}</h2><div class="mute">${rateText(t)}</div></div><h3 style="text-align:right">${{free:'Free',running:'Running',paused:'Paused'}[t.status]}</h3></div>`;
  if(t.status==='free') return h+`${btn('👤 '+names,`choose(${i})`)}<div class="row">${btn('Start Table',`start(${i})`,'go')}</div></section>`;
  h+=`<div class="row"><div class="big" data-clock="${i}">${clock(elapsed(t))}</div><div class="money" data-bill="${i}">${rs(bill(t))}</div></div>`;
  return h+`<div class="mute">${names}</div><div class="row">${btn(t.status==='paused'?'Resume':'Pause',`pause(${i})`)}${btn('Add Player',`choose(${i})`)}${btn('Stop & Bill',`checkout(${i})`,'stop')}</div></section>`;
}
function khata(){
  const list=db.players.filter(p=>p.total_udhaar>0).sort((a,b)=>b.total_udhaar-a.total_udhaar);
  return `<h1>Outstanding ${rs(list.reduce((s,p)=>s+p.total_udhaar,0))}</h1><input placeholder="Search name or phone" value="${esc(q)}" oninput="q=this.value;filter()">`+(list.map(p=>{
    const msg=encodeURIComponent(`Hi ${p.name}, a gentle reminder from ${db.cfg.club}: your pending balance is ${rs(p.total_udhaar)}. Please clear it when convenient. Thank you!`);
    const ph=(p.phone||'').replace(/\D/g,'').slice(-10);
    return `<div class="card" data-s="${esc((p.name+' '+(p.phone||'')).toLowerCase())}"><div class="row"><b>${esc(p.name)}</b><span class="money">${rs(p.total_udhaar)}</span></div><div class="row">${btn('Settle Udhaar',`settleOpen('${p.id}')`,'go')}${ph.length===10?`<a class="btn" target="_blank" href="https://wa.me/91${ph}?text=${msg}">WhatsApp Reminder</a>`:''}</div></div>`;
  }).join('')||'<p>No pending udhaar.</p>');
}
function filter(){document.querySelectorAll('[data-s]').forEach(e=>e.hidden=!e.dataset.s.includes(q.toLowerCase()))}
function history(){
  const today=x=>new Date(x.created_at).toDateString()===new Date().toDateString();
  const sp=db.session_splits.filter(today), sum=m=>sp.filter(s=>s.payment_mode===m).reduce((a,s)=>a+s.amount_due-(m==='udhaar'?s.previous_udhaar_added:0),0);
  const totals=[['Cash','cash'],['UPI','upi'],['New udhaar given','udhaar']].map(([l,m])=>`<div class="row"><span>${l}</span><b>${rs(sum(m))}</b></div>`).join('');
  return `<h1>Today</h1><div class="card">${totals}</div><h2>Completed sessions</h2>`+db.sessions.filter(today).reverse().map(s=>`<div class="card"><div class="row"><b>${esc(s.table_name)}</b><span class="money">${rs(s.total_amount)}</span></div><div class="mute">${new Date(s.end_time).toLocaleTimeString('en-IN',{timeStyle:'short'})}, ${s.duration_minutes} min<br>${db.session_splits.filter(x=>x.session_id===s.id).map(x=>`${esc(x.player_name)}: ${rs(x.amount_due)} ${x.payment_mode}`).join('<br>')}</div></div>`).join('');
}
function settings(){
  const f=(label,v,js,type='text')=>`<label>${label}<input type="${type}" step="any" value="${esc(v)}" onchange="${js}"></label><br>`;
  const c=(label,k,type)=>f(label,db.cfg[k],`setCfg('${k}',this.value)`,type);
  const tables=db.tables.map(t=>`<div class="card"><h3>${esc(t.name)}</h3>${f('Table Name',t.name,`table(${t.id}).name=this.value;save()`)}${f('Hourly Rate (₹/hr)',t.hourly_rate,`setRate(${t.id},'hr',this.value)`,'number')}${f('Per-Minute Rate (₹/min)',t.frame_rate,`setRate(${t.id},'min',this.value)`,'number')}${btn('Show Table QR',`showTableQR(${t.id})`,'on')}</div>`).join('');
  return '<h1>Settings</h1>'+c('Club name','club')+c('Merchant UPI ID','upi')+c('Minimum billing minutes','min','number')+'<h2>Tables & QR Stickers</h2>'+tables+'<h2>Cloud sync</h2>'+c('Supabase project URL','url')+c('Supabase publishable (anon) key','key')+btn('Sign in to sync','login()','on');
}
function showTableQR(id){
  const t=table(id), link=`${location.origin}${location.pathname}?table=${id}`;
  $('#picker').innerHTML=`<div class="sheet" style="text-align:center"><h1>${esc(t.name)} QR</h1><div id="tqr" style="display:inline-block;padding:12px;background:#fff;border-radius:10px"></div><p class="mute">${esc(link)}</p><p>Print or screenshot this QR and stick it on the table.</p>${btn('Close',"$('#picker').innerHTML=''")}</div>`;
  if(window.QRCode) new QRCode($('#tqr'),{text:link,width:220,height:220});
}
function render(){
  if(qrTableId) return renderPlayerMode();
  $('#app').innerHTML=tab==='tables'?db.tables.map(card).join(''):({khata,history,settings})[tab]();
  if(tab==='khata') filter();
  $('#nav').innerHTML=[['tables','Tables'],['khata','Udhaar'],['history','History'],['settings','Settings']].map(([k,l])=>btn(l,`tab='${k}';render()`,tab===k?'on':'')).join('');
}
function setCfg(k,v){db.cfg[k]=k==='min'?Math.max(0,+v||0):v.trim();if(k==='url'||k==='key'){sb=null;store();connect()}else save()}
function setRate(id,type,val){
  const t=table(id), n=Math.max(0,+val||0);
  if(type==='hr'){t.hourly_rate=n;t.frame_rate=+(n/60).toFixed(2)}
  else{t.frame_rate=n;t.hourly_rate=Math.round(n*60)}
  save();
}
function start(i){Object.assign(table(i),{status:'running',rate_type:'hourly',start_time:now(),total_paused_ms:0,last_paused_at:null,frame_count:0,session_token:uid()});save()}
function pause(i){const t=table(i);if(t.status==='running'){t.status='paused';t.last_paused_at=now()}else{t.total_paused_ms+=Date.now()-Date.parse(t.last_paused_at);t.status='running';t.last_paused_at=null}save()}

let pickList, pickDone;
function pick(list,done){
  pickList=list;pickDone=done;
  $('#picker').innerHTML=`<div class="sheet"><h2>Players (max 4)</h2><input placeholder="Search" oninput="plist(this.value)"><div id="plist"></div><h3>New player</h3><input id="pn" placeholder="Name"><div class="row"><input id="pp" type="tel" placeholder="Phone"></div>${btn('Add player','addPlayer()')}<div class="row">${btn('Done',"$('#picker').innerHTML=''",'go')}</div></div>`;
  plist('');
}
function plist(s){$('#plist').innerHTML=db.players.filter(p=>(p.name+(p.phone||'')).toLowerCase().includes(s.toLowerCase())).map(p=>`<div class="row">${btn(esc(p.name)+' '+esc(p.phone||''),`toggle('${p.id}')`,pickList.includes(p.id)?'on':'')}</div>`).join('')}
function toggle(id){const i=pickList.indexOf(id);if(i>=0)pickList.splice(i,1);else if(pickList.length<4)pickList.push(id);else return alert('Maximum 4 players');plist('');pickDone()}
function addPlayer(){
  const name=$('#pn').value.trim(),phone=$('#pp').value.trim();
  if(!name)return alert('Enter a name');
  if(pickList.length>=4)return alert('Maximum 4 players');
  const p={id:uid(),name,phone,total_udhaar:0,created_at:now()};
  db.players.push(p);pickList.push(p.id);$('#pn').value=$('#pp').value='';plist('');pickDone();
}
const choose=i=>pick(table(i).active_players,save);
function checkout(i){const t=table(i),end=Date.now();C={t:i,end,total:bill(t,end),ids:[...t.active_players],rows:{}};equal()}
const keys=()=>C.ids.length?C.ids:['walkin'];
const row=k=>C.rows[k]||(C.rows[k]={share:0,inc:false,mode:'cash'});
const old=k=>player(k)?.total_udhaar||0;
const due=k=>row(k).share+(row(k).inc?old(k):0);
function equal(){const k=keys(),base=Math.floor(C.total/k.length);k.forEach((id,n)=>row(id).share=base+(n<C.total%k.length?1:0));draw()}
function loser(id){keys().forEach(k=>row(k).share=k===id?C.total:0);C.loser=false;draw()}
function edit(k,f,v){row(k)[f]=v;draw()}
function setTotal(v){C.total=Math.max(0,Math.round(+v||0));equal()}
function draw(){
  const t=table(C.t);
  const rows=keys().map(k=>{
    const r=row(k);
    const modes=(k==='walkin'?['cash','upi']:['cash','upi','udhaar']).map(m=>btn(m==='upi'?'UPI':m[0].toUpperCase()+m.slice(1),`edit('${k}','mode','${m}')`,r.mode===m?'on':'')).join('');
    return `<div class="card"><h3>${esc(player(k)?.name||'Walk-in')}</h3>
      ${old(k)>0?`<p class="due">Pending Udhaar: ${rs(old(k))}</p>${btn(r.inc?'✓ Included in Bill':'Include in Bill',`edit('${k}','inc',${!r.inc})`,r.inc?'on':'')}`:''}
      <label>Share of this bill<input type="number" min="0" value="${r.share}" onchange="edit('${k}','share',Math.max(0,Math.round(+this.value||0)))"></label>
      <p>Payable <b class="money">${rs(due(k))}</b></p>
      <div class="row">${modes}</div>
      ${r.mode==='upi'&&due(k)>0?btn('Show QR',`qr(${due(k)})`,'go'):''}
    </div>`;
  }).join('');
  $('#modal').innerHTML=`<div class="sheet"><h1>${esc(t.name)}: ${rs(C.total)}</h1>
    <p>${clock(elapsed(t,C.end))} played (${mins(t,C.end)} min @ ₹${Number(t.frame_rate).toFixed(2)}/min)</p>
    <label>Total after rounding or discount<input type="number" min="0" value="${C.total}" onchange="setTotal(this.value)"></label>
    <div class="row">${btn('Add / remove players','pick(C.ids,equal)')}${btn('Equal Split','C.loser=false;equal()')}${btn('Loser Pays','C.loser=true;draw()',C.loser?'on':'')}</div>
    ${C.loser?'<p>Tap the loser:</p>'+keys().map(k=>btn(esc(player(k)?.name||'Walk-in'),`loser('${k}')`,'stop')).join(''):''}
    ${rows}
    <div class="row">${btn('Cancel',"C=null;$('#modal').innerHTML=''")}${btn('Complete Settlement','settle()','go')}</div></div>`;
}
function qr(am){
  if(!db.cfg.upi)return alert('Add your UPI ID in Settings first');
  if(!window.QRCode)return alert('QR library not loaded. Connect to the internet once and reopen.');
  $('#picker').innerHTML=`<div class="sheet" style="text-align:center"><h1>Scan to pay ${rs(am)}</h1><div id="qr"></div><p>${esc(db.cfg.upi)}</p><p class="mute">Check your UPI app for the money before settling.</p>${btn('Close',"$('#picker').innerHTML=''")}</div>`;
  new QRCode($('#qr'),{text:upiLink(am),width:220,height:220});
}
const split=(sid,k,amount,prev,mode)=>db.session_splits.push({id:uid(),session_id:sid,player_id:player(k)?k:null,player_name:player(k)?.name||'Walk-in',amount_due:amount,previous_udhaar_added:prev,payment_mode:mode,status:mode==='udhaar'?'unpaid':'paid',created_at:now()});
function settle(){
  const t=table(C.t),sum=keys().reduce((s,k)=>s+row(k).share,0);
  if(sum!==C.total)return alert(`Shares add up to ${rs(sum)}, but the bill is ${rs(C.total)}.`);
  const id=uid();
  db.sessions.push({id,table_id:t.id,table_name:t.name,start_time:t.start_time,end_time:new Date(C.end).toISOString(),duration_minutes:mins(t,C.end),total_amount:C.total,created_at:now()});
  keys().forEach(k=>{
    const r=row(k),p=player(k),prev=r.inc?old(k):0;
    split(id,k,due(k),prev,r.mode);
    if(!p)return;
    if(r.mode==='udhaar')p.total_udhaar+=r.share;else p.total_udhaar=Math.max(0,p.total_udhaar-prev);
  });
  Object.assign(t,{status:'free',start_time:null,total_paused_ms:0,last_paused_at:null,frame_count:0,active_players:[],session_token:null});
  C=null;$('#modal').innerHTML='';save();
}
function settleOpen(id){
  const p=player(id);
  $('#modal').innerHTML=`<div class="sheet"><h1>${esc(p.name)} owes ${rs(p.total_udhaar)}</h1><label>Amount received<input id="amt" type="number" value="${p.total_udhaar}"></label><div class="row">${btn('Show UPI QR',`qr(amt('${id}'))`)}</div><div class="row">${btn('Paid by Cash',`paid('${id}','cash')`,'go')}${btn('Paid by UPI',`paid('${id}','upi')`,'go')}</div>${btn('Cancel',"$('#modal').innerHTML=''")}</div>`;
}
const amt=id=>Math.min(player(id).total_udhaar,Math.max(0,Math.round(+$('#amt').value||0)));
function paid(id,m){const a=amt(id);if(!a)return;player(id).total_udhaar-=a;split(null,id,a,a,m);$('#modal').innerHTML='';save()}

/* ========== SUPABASE SYNC ========== */
const TABLES=['players','tables','sessions','session_splits'];
function connect(){const {url,key}=db.cfg;if(url&&key&&window.supabase){try{sb=supabase.createClient(url,key);if(qrTableId)pullPlayerTable();else sync()}catch(e){console.warn(e.message)}}}
async function login(){
  if(!sb)return alert('Enter the URL and key first, while online');
  const email=prompt('Email'),password=email&&prompt('Password');if(!password)return;
  const {error}=await sb.auth.signInWithPassword({email,password});if(error)return alert(error.message);
  await sync();alert('Signed in');
}
let busy=false;
async function sync(){
  if(!sb||busy||!navigator.onLine||qrTableId)return;
  busy=true;
  try{
    if(!(await sb.auth.getSession()).data.session)return;
    if(!db.dirty){
      const got={};
      for(const n of TABLES){
        const {data,error}=await sb.from(n).select('*').order(n==='tables'?'id':'created_at',{ascending:false}).limit(1000);
        if(error)throw error;
        got[n]=data.reverse();
      }
      if(db.dirty)return;
      if(got.tables.length){
        Object.assign(db,got,{tables:got.tables.sort((a,b)=>a.id-b.id)});store();
        if(!C&&document.activeElement?.tagName!=='INPUT')render();
        return;
      }
    }
    const snap=JSON.stringify(db);
    for(const n of TABLES)if(db[n].length){const {error}=await sb.from(n).upsert(db[n]);if(error)throw error}
    if(JSON.stringify(db)===snap){db.dirty=false;store()}else{clearTimeout(timer);timer=setTimeout(sync,800)}
  }catch(e){console.warn('Sync failed, will retry',e.message)}finally{busy=false}
}

setInterval(()=>db.tables.forEach(t=>{
  const c=$(`[data-clock="${t.id}"]`),b=$(`[data-bill="${t.id}"]`),sp=$(`[data-split="${t.id}"]`);
  if(c)c.textContent=clock(elapsed(t));
  if(b)b.textContent=rs(bill(t));
  if(sp)sp.textContent=rs(Math.ceil(bill(t)/pSplit));
}),1000);
setInterval(()=>{if(qrTableId)pullPlayerTable();else sync()},10000);
addEventListener('online',sync);
render();connect();
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
