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
