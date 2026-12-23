const KEY='snooker-v1', $=s=>document.querySelector(s), uid=()=>crypto.randomUUID(), now=()=>new Date().toISOString();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const rs=n=>'₹'+Math.round(n).toLocaleString('en-IN');
const blank=id=>({id,name:'Table '+id,status:'free',rate_type:'hourly',hourly_rate:120,frame_rate:40,start_time:null,total_paused_ms:0,last_paused_at:null,frame_count:0,active_players:[]});
let db=JSON.parse(localStorage.getItem(KEY)||'null')||{tables:[1,2,3].map(blank),players:[],sessions:[],session_splits:[],cfg:{club:'My Snooker Club',upi:'',hourly:120,frame:40,min:15,url:'',key:''},dirty:false};
let tab='tables', C=null, q='', sb=null, timer;

const store=()=>localStorage.setItem(KEY,JSON.stringify(db));
function save(){db.dirty=true;store();clearTimeout(timer);timer=setTimeout(sync,800);render()}
const player=id=>db.players.find(p=>p.id===id), table=id=>db.tables.find(t=>t.id===id);

/* Time is always derived from timestamps, so closing the app loses nothing */
const elapsed=(t,at=Date.now())=>t.start_time?Math.max(0,(t.status==='paused'?Date.parse(t.last_paused_at):at)-Date.parse(t.start_time)-t.total_paused_ms):0;
const mins=(t,at)=>Math.round(elapsed(t,at)/60000);
const bill=(t,at)=>t.rate_type==='frame'?t.frame_count*t.frame_rate:Math.round(Math.max(db.cfg.min,mins(t,at))*t.hourly_rate/60);
const clock=ms=>[ms/36e5,ms/6e4%60,ms/1e3%60].map(n=>String(Math.floor(n)).padStart(2,'0')).join(':');

/* Screens */
const btn=(label,js,cls='')=>`<button class="${cls}" onclick="${js}">${label}</button>`;
function card(t){
  const i=t.id, names=t.active_players.map(id=>esc(player(id)?.name)).join(', ')||'No players';
  let h=`<section class="card ${t.status}"><div class="row"><h2>${esc(t.name)}</h2><h3 style="text-align:right">${{free:'Free',running:'Running',paused:'Paused'}[t.status]}</h3></div>`;
  if(t.status==='free') return h+`<div class="row">${['hourly','frame'].map(m=>btn(m==='hourly'?'Hourly':'Per frame',`mode(${i},'${m}')`,t.rate_type===m?'on':'')).join('')}</div>${btn('👤 '+names,`choose(${i})`)}<div class="row">${btn('Start Table',`start(${i})`,'go')}</div></section>`;
  h+=`<div class="row">${t.rate_type==='hourly'?`<div class="big" data-clock="${i}">${clock(elapsed(t))}</div>`:`<div class="big">${t.frame_count} fr</div>`}<div class="money" data-bill="${i}">${rs(bill(t))}</div></div>`;
  if(t.rate_type==='frame') h+=`<div class="row">${btn('−1 Frame',`frame(${i},-1)`)}${btn('+1 Frame',`frame(${i},1)`,'on')}</div>`;
  return h+`<div class="mute">${names}</div><div class="row">${btn(t.status==='paused'?'Resume':'Pause',`pause(${i})`)}${btn('Add Player',`choose(${i})`)}${btn('Stop & Bill',`checkout(${i})`,'stop')}</div></section>`;
}
function khata(){
  const list=db.players.filter(p=>p.total_udhaar>0).sort((a,b)=>b.total_udhaar-a.total_udhaar);
  return `<h1>Outstanding ${rs(list.reduce((s,p)=>s+p.total_udhaar,0))}</h1><input placeholder="Search name or phone" value="${esc(q)}" oninput="q=this.value;filter()">`+(list.map(p=>{
    const msg=encodeURIComponent(`Hi ${p.name}, a gentle reminder from ${db.cfg.club}: your pending balance is ${rs(p.total_udhaar)}. Please clear it when convenient. Thank you!`);
    const ph=p.phone.replace(/\D/g,'').slice(-10);
    return `<div class="card" data-s="${esc((p.name+' '+p.phone).toLowerCase())}"><div class="row"><b>${esc(p.name)}</b><span class="money">${rs(p.total_udhaar)}</span></div><div class="row">${btn('Settle Udhaar',`settleOpen('${p.id}')`,'go')}${ph.length===10?`<a class="btn" target="_blank" href="https://wa.me/91${ph}?text=${msg}">WhatsApp Reminder</a>`:''}</div></div>`}).join('')||'<p>No pending udhaar.</p>');
}
function filter(){document.querySelectorAll('[data-s]').forEach(e=>e.hidden=!e.dataset.s.includes(q.toLowerCase()))}
function history(){
  const today=x=>new Date(x.created_at).toDateString()===new Date().toDateString();
  const sp=db.session_splits.filter(today), sum=m=>sp.filter(s=>s.payment_mode===m).reduce((a,s)=>a+s.amount_due-(m==='udhaar'?s.previous_udhaar_added:0),0);
  return `<h1>Today</h1><div class="card">${[['Cash','cash'],['UPI','upi'],['New udhaar given','udhaar']].map(([l,m])=>`<div class="row"><b>${l}</b><span class="money">${rs(sum(m))}</span></div>`).join('')}</div><h2>Completed sessions</h2>`+db.sessions.filter(today).reverse().map(s=>`<div class="card"><div class="row"><b>${esc(s.table_name)}</b><span class="money">${rs(s.total_amount)}</span></div><div class="mute">${new Date(s.end_time).toLocaleTimeString('en-IN',{timeStyle:'short'})}, ${s.duration_minutes} min<br>${db.session_splits.filter(x=>x.session_id===s.id).map(x=>`${esc(x.player_name)}: ${rs(x.amount_due)} ${x.payment_mode}`).join('<br>')}</div></div>`).join('');
}
function settings(){
  const f=(label,v,js,type='text')=>`<label>${label}<input type="${type}" value="${esc(v)}" onchange="${js}"></label><br><br>`;
  const c=(label,k,type)=>f(label,db.cfg[k],`setCfg('${k}',this.value)`,type);
  return '<h1>Settings</h1>'+c('Club name','club')+c('Merchant UPI ID','upi')+c('Hourly rate (₹)','hourly','number')+c('Frame rate (₹)','frame','number')+c('Minimum billing minutes','min','number')+db.tables.map(t=>f('Name of table '+t.id,t.name,`table(${t.id}).name=this.value;save()`)).join('')+'<h2>Cloud sync (optional)</h2>'+c('Supabase project URL','url')+c('Supabase publishable (anon) key','key')+btn('Sign in to sync','login()','on');
}
function render(){
  $('#app').innerHTML=tab==='tables'?db.tables.map(card).join(''):{khata,history,settings}[tab]();
  if(tab==='khata')filter();
  $('#nav').innerHTML=[['tables','Tables'],['khata','Udhaar'],['history','History'],['settings','Settings']].map(([k,l])=>btn(l,`tab='${k}';render()`,tab===k?'on':'')).join('');
}
function setCfg(k,v){db.cfg[k]=['hourly','frame','min'].includes(k)?Math.max(0,+v||0):v.trim();if(k==='url'||k==='key'){sb=null;store();connect()}else save()}

/* Table actions */
function mode(i,m){table(i).rate_type=m;save()}
function start(i){Object.assign(table(i),{status:'running',start_time:now(),total_paused_ms:0,last_paused_at:null,frame_count:0,hourly_rate:db.cfg.hourly,frame_rate:db.cfg.frame});save()}
function pause(i){const t=table(i);if(t.status==='running'){t.status='paused';t.last_paused_at=now()}else{t.total_paused_ms+=Date.now()-Date.parse(t.last_paused_at);t.status='running';t.last_paused_at=null}save()}
function frame(i,d){const t=table(i);t.frame_count=Math.max(0,t.frame_count+d);save()}

/* Player picker */
let pickList, pickDone;
function pick(list,done){pickList=list;pickDone=done;
  $('#picker').innerHTML=`<div class="sheet"><h2>Players (max 4)</h2><input placeholder="Search" oninput="plist(this.value)"><div id="plist"></div><h3>New player</h3><input id="pn" placeholder="Name"><div class="row"><input id="pp" type="tel" placeholder="Phone"></div>${btn('Add player','addPlayer()')}<div class="row">${btn('Done',"$('#picker').innerHTML=''",'go')}</div></div>`;plist('')}
function plist(s){$('#plist').innerHTML=db.players.filter(p=>(p.name+p.phone).toLowerCase().includes(s.toLowerCase())).map(p=>`<div class="row">${btn(esc(p.name)+' '+esc(p.phone),`toggle('${p.id}')`,pickList.includes(p.id)?'on':'')}</div>`).join('')}
function toggle(id){const i=pickList.indexOf(id);if(i>=0)pickList.splice(i,1);else if(pickList.length<4)pickList.push(id);else return alert('Maximum 4 players');plist('');pickDone()}
function addPlayer(){const name=$('#pn').value.trim(),phone=$('#pp').value.trim();if(!name)return alert('Enter a name');if(pickList.length>=4)return alert('Maximum 4 players');
  const p={id:uid(),name,phone,total_udhaar:0,created_at:now()};db.players.push(p);pickList.push(p.id);$('#pn').value=$('#pp').value='';plist('');pickDone()}
const choose=i=>pick(table(i).active_players,save);

/* Checkout */
function checkout(i){const t=table(i),end=Date.now();C={t:i,end,total:bill(t,end),ids:[...t.active_players],rows:{}};equal()}
const keys=()=>C.ids.length?C.ids:['walkin'];
const row=k=>C.rows[k]||(C.rows[k]={share:0,inc:false,mode:'cash'});
const old=k=>player(k)?.total_udhaar||0;
const due=k=>row(k).share+(row(k).inc?old(k):0);
function equal(){const k=keys(),base=Math.floor(C.total/k.length);k.forEach((id,n)=>row(id).share=base+(n<C.total%k.length?1:0));draw()}
function loser(id){keys().forEach(k=>row(k).share=k===id?C.total:0);C.loser=false;draw()}
function edit(k,f,v){row(k)[f]=v;draw()}
function draw(){
  const t=table(C.t);
  $('#modal').innerHTML=`<div class="sheet"><h1>${esc(t.name)}: ${rs(C.total)}</h1><p>${t.rate_type==='frame'?t.frame_count+' frames':clock(elapsed(t,C.end))+' played'}</p>
  <label>Total after rounding or discount<input type="number" value="${C.total}" onchange="C.total=Math.max(0,Math.round(+this.value||0));equal()"></label>
  <div class="row">${btn('Add / remove players','pick(C.ids,equal)')}</div><div class="row">${btn('Equal Split','C.loser=false;equal()')}${btn('Loser Pays','C.loser=true;draw()',C.loser?'on':'')}</div>
  ${C.loser?'<p>Tap the loser:</p>'+keys().map(k=>btn(esc(player(k)?.name||'Walk-in'),`loser('${k}')`,'stop')).join(''):''}
  ${keys().map(k=>{const r=row(k);return `<div class="card"><h3>${esc(player(k)?.name||'Walk-in')}</h3>
    ${old(k)>0?`<span class="due">Pending Udhaar: ${rs(old(k))}</span><div class="row">${btn(r.inc?'✓ Included in Bill':'Include in Bill',`edit('${k}','inc',${!r.inc})`,r.inc?'on':'')}</div>`:''}
    <label>Share of this bill<input type="number" value="${r.share}" onchange="edit('${k}','share',Math.max(0,Math.round(+this.value||0)))"></label>
    <div class="money">Payable ${rs(due(k))}</div><div class="row">${(k==='walkin'?['cash','upi']:['cash','upi','udhaar']).map(m=>btn(m==='upi'?'UPI':m[0].toUpperCase()+m.slice(1),`edit('${k}','mode','${m}')`,r.mode===m?'on':'')).join('')}</div>
    ${r.mode==='upi'&&due(k)>0?btn('Show QR',`qr(${due(k)})`,'go'):''}</div>`}).join('')}
  <div class="row">${btn('Cancel',"C=null;$('#modal').innerHTML=''")}${btn('Complete Settlement','settle()','go')}</div></div>`;
}
function qr(am){
  if(!db.cfg.upi)return alert('Add your UPI ID in Settings first');
  if(!window.QRCode)return alert('QR library not loaded. Connect to the internet once and reopen.');
  $('#picker').innerHTML=`<div class="sheet" style="text-align:center"><h1>Scan to pay ${rs(am)}</h1><div id="qr"></div><p>${esc(db.cfg.upi)}</p><p class="mute">Check your UPI app for the money before settling.</p>${btn('Close',"$('#picker').innerHTML=''")}</div>`;
  new QRCode($('#qr'),{text:`upi://pay?pa=${db.cfg.upi}&pn=${encodeURIComponent(db.cfg.club)}&am=${am.toFixed(2)}&cu=INR`,width:220,height:220});
}
const split=(sid,k,amount,prev,mode)=>db.session_splits.push({id:uid(),session_id:sid,player_id:player(k)?k:null,player_name:player(k)?.name||'Walk-in',amount_due:amount,previous_udhaar_added:prev,payment_mode:mode,status:mode==='udhaar'?'unpaid':'paid',created_at:now()});
function settle(){
  const t=table(C.t),sum=keys().reduce((s,k)=>s+row(k).share,0);
  if(sum!==C.total)return alert(`Shares add up to ${rs(sum)}, but the bill is ${rs(C.total)}.`);
  const id=uid();
  db.sessions.push({id,table_id:t.id,table_name:t.name,start_time:t.start_time,end_time:new Date(C.end).toISOString(),duration_minutes:mins(t,C.end),total_amount:C.total,created_at:now()});
  keys().forEach(k=>{const r=row(k),p=player(k),prev=r.inc?old(k):0;split(id,k,due(k),prev,r.mode);
    if(!p)return; if(r.mode==='udhaar')p.total_udhaar+=r.share; else p.total_udhaar=Math.max(0,p.total_udhaar-prev)});
  Object.assign(t,{status:'free',start_time:null,total_paused_ms:0,last_paused_at:null,frame_count:0,active_players:[]});
  C=null;$('#modal').innerHTML='';save();
}
function settleOpen(id){const p=player(id);
  $('#modal').innerHTML=`<div class="sheet"><h1>${esc(p.name)} owes ${rs(p.total_udhaar)}</h1><label>Amount received<input id="amt" type="number" value="${p.total_udhaar}"></label><div class="row">${btn('Show UPI QR',`qr(amt('${id}'))`)}</div><div class="row">${btn('Paid by Cash',`paid('${id}','cash')`,'go')}${btn('Paid by UPI',`paid('${id}','upi')`,'go')}</div>${btn('Cancel',"$('#modal').innerHTML=''")}</div>`}
const amt=id=>Math.min(player(id).total_udhaar,Math.max(0,Math.round(+$('#amt').value||0)));
function paid(id,m){const a=amt(id);if(!a)return;player(id).total_udhaar-=a;split(null,id,a,a,m);$('#modal').innerHTML='';save()}

/* Supabase sync: this device is the counter; local changes are pushed first */
const TABLES=['players','tables','sessions','session_splits'];
function connect(){const {url,key}=db.cfg;if(url&&key&&window.supabase){try{sb=supabase.createClient(url,key);sync()}catch(e){alert(e.message)}}}
async function login(){if(!sb)return alert('Enter the URL and key first, while online');const email=prompt('Email'),password=email&&prompt('Password');if(!password)return;
  const {error}=await sb.auth.signInWithPassword({email,password});if(error)return alert(error.message);await sync();alert('Signed in')}
let busy=false;
async function sync(){
  if(!sb||busy||!navigator.onLine)return;busy=true;
  try{
    if(!(await sb.auth.getSession()).data.session)return;
    if(!db.dirty){const got={};for(const n of TABLES){const {data,error}=await sb.from(n).select('*').order(n==='tables'?'id':'created_at',{ascending:false}).limit(1000);if(error)throw error;got[n]=data.reverse()}
      if(db.dirty)return;
      if(got.tables.length){Object.assign(db,got,{tables:got.tables.sort((a,b)=>a.id-b.id)});store();if(!C)render();return}}
    const snap=JSON.stringify(db);
    for(const n of TABLES)if(db[n].length){const {error}=await sb.from(n).upsert(db[n]);if(error)throw error}
    if(JSON.stringify(db)===snap){db.dirty=false;store()}else{clearTimeout(timer);timer=setTimeout(sync,800)}
  }catch(e){console.warn('Sync failed, will retry',e.message)}finally{busy=false}
}
setInterval(()=>db.tables.forEach(t=>{const c=$(`[data-clock="${t.id}"]`),b=$(`[data-bill="${t.id}"]`);if(c)c.textContent=clock(elapsed(t));if(b)b.textContent=rs(bill(t))}),1000);
setInterval(sync,30000);addEventListener('online',sync);
render();connect();
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
