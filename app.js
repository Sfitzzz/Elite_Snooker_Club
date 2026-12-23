/* Fill these in: every customer's phone uses them. Keep the quotes, remove the [brackets]. */
const DEFAULT_SUPABASE_URL='https://rbrtmeaheghiauquitox.supabase.co';
const DEFAULT_SUPABASE_KEY='sb_publishable_joiuywvRRLCiAYAr0i2gzw_Ayil_giz';
const DEFAULT_UPI_ID='6260203958@pthdfc';
const DEFAULT_CLUB_NAME='Elite Snooker Corner';
const filled=v=>v.startsWith('[')?'':v;
const KEY='snooker-v1', $=s=>document.querySelector(s), uid=()=>crypto.randomUUID(), now=()=>new Date().toISOString();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const rs=n=>'₹'+Math.round(n).toLocaleString('en-IN');
const DEF=[['Table 1',220,3.67],['Table 2',170,2.84],['Table 3',150,2.50],['Pool Table',100,1.67]];
const blank=(id)=>({id,name:DEF[id-1][0],status:'free',hourly_rate:DEF[id-1][1],per_minute_rate:DEF[id-1][2],start_time:null,total_paused_ms:0,last_paused_at:null,active_players:[],guest_name:null,guest_phone:null,pay_request:null});
let db=JSON.parse(localStorage.getItem(KEY)||'null')||{tables:[1,2,3,4].map(blank),players:[],sessions:[],session_splits:[],cfg:{club:'My Snooker Club',upi:'',min:15,url:'',key:''},dirty:false,v:2,td:[],sd:false};
if(db.v!==2){db.tables=[1,2,3,4].map(i=>{const o=db.tables.find(t=>t.id===i)||{},n=blank(i);for(const k of ['status','start_time','total_paused_ms','last_paused_at','active_players'])if(k in o)n[k]=o[k];return n});db.td=db.tables.filter(t=>t.status!=='free').map(t=>t.id);db.sd=true;db.v=2}
const defaults=()=>{if(!db.cfg.upi)db.cfg.upi=filled(DEFAULT_UPI_ID);if(!db.cfg.club||db.cfg.club==='My Snooker Club')db.cfg.club=filled(DEFAULT_CLUB_NAME)||'My Snooker Club'};
defaults();
let tab='tables', C=null, q='', sb=null, timer;

const store=()=>localStorage.setItem(KEY,JSON.stringify(db));
function save(){db.dirty=true;store();clearTimeout(timer);timer=setTimeout(sync,300);render()}
const touch=t=>{if(!db.td.includes(t.id))db.td.push(t.id)};
const player=id=>db.players.find(p=>p.id===id), table=id=>db.tables.find(t=>t.id===id);

/* Time is always derived from timestamps, so closing the app loses nothing */
const elapsed=(t,at=Date.now())=>t.start_time?Math.max(0,(t.status==='paused'?Date.parse(t.last_paused_at):at)-Date.parse(t.start_time)-t.total_paused_ms):0;
const mins=(t,at)=>Math.round(elapsed(t,at)/60000);
const bill=(t,at)=>Math.round(Math.max(db.cfg.min,mins(t,at))*t.per_minute_rate);
const clock=ms=>[ms/36e5,ms/6e4%60,ms/1e3%60].map(n=>String(Math.floor(n)).padStart(2,'0')).join(':');

/* Screens */
const btn=(label,js,cls='')=>`<button class="${cls}" onclick="${js}">${label}</button>`;
function card(t){
  const i=t.id, names=t.active_players.map(id=>esc(player(id)?.name)).join(', ')||esc(t.guest_name||'No players');
  let h=`<section class="card ${t.status}"><div class="row"><h2>${esc(t.name)}</h2><h3 style="text-align:right">${{free:'Free',running:'Running',paused:'Paused'}[t.status]}</h3></div><div class="mute">${rs(t.hourly_rate)}/hr, ₹${(+t.per_minute_rate).toFixed(2)}/min</div>`;
  if(t.status==='free') return h+`<div class="row">${btn('👤 '+names,`choose(${i})`)}</div>${btn('Start Table',`start(${i})`,'go')}</section>`;
  if(t.pay_request) h+=`<div class="row"><span class="due">${t.pay_request.method==='counter'?'Wants to pay Cash/Udhaar at counter':'Player finished, check payment'}</span></div>`;
  h+=`<div class="row"><div class="big" data-clock="${i}">${clock(elapsed(t))}</div><div class="money" data-bill="${i}">${rs(bill(t))}</div></div>`;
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
  const f=(label,v,js,type='text')=>`<label>${label}<input type="${type}" step="any" value="${esc(v)}" onchange="${js}"></label><br><br>`;
  const c=(label,k,type)=>f(label,db.cfg[k],`setCfg('${k}',this.value)`,type);
  return '<h1>Settings</h1>'+c('Club name','club')+c('Merchant UPI ID','upi')+c('Minimum billing minutes','min','number')
  +db.tables.map(t=>`<div class="card">${f('Name',t.name,`setT(${t.id},'name',this.value)`)}${f('Rate ₹/hr',t.hourly_rate,`setT(${t.id},'hourly_rate',this.value)`,'number')}${f('Rate ₹/min (used for billing)',t.per_minute_rate,`setT(${t.id},'per_minute_rate',this.value)`,'number')}</div>`).join('')
  +`<h2>Table QR Codes</h2><div id="qrs">${db.tables.map(t=>`<div class="card qrc" style="text-align:center"><canvas id="q${t.id}" style="max-width:100%"></canvas>${btn('Download',`download(${t.id})`)}</div>`).join('')}</div>`+btn('Print all QR codes','print()','go')
  +'<h2>Cloud sync</h2>'+(filled(DEFAULT_SUPABASE_URL)?'':c('Supabase project URL','url')+c('Supabase publishable (anon) key','key'))+btn('Sign in to sync','login()','on');
}
function drawQRs(){if(!window.QRCode)return;db.tables.forEach(t=>{const d=document.createElement('div');new QRCode(d,{text:location.origin+location.pathname+'?table='+t.id,width:440,height:440});
  const c=$('#q'+t.id),x=c.getContext('2d');c.width=520;c.height=600;x.fillStyle='#fff';x.fillRect(0,0,520,600);x.drawImage(d.querySelector('canvas'),40,40);x.fillStyle='#000';x.textAlign='center';x.font='bold 36px sans-serif';x.fillText(t.name,260,530);x.font='24px sans-serif';x.fillText('Scan to start playing',260,570)})}
function download(i){const a=document.createElement('a');a.download=`table-${i}-qr.png`;a.href=$('#q'+i).toDataURL();a.click()}
function setT(i,k,v){const t=table(i);t[k]=k==='name'?v.trim():Math.max(0,+v||0);touch(t);save()}
function render(){
  $('#app').innerHTML=tab==='tables'?db.tables.map(card).join(''):{khata,history,settings}[tab]();
  if(tab==='khata')filter();
  if(tab==='settings')drawQRs();
  $('#nav').innerHTML=[['tables','Tables'],['khata','Udhaar'],['history','History'],['settings','Settings']].map(([k,l])=>btn(l,`tab='${k}';render()`,tab===k?'on':'')).join('');
}
function setCfg(k,v){db.cfg[k]=k==='min'?Math.max(0,+v||0):v.trim();if(k==='url'||k==='key'){sb=null;store();connect()}else{db.sd=true;save()}}

/* Table actions */
const reset={total_paused_ms:0,last_paused_at:null,guest_name:null,guest_phone:null,pay_request:null,session_token:null};
function start(i){const t=table(i);Object.assign(t,reset,{status:'running',start_time:now()});touch(t);save()}
function pause(i){const t=table(i);if(t.status==='running'){t.status='paused';t.last_paused_at=now()}else{t.total_paused_ms+=Date.now()-Date.parse(t.last_paused_at);Object.assign(t,{status:'running',last_paused_at:null,pay_request:null})}touch(t);save()}

/* Player picker */
let pickList, pickDone;
function pick(list,done){pickList=list;pickDone=done;
  $('#picker').innerHTML=`<div class="sheet"><h2>Players (max 4)</h2><input placeholder="Search" oninput="plist(this.value)"><div id="plist"></div><h3>New player</h3><input id="pn" placeholder="Name"><div class="row"><input id="pp" type="tel" placeholder="Phone"></div>${btn('Add player','addPlayer()')}<div class="row">${btn('Done',"$('#picker').innerHTML=''",'go')}</div></div>`;plist('')}
function plist(s){$('#plist').innerHTML=db.players.filter(p=>(p.name+p.phone).toLowerCase().includes(s.toLowerCase())).map(p=>`<div class="row">${btn(esc(p.name)+' '+esc(p.phone),`toggle('${p.id}')`,pickList.includes(p.id)?'on':'')}</div>`).join('')}
function toggle(id){const i=pickList.indexOf(id);if(i>=0)pickList.splice(i,1);else if(pickList.length<4)pickList.push(id);else return alert('Maximum 4 players');plist('');pickDone()}
function addPlayer(){const name=$('#pn').value.trim(),phone=$('#pp').value.trim();if(!name)return alert('Enter a name');if(pickList.length>=4)return alert('Maximum 4 players');
  const p={id:uid(),name,phone,total_udhaar:0,created_at:now()};db.players.push(p);pickList.push(p.id);$('#pn').value=$('#pp').value='';plist('');pickDone()}
const choose=i=>pick(table(i).active_players,()=>{touch(table(i));save()});

/* Checkout */
function checkout(i){const t=table(i),end=Date.now();
  if(!t.active_players.length&&t.guest_name){let p=db.players.find(p=>t.guest_phone&&p.phone===t.guest_phone);if(!p){p={id:uid(),name:t.guest_name,phone:t.guest_phone||'',total_udhaar:0,created_at:now()};db.players.push(p)}t.active_players=[p.id];touch(t);save()}C={t:i,end,total:bill(t,end),ids:[...t.active_players],rows:{}};equal()}
const keys=()=>C.ids.length?C.ids:['walkin'];
const row=k=>C.rows[k]||(C.rows[k]={share:0,inc:false,mode:'cash'});
const old=k=>player(k)?.total_udhaar||0;
const due=k=>row(k).share+(row(k).inc?old(k):0);
function equal(){const k=keys(),base=Math.floor(C.total/k.length);k.forEach((id,n)=>row(id).share=base+(n<C.total%k.length?1:0));draw()}
function loser(id){keys().forEach(k=>row(k).share=k===id?C.total:0);C.loser=false;draw()}
function edit(k,f,v){row(k)[f]=v;draw()}
function draw(){
  const t=table(C.t);
  $('#modal').innerHTML=`<div class="sheet"><h1>${esc(t.name)}: ${rs(C.total)}</h1><p>${clock(elapsed(t,C.end))} played</p>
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
  Object.assign(t,reset,{status:'free',start_time:null,active_players:[]});touch(t);
  C=null;$('#modal').innerHTML='';save();
}
function settleOpen(id){const p=player(id);
  $('#modal').innerHTML=`<div class="sheet"><h1>${esc(p.name)} owes ${rs(p.total_udhaar)}</h1><label>Amount received<input id="amt" type="number" value="${p.total_udhaar}"></label><div class="row">${btn('Show UPI QR',`qr(amt('${id}'))`)}</div><div class="row">${btn('Paid by Cash',`paid('${id}','cash')`,'go')}${btn('Paid by UPI',`paid('${id}','upi')`,'go')}</div>${btn('Cancel',"$('#modal').innerHTML=''")}</div>`}
const amt=id=>Math.min(player(id).total_udhaar,Math.max(0,Math.round(+$('#amt').value||0)));
function paid(id,m){const a=amt(id);if(!a)return;player(id).total_udhaar-=a;split(null,id,a,a,m);$('#modal').innerHTML='';save()}

/* Supabase sync: only tables changed on this device are pushed, so QR starts are not overwritten */
const creds=()=>[filled(DEFAULT_SUPABASE_URL)||db.cfg.url,filled(DEFAULT_SUPABASE_KEY)||db.cfg.key];
let busy=false, live=null;
function connect(){const [u,k]=creds();if(u&&k&&window.supabase){try{sb=supabase.createClient(u,k);sync()}catch(e){alert(e.message)}}}
async function login(){if(!sb)return alert('Enter the URL and key first, while online');const email=prompt('Email'),password=email&&prompt('Password');if(!password)return;
  const {error}=await sb.auth.signInWithPassword({email,password});if(error)return alert(error.message);await sync();alert('Signed in')}
const must=async r=>{const {data,error}=await r;if(error)throw error;return data};
async function sync(){
  if(!sb||busy||!navigator.onLine)return;busy=true;
  try{
    if(!(await sb.auth.getSession()).data.session)return;
    live=live||sb.channel('t').on('postgres_changes',{event:'*',schema:'public',table:'tables'},()=>sync()).subscribe();
    if(db.dirty){
      const snap=JSON.stringify(db);
      if(db.players.length)await must(sb.from('players').upsert(db.players));
      const rows=db.tables.filter(t=>db.td.includes(t.id));if(rows.length)await must(sb.from('tables').upsert(rows));
      for(const n of ['sessions','session_splits'])if(db[n].length)await must(sb.from(n).upsert(db[n]));
      if(db.sd)await must(sb.from('settings').upsert({id:1,club:db.cfg.club,upi:db.cfg.upi,min:db.cfg.min}));
      if(JSON.stringify(db)!==snap){clearTimeout(timer);timer=setTimeout(sync,300);return}
      db.dirty=db.sd=false;db.td=[];store();
    }
    const got={};for(const n of ['players','tables','sessions','session_splits','settings'])got[n]=await must(sb.from(n).select('*').order(n==='tables'||n==='settings'?'id':'created_at',{ascending:false}).limit(1000));
    if(db.dirty)return;
    const before=JSON.stringify(db),asked=db.tables.filter(t=>t.pay_request).length;
    for(const n of ['players','sessions','session_splits'])db[n]=got[n].reverse();
    if(got.tables.length)db.tables=got.tables.reverse();
    if(got.settings[0]){const {club,upi,min}=got.settings[0];Object.assign(db.cfg,{club,upi,min});defaults()}
    if(JSON.stringify(db)!==before){store();if(db.tables.filter(t=>t.pay_request).length>asked)navigator.vibrate?.(400);if(!C&&tab==='tables')render()}
  }catch(e){console.warn('Sync failed, will retry',e.message)}finally{busy=false}
}

/* Player mode (?table=1..4). The server releases session details only to the phone holding the token. */
async function playerMode(id){
  document.body.classList.add('player');
  const [u,k]=creds(),say=m=>$('#app').innerHTML=`<p>${m}</p>`;
  if(!u||!k||!window.supabase)return say('Online play is not set up. Please ask at the counter.');
  const api=supabase.createClient(u,k,{auth:{persistSession:false,storageKey:'guest'}}), slot='table_session_'+id;
  let token='';try{token=localStorage.getItem(slot)||''}catch(e){}
  let t,cfg={min:15},shown,people=1,qrAm;
  const total=()=>Math.round(Math.max(cfg.min,mins(t))*t.per_minute_rate), share=()=>Math.ceil(total()/people);
  const call=async(fn,args)=>{const {error}=await api.rpc(fn,{p_table:id,p_token:token,...args});if(error)alert(error.message);await load()};
  window.go=()=>{const n=$('#gn').value.trim();if(!n)return alert('Enter your name');
    const phone=$('#gp').value.trim();token=crypto.randomUUID();
    try{localStorage.setItem(slot,token)}catch(e){alert('This browser cannot save your session. Keep this page open.')}
    call('start_session',{p_name:n,p_phone:phone})};
  window.finish=method=>{if(t.pay_request||confirm('This stops the timer. Continue?'))call('finish_session',{p_method:method})};
  window.refresh=()=>load();
  window.split=n=>{people=n;shown='';paint()};
  function money(){
    const am=share();$('#sh').textContent=rs(am);
    if(am===qrAm&&$('#qr').innerHTML)return;qrAm=am;
    $('#qr').innerHTML='';$('#upi').hidden=$('#qr').hidden=!(cfg.upi&&am>0);
    if(!cfg.upi)return $('#noupi').textContent='Ask the counter for the UPI QR.';
    if(am<=0)return;
    const link=`upi://pay?pa=${cfg.upi}&pn=${encodeURIComponent(cfg.club)}&am=${am}&cu=INR`;
    $('#upi').href=link;if(window.QRCode)new QRCode($('#qr'),{text:link,width:220,height:220});
  }
  function paint(){
    shown=JSON.stringify([t,cfg]);
    let h=`<h1>${esc(t.name)}</h1><p class="mute">${rs(t.hourly_rate)}/hr, ₹${(+t.per_minute_rate).toFixed(2)}/min</p><section class="card ${t.status}">`;
    if(t.status==='free')h+=`<h2>Free</h2><input id="gn" placeholder="Your name" maxlength="40"><div class="row"><input id="gp" type="tel" placeholder="Phone (optional)" maxlength="15"></div>${btn('Start Playing','go()','go')}`;
    else if(!t.mine)h+=`<h2>Table Occupied</h2><p>Currently in Play</p>${btn('Check Again / Refresh','refresh()','on')}`;
    else h+=`<h2>${t.pay_request?'Finish & Pay':t.status==='paused'?'Paused':'Running'}</h2><div class="big" id="pc">${clock(elapsed(t))}</div><p><span id="pm">${mins(t)}</span> min</p><div class="money" id="pb">${rs(total())}</div>
      <h3>Split between (players)</h3><div class="row">${[1,2,3,4].map(n=>btn(n,`split(${n})`,n===people?'on':'')).join('')}</div>
      <p>Per-player share</p><div class="money" id="sh"></div><div id="qr"></div><p id="noupi"></p><a class="btn" id="upi">Pay this share in UPI app</a>
      ${t.pay_request?'':`<div class="row">${btn('Finish & Pay',"finish('pending')",'stop')}</div><p class="mute">The amount keeps changing until you finish.</p>`}
      <div class="row">${btn(t.pay_request?.method==='counter'?'Counter notified':'Pay Cash / Udhaar at Counter',"finish('counter')",'go')}</div>`;
    $('#app').innerHTML=h+'</section>';if(t.status!=='free'&&t.mine)money();
  }
  async function load(){
    const [a,b]=await Promise.all([api.rpc('table_view',{p_table:id,p_token:token}),api.from('settings').select('*').eq('id',1).maybeSingle()]);
    if(a.error||!a.data){if(!t)say('Could not load this table. Check your internet or ask at the counter.');return}
    t=a.data;const c=b.data||{};
    cfg={min:c.min??15,upi:filled(DEFAULT_UPI_ID)||c.upi||'',club:filled(DEFAULT_CLUB_NAME)||c.club||'Snooker Club'};
    if(JSON.stringify([t,cfg])!==shown)paint();
  }
  setInterval(()=>{if(t&&t.mine&&t.status!=='free'){$('#pc').textContent=clock(elapsed(t));$('#pm').textContent=mins(t);$('#pb').textContent=rs(total());money()}},1000);
  setInterval(load,4000);await load();
}

const scanned=+new URLSearchParams(location.search).get('table');
if([1,2,3,4].includes(scanned))playerMode(scanned);
else{
  setInterval(()=>db.tables.forEach(t=>{const c=$(`[data-clock="${t.id}"]`),b=$(`[data-bill="${t.id}"]`);if(c)c.textContent=clock(elapsed(t));if(b)b.textContent=rs(bill(t))}),1000);
  setInterval(sync,8000);addEventListener('online',sync);
  store();render();connect();
  if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
}
