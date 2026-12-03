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
  if(sub&&Notification.permission==='granted'){btn.textContent='Erinnerung ist aktiv ✔︎ (Test senden)';btn.className='btn ghost';btn.onclick=()=>call('testPush',S.name,S.token).then(()=>toast('Test-Push verschickt'));txt.textContent='Du bekommst Di & Do um '+(S.st&&S.st.pushTime||'22:00')+' Uhr eine Nachricht, falls du noch nichts eingetragen hast.';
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
    await updatePushUI();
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
  if(!checkPayPalReturn() && st.notices && st.notices.length) showNotices(st.notices);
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
  store('bk_pp',JSON.stringify({a:a,t:Date.now()})); closeModal();
  const url=PAYPAL+'/'+a.toFixed(2)+'EUR'; const w=window.open(url,'_blank'); if(!w) location.href=url;
}
function checkPayPalReturn(){
  let pp=null; try{pp=JSON.parse(get('bk_pp')||'null')}catch(e){}
  if(!pp||!S.st) return false;
  if(Date.now()-pp.t>3*86400000){store('bk_pp',null);return false}
  if(!$('modal').classList.contains('hide') && $('ppYes')) return true;
  openModal('<h3>💙 Wie viel hast du an John überwiesen?</h3><div class="sub" style="margin-bottom:12px">Bleibt offen, bis John es in PayPal sieht und bestätigt – dann bekommst du Bescheid.</div>'
    +'<button class="btn" id="ppYes">'+eur(pp.a)+' überwiesen</button><div class="row" id="ppQ2" style="margin-top:10px"></div>'
    +'<div class="row" style="margin-top:10px"><input id="ppReal" inputmode="decimal" placeholder="Anderer Betrag €"><button class="btn ghost" id="ppOther">Melden</button></div>'
    +'<button class="btn red" style="margin-top:12px" id="ppNo">Abgebrochen – nichts gezahlt</button>');
  const send=async v=>{const a=Number(String(v).replace(',','.')); if(!(a>0)) return toast('Betrag eingeben');
    store('bk_pp',null); closeModal(); S.st=await call('reportPayment',S.name,S.token,String(a)); renderMe();
    toast('Gemeldet ✅ John bestätigt, sobald es angekommen ist')};
  $('ppYes').onclick=()=>send(pp.a);
  [10,20,30].filter(x=>x!==pp.a).forEach(x=>{const b=document.createElement('button');b.className='btn ghost';b.textContent=x+' €';b.onclick=()=>send(x);$('ppQ2').appendChild(b)});
  $('ppOther').onclick=()=>send($('ppReal').value);
  $('ppNo').onclick=()=>{store('bk_pp',null);closeModal();toast('Ok, nichts gemeldet')};
  return true;
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible') setTimeout(checkPayPalReturn,300)});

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
if(S.token){saveAuth();setTimeout(()=>{if(S.st&&S.st.notices&&S.st.notices.length&&$('modal').classList.contains('hide'))showNotices(S.st.notices);checkPayPalReturn()},4000)}
