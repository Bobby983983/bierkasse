// Push-Logik (ueberschreibt die Version in index.html)
function plog(msg){try{fetch(API,{method:'POST',body:JSON.stringify({fn:'log',args:[S.name||'?',msg]})}).catch(()=>{})}catch(e){}}
function withTimeout(p,ms,msg){return Promise.race([p,new Promise((_,rej)=>setTimeout(()=>rej(new Error(msg)),ms))])}
async function getReg(){
  let reg=await withTimeout(navigator.serviceWorker.getRegistration(),5000,'Service Worker antwortet nicht');
  if(!reg) reg=await withTimeout(navigator.serviceWorker.register('sw.js'),8000,'Service Worker lässt sich nicht starten');
  if(reg.active) return reg;
  return await withTimeout(navigator.serviceWorker.ready,8000,'Hintergrund-Dienst startet nicht – App schließen und neu öffnen');
}
async function updatePushUI(){
  const btn=$('pushBtn'),txt=$('pushTxt');
  if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window)){
    btn.classList.add('hide');txt.textContent=isIOS&&!isStandalone()?'Auf dem iPhone geht die Erinnerung nur, wenn die App auf dem Home-Bildschirm liegt (siehe oben).':'Dein Browser unterstützt keine Push-Nachrichten.';return}
  let sub=null;try{const reg=await getReg();sub=await withTimeout(reg.pushManager.getSubscription(),5000,'');}catch(e){}
  btn.disabled=false;btn.classList.remove('hide');
  $('pushCard').classList.toggle('hide',!!(sub&&Notification.permission==='granted'&&!S.pushJustOn));
  if(sub&&Notification.permission==='granted'){btn.classList.add('hide');txt.textContent='Erinnerung ist aktiv ✔︎';
    if(get('bk_sub_for')!==S.name){call('subscribe',S.name,S.token,sub.toJSON()).then(()=>store('bk_sub_for',S.name))}}
  else if(Notification.permission==='denied'){btn.textContent='Erneut prüfen';btn.className='btn ghost';btn.onclick=enablePush;txt.textContent='Benachrichtigungen sind blockiert – lange aufs App-Icon drücken → App-Info → Benachrichtigungen erlauben.'}
  else{btn.textContent='Erinnerung aktivieren';btn.className='btn';btn.onclick=enablePush;txt.textContent='Damit du nach dem Training ans Eintragen erinnert wirst.'}
}
async function enablePush(){
  const btn=$('pushBtn'),txt=$('pushTxt');
  const step=t=>{txt.textContent=t;plog(t)};
  const fail=m=>{plog('FEHLER: '+m);btn.disabled=false;btn.textContent='Erneut versuchen';btn.className='btn';txt.innerHTML='<span style="color:var(--red)">⚠️ '+esc(m)+'</span>';toast('⚠️ '+m)};
  btn.disabled=true;btn.textContent='⏳ Wird aktiviert …';
  plog('Start | perm='+(window.Notification?Notification.permission:'-')+' | standalone='+isStandalone()+' | '+navigator.userAgent);
  try{
    if(!('Notification' in window)||!('PushManager' in window)) return fail(isIOS?'Auf dem iPhone zuerst zum Home-Bildschirm hinzufügen und von dort öffnen.':'Dieser Browser kann keine Push-Nachrichten. Bitte in Chrome öffnen.');
    let p=Notification.permission;
    if(p!=='granted'){step('Schritt 1/4: Erlaubnis anfragen – bitte „Zulassen“ tippen …');p=await withTimeout(Notification.requestPermission(),15000,'Es kam keine Erlaubnis-Abfrage. Lange aufs App-Icon drücken → App-Info → Benachrichtigungen erlauben, dann nochmal tippen.');}
    if(p!=='granted') return fail(p==='denied'?'Benachrichtigungen sind blockiert – lange aufs App-Icon → App-Info → Benachrichtigungen erlauben.':'Erlaubnis nicht erteilt.');
    step('Schritt 2/4: Hintergrund-Dienst starten …');
    const reg=await getReg();
    step('Schritt 3/4: Beim Push-Dienst anmelden …');
    let sub=await withTimeout(reg.pushManager.getSubscription(),5000,'Push-Dienst antwortet nicht');
    if(!sub) sub=await withTimeout(reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64ToU8(S.st.vapid)}),15000,'Push-Anmeldung hängt (Google-Push-Dienst antwortet nicht)');
    step('Schritt 4/4: Speichern …');
    await call('subscribe',S.name,S.token,sub.toJSON()); store('bk_sub_for',S.name);
    plog('OK '+sub.endpoint.slice(0,40));
    S.pushJustOn=true; await updatePushUI(); setTimeout(()=>{S.pushJustOn=false;$('pushCard').classList.add('hide')},8000);
    txt.innerHTML='<b style="color:var(--green)">✔︎ Erinnerung ist aktiv!</b> Zum Test kommt gleich eine Nachricht.';
    toast('Erinnerung aktiv 🔔');
    call('testPush',S.name,S.token).catch(()=>{});
  }catch(e){fail(e.message||String(e)||'Push nicht möglich')}
}

// ---------- Auth fuer Push-Texte (Service Worker liest sie) ----------
async function saveAuth(){try{const c=await caches.open('bk-auth');await c.put('auth',new Response(JSON.stringify({name:S.name,token:S.token,api:API})))}catch(e){}}
async function clearAuth(){try{await caches.delete('bk-auth')}catch(e){}}
const _origLogout=logout; logout=function(){clearAuth();_origLogout()};

// ---------- Start/Refresh mit Nachrichten + PayPal-Rueckfrage ----------
async function refresh(){
  const st=await call('state',S.name,S.token); S.st=st; S.admin=st.admin; saveAuth();
  $('nAdmin').classList.toggle('hide',!st.admin);
  if(st.open.length){ showAsk(); } else { $('vAsk').classList.add('hide'); $('nav').classList.remove('hide'); show(S.view); }
  if(st.admin && st.adminPending>0 && !S.pendShown){ S.pendShown=1; show('admin'); }
  if(st.notices && st.notices.length) showNotices(st.notices);
}
function showNotices(n){
  openModal('<h3>📬 Neuigkeiten</h3>'+n.map(t=>'<div class="note" style="margin:8px 0">'+esc(t)+'</div>').join('')+'<button class="btn" style="margin-top:6px" onclick="closeModal()">OK</button>');
}

// ---------- PayPal: Betrag waehlen -> PayPal -> Rueckfrage ----------
function openPayPal(){
  const k=S.st.me.konto, open=k<0?Math.round(-k*100)/100:0;
  openModal('<h3>💙 Mit PayPal an John</h3><div class="sub" style="margin-bottom:12px">Was willst du zahlen?</div>'
    +(open?'<button class="btn" style="margin-bottom:10px" id="ppOpen">Meine Striche: '+eur(open)+'</button>':'')
    +'<div class="row" id="ppQuick"></div><div class="row" style="margin-top:10px"><input id="ppAmt" inputmode="decimal" placeholder="Anderer Betrag €"><button class="btn ghost" id="ppGo">Weiter</button></div>'
    +'<button class="btn ghost" style="margin-top:12px" onclick="closeModal()">Abbrechen</button>');
  if(open) $('ppOpen').onclick=()=>goPayPal(open);
  [10,20,30].forEach(a=>{const b=document.createElement('button');b.className='btn ghost';b.textContent=a+' €';b.onclick=()=>goPayPal(a);$('ppQuick').appendChild(b)});
  $('ppGo').onclick=()=>goPayPal($('ppAmt').value);
}
function goPayPal(v){
  const a=Number(String(v).replace(',','.')); if(!(a>0)) return toast('Betrag eingeben');
  closeModal();
  call('reportPayment',S.name,S.token,String(a),'paypal').then(st=>{S.st=st;renderMe()}).catch(()=>{});
  const url=PAYPAL+'/'+a.toFixed(2)+'EUR'; const w=window.open(url,'_blank'); if(!w) setTimeout(()=>location.href=url,1500);
  toast('John bekommt Bescheid und bestätigt, sobald es da ist ✅');
}
function checkPayPalReturn(){ store('bk_pp',null); return false; }

// ---------- Bierwart: tatsaechlichen Betrag bestaetigen ----------
const _origRenderAdmin=renderAdmin;
async function confirmPay(x,amount){renderAdmin(await call('confirmPayment',S.name,S.token,x.id,true,amount));toast('Bestätigt ✅ '+x.name+' bekommt Bescheid')}
async function rejectPay(x){if(!confirm(x.name+': '+eur(x.betrag)+' nicht erhalten? '+x.name+' bekommt Bescheid.'))return;renderAdmin(await call('confirmPayment',S.name,S.token,x.id,false));toast('Abgelehnt – '+x.name+' bekommt Bescheid')}
function otherAmount(x){
  openModal('<h3>'+esc(x.name)+' – anderer Betrag</h3><div class="sub" style="margin-bottom:10px">Gemeldet: '+eur(x.betrag)+'. Wie viel ist wirklich angekommen?</div><input id="oaAmt" inputmode="decimal" placeholder="Betrag €"><div class="row" style="margin-top:12px"><button class="btn ghost" onclick="closeModal()">Abbrechen</button><button class="btn" id="oaOk">Bestätigen</button></div>');
  $('oaOk').onclick=()=>{const v=$('oaAmt').value;if(!(Number(String(v).replace(',','.'))>0))return toast('Betrag eingeben');closeModal();confirmPay(x,v)};
}
renderAdmin=function(a){
  _origRenderAdmin(a);
  [...$('aPend').children].forEach((d,i)=>{const x=a.pending[i]; if(!x) return;
    d.style.flexDirection='column';d.style.alignItems='stretch';
    d.innerHTML='<div><b>'+esc(x.name)+'</b> meldet <b>'+eur(x.betrag)+'</b><div class="sub">'+dayLbl(x.date)+'</div></div>';
    const r=document.createElement('div');r.className='row';r.style.marginTop='8px';r.style.gap='8px';
    const b1=document.createElement('button');b1.className='btn';b1.style.padding='10px 6px';b1.style.fontSize='14px';b1.textContent='✔︎ '+eur(x.betrag)+' erhalten';b1.onclick=()=>confirmPay(x,x.betrag);
    const b2=document.createElement('button');b2.className='btn ghost';b2.style.padding='10px 6px';b2.style.fontSize='14px';b2.textContent='Anderer Betrag';b2.onclick=()=>otherAmount(x);
    const b3=document.createElement('button');b3.className='btn red';b3.style.padding='10px 6px';b3.style.fontSize='14px';b3.textContent='✕ Nicht erhalten';b3.onclick=()=>rejectPay(x);
    r.append(b1,b2,b3);d.appendChild(r);
  });
};
if(S.token){saveAuth();setTimeout(()=>{if(S.st&&S.st.notices&&S.st.notices.length&&$('modal').classList.contains('hide'))showNotices(S.st.notices)},4000)}

// ---------- Pflicht: Erinnerung muss aktiv sein ----------
(function(){
  const g=document.createElement('div');g.id='pushGate';g.className='hide';
  g.style.cssText='position:fixed;inset:0;z-index:20;background:var(--bg,#0d1b2a);overflow:auto;padding:24px 16px';
  g.innerHTML='<div style="max-width:480px;margin:0 auto"><div style="text-align:center;font-size:52px">🔔🍺</div>'
    +'<h2 style="text-align:center;margin:8px 0">Einmal Erinnerung aktivieren</h2>'
    +'<div class="sub" style="text-align:center;margin-bottom:16px">Ohne Erinnerung vergisst jeder das Eintragen – und am Ende fehlen Flaschen. Dauert 10 Sekunden.</div>'
    +'<div id="gateSlot"></div>'
    +'<div style="text-align:center;margin-top:22px"><a href="#" id="gateSkip" class="sub" style="text-decoration:underline;opacity:.6">Klappt bei mir nicht – erstmal weiter</a></div></div>';
  document.body.appendChild(g);
  $('gateSkip').onclick=e=>{e.preventDefault();plog('Pflicht-Push übersprungen | perm='+(window.Notification?Notification.permission:'-')+' | standalone='+isStandalone());S.gateSkip=1;closeGate()};
})();
const _gateHome={};
function openGate(){
  ['installNote','pushCard'].forEach(id=>{const el=$(id);if(!_gateHome[id])_gateHome[id]={p:el.parentNode,n:el.nextSibling};$('gateSlot').appendChild(el)});
  $('pushCard').classList.remove('hide');
  try{updateInstallNote()}catch(e){}
  try{_updatePushUINoGate()}catch(e){}
  $('pushGate').classList.remove('hide');
}
function closeGate(){
  ['installNote','pushCard'].forEach(id=>{const h=_gateHome[id];if(h){h.p.insertBefore($(id),h.n);delete _gateHome[id]}});
  $('pushGate').classList.add('hide');
}
async function pushActive(){
  if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window)) return false;
  if(Notification.permission!=='granted') return false;
  try{const reg=await getReg();return !!(await withTimeout(reg.pushManager.getSubscription(),5000,''))}catch(e){return true}
}
async function checkGate(){
  if(!S.token||S.gateSkip) return;
  if(await pushActive()){ if(!$('pushGate').classList.contains('hide')) setTimeout(closeGate,2500); return; }
  openGate();
}
const _refreshNoGate=refresh;
refresh=async function(){const r=await _refreshNoGate.apply(this,arguments);checkGate();if(!S.openLogged){S.openLogged=1;plog('App geöffnet | homescreen='+(isStandalone()?'ja':'NEIN')+' | push='+(window.Notification?Notification.permission:'-')+' | '+(isIOS?'iPhone':'Android/sonst'))}return r};
const _updatePushUINoGate=updatePushUI;
updatePushUI=async function(){const r=await _updatePushUINoGate.apply(this,arguments);if(!$('pushGate').classList.contains('hide'))checkGate();return r};

// ---------- Team: nicht angemeldete Spieler ausgegraut + eingeklappt ----------
const _loadTeamOrig=loadTeam;
loadTeam=async function(){
  await _loadTeamOrig.apply(this,arguments);
  const r=S.team,L=$('tList');if(!r||!L)return;
  const rows=[...L.children],inact=[];let nr=0;
  r.players.forEach((p,i)=>{const d=rows[i];if(!d)return;const num=d.querySelector('.sub');
    if(p.active){if(num)num.textContent=++nr;}
    else{inact.push(d);d.style.opacity='.45';if(num)num.textContent='';const s=d.querySelectorAll('.sub')[1];if(s)s.textContent=s.textContent.replace(' · noch nicht angemeldet','');}});
  if(!inact.length)return;
  const det=document.createElement('details');det.style.cssText='margin-top:6px;border-top:1px solid var(--line);padding-top:10px';
  det.innerHTML='<summary style="cursor:pointer;color:var(--mut);font-size:14px;list-style:none">▸ Noch nicht angemeldet ('+inact.length+')</summary>';
  det.addEventListener('toggle',()=>{det.querySelector('summary').textContent=(det.open?'▾':'▸')+' Noch nicht angemeldet ('+inact.length+')'});
  inact.forEach(d=>det.appendChild(d));L.appendChild(det);
};
