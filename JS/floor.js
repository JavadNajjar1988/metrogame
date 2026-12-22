
const recovery=document.body.hasAttribute('data-recovery');
const stamp=()=>localStorage.metroAccountChange||'';
let snap,online=false,busy=false,warning='',offset=0;
const clock=()=>Math.floor((Date.now()+offset)/1000);
const names={start:'شروع',pause:'توقف',resume:'ادامه',finish:'پایان',new:'بازی تازه'};
const fmt=n=>Number(n).toLocaleString('fa-IR');
const esc=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const root=document.createElement('div');
const ui=root.attachShadow({mode:'open'});
ui.innerHTML=`<style>
:host{font:14px Tahoma,sans-serif;direction:rtl}
button,input,select{font:inherit;padding:8px 12px;border:1px solid #c8d6db;border-radius:10px;background:white;color:#123445;max-width:100%}
button{cursor:pointer}button:hover{background:#e2f6ec}button:disabled{opacity:.55}
#status{position:fixed;bottom:12px;left:12px;z-index:1020;background:#154c40;color:white;box-shadow:0 2px 9px #0002}
#status.off{background:#903f12}
dialog{direction:rtl;color:#143442;background:#f3f6f7;border:0;border-radius:18px;padding:20px;width:min(880px,88vw);max-height:85dvh;overflow:auto}
dialog::backdrop{background:#061a28a8}
header,form,article{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
article{background:white;border:1px solid #dee5e9;border-radius:12px;margin:9px 0;padding:13px}
strong{margin-left:auto}p{line-height:1.9}output{font-variant-numeric:tabular-nums}small{color:#943e14}
</style><button id="status" hidden></button><dialog><header><strong>مدیریت میزها هنگام قطعی</strong><button id="sync">همگام‌سازی</button><button id="close">بازگشت</button></header>
<p id="info"></p><form><input name="table" placeholder="شماره میز" required maxlength="36" size="9"><select name="price" aria-label="دستگاه و تعرفه"></select><button>شروع بازی</button></form>
<div id="rows"></div><p>مبلغ تا پیش از همگام‌سازی تقریبی است. تسویه و ثبت پرداخت پس از اتصال انجام می‌شود. تا پایان ارسال، داده‌های مرورگر را پاک نکنید.</p></dialog>`;
document.body.append(root);
const $=q=>ui.querySelector(q),dialog=$('dialog'),status=$('#status');
const prefix=()=> 'floor8:'+snap.scope+':';
function queue(){
  return Object.keys(localStorage).filter(k=>k.startsWith(prefix())).map(k=>JSON.parse(localStorage[k]));
}
function project(row,batch){
  const r=structuredClone(row||{table:batch.table});
  for(const e of batch?.events||[]){
    if(e.kind==='new'){
      r.console=e.device;r.rate=e.rate;r.timer={clickTime:e.time};
    }else if(e.kind==='start'){
      r.timer=r.prepaid?{startTime:e.time,finishTime:e.time+Math.round(r.amount*3600/r.rate)}:{clickTime:e.time};
    }else if(e.kind==='pause') r.timer.pausedAt=e.time;
    else if(e.kind==='resume'){
      for(const k of ['startTime','finishTime','clickTime']) if(r.timer[k]) r.timer[k]+=e.time-r.timer.pausedAt;
      delete r.timer.pausedAt;
    }else r.finished=e.time;
  }
  return r;
}
let shown=[];
function tick(){
  ui.querySelectorAll('output').forEach((el,i)=>{
    const r=shown[i],t=r.timer;
    if(!t){el.textContent='رزرو';return;}
    const now=t.pausedAt||r.finished||clock();
    const sec=Math.max(0,r.prepaid?t.finishTime-now:now-t.clickTime);
    const cost=r.prepaid?Math.round((t.finishTime-t.startTime)*r.rate/3600):Math.round(Math.max(60,sec)*r.rate/3600);
    el.textContent=(r.finished?'پایان یافته':(t.pausedAt?'متوقف · ':'')+(r.prepaid?'مانده ':'')+[Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(x=>String(x).padStart(2,'0')).join(':'))+' · '+fmt(cost)+' تومان';
  });
}
function render(){
  if(!snap) return;
  const jobs=queue();
  status.hidden=false;status.className=online&&!jobs.length?'':'off';
  status.textContent=(online?'متصل':'قطع ارتباط')+' · '+(jobs.length?fmt(jobs.length)+' میز در صف':'میزها');
  $('#info').textContent=status.textContent+' · آخرین دریافت '+new Date(snap.at*1000).toLocaleTimeString('fa-IR')+' '+warning;
  $('#sync').disabled=busy;
  const prices=$('select'),value=prices.value;
  prices.replaceChildren();
  for(const c of snap.consoles) for(const [price,rate] of Object.entries(c.rates)){
    const count=['one','two','three','four'].indexOf(price.split('_')[0])+1;
    prices.add(new Option((c.title||c.name)+' · '+fmt(count)+' نفر · '+fmt(rate),JSON.stringify({device:c.name,price,rate})));
  }
  if([...prices.options].some(o=>o.value===value)) prices.value=value;
  $('form').hidden=!prices.length;
  $('form').style.display=prices.length?'flex':'none';
  const map=new Map(snap.rows.map(r=>[r.table,r]));
  for(const job of jobs) map.set(job.table,project(job.base,job));
  shown=[...map.values()];
  $('#rows').innerHTML=shown.map((r,i)=>{
    const job=jobs.find(j=>j.table===r.table);
    const actions=r.finished||job?.locked?[]:!r.timer?['start']:[r.timer.pausedAt?'resume':'pause','finish'];
    const current=snap.rows.find(x=>x.table===r.table);
    return `<article><strong>میز ${esc(r.table)} · ${esc(r.console)}</strong><output></output>
      ${actions.map(a=>`<button data-index="${i}" data-kind="${a}">${names[a]}</button>`).join('')}
      ${job?'<small>'+fmt(job.events.length)+' عملیات در صف</small>':''}
      ${job?.error?`<details><summary>${esc(job.error)} · بررسی اختلاف</summary>
      <p>وضعیت سرور · ${current?esc(current.console)+' '+(!current.timer?'رزرو':current.timer.pausedAt?'متوقف':'در حال بازی'):snap.blocked.includes(r.table)?'در انتظار تسویه':'آزاد'}</p>
      ${job.events.map(e=>names[e.kind]+' '+new Date(e.time*1000).toLocaleTimeString('fa-IR')).join('، ')}
      <button data-index="${i}" data-kind="export">ذخیره گزارش</button><button data-index="${i}" data-kind="discard">پذیرش وضعیت سرور</button></details>`:''}</article>`;
  }).join('')||'<p>میز فعالی وجود ندارد.</p>';
  tick();
}
function add(table,event){
  if(!snap) return;
  if(busy) return alert('همگام‌سازی در جریان است. دوباره تلاش کنید.');
  const key=prefix()+table;
  const old=JSON.parse(localStorage.getItem(key));
  const row=snap.rows.find(r=>r.table===table);
  if(event.kind==='export' && old){
    const link=document.createElement('a');
    link.download='table-'+table+'.txt';
    const log=['میز '+table,old.error,...old.events.map(e=>names[e.kind]+' · '+new Date(e.time*1000).toLocaleString('fa-IR'))];
    link.href=URL.createObjectURL(new Blob([log.join('\n')],{type:'text/plain;charset=utf-8'}));
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    return;
  }
  if(event.kind==='discard'){
    if(old?.error && confirm('پس از بررسی، عملیات محلی این میز کنار گذاشته شود؟')) localStorage.removeItem(key);
    render();return;
  }
  if(old?.locked||old?.events.length>=200||clock()-(old?.at||snap.at)>86400) return alert('ابتدا همگام‌سازی کنید.');
  if(event.kind==='new'&&(old||row||snap.blocked.includes(table))) return alert('این میز آزاد نیست.');
  const job=old||{table,base:row,scope:snap.scope,proof:snap.proofs[table]||snap.empty,at:snap.at,id:crypto.randomUUID(),events:[]};
  const time=clock();
  if(time<(job.events.at(-1)?.time||job.at)) return alert('ساعت دستگاه را بررسی کنید.');
  if(event.kind==='pause' && project(job.base,job).timer.finishTime<=time) return alert('زمان بازی تمام شده است.');
  if(event.kind==='finish'&&!confirm('پایان بازی این میز ثبت شود؟')) return;
  job.events.push({...event,time});
  try{localStorage.setItem(key,JSON.stringify(job));}catch{return alert('فضای ذخیره‌سازی کافی نیست. عملیات ثبت نشد.');}
  render();
  if(online) setTimeout(sync,0);
}
$('form').onsubmit=e=>{
  e.preventDefault();
  const table=e.target.elements.table.value.trim().replace(/[۰-۹]/g,x=>String(x.charCodeAt(0)-1776));
  if(!/^[\p{L}0-9 _-]{1,36}$/u.test(table)||Object.hasOwn(Object.prototype,table)) return alert('شماره میز معتبر نیست.');
  add(table,{kind:'new',...JSON.parse($('select').value)});
};
$('#rows').onclick=e=>{const {kind,index}=e.target.dataset;if(kind)add(shown[index].table,{kind});};
status.onclick=()=>{render();dialog.showModal();};
$('#close').onclick=()=>{if(online&&!queue().length)location.reload();else dialog.close();};
$('#sync').onclick=()=>sync();
async function refresh(){
  const res=await fetch('/floor.json',{cache:'no-store',signal:AbortSignal.timeout(6000)});
  if(!res.ok){
    if([401,403].includes(res.status)){
      sessionStorage.removeItem('floor8');
      if(snap) location.replace('/login');
    }
    throw Error();
  }
  const next=await res.json();
  if(snap && next.scope!==snap.scope){sessionStorage.removeItem('floor8');location.reload();throw Error();}
  snap=next;offset=next.at*1000-Date.now();
  sessionStorage.floor8=JSON.stringify({snap,offset,stamp:stamp()});
  online=true;
}
async function sync(){
  if(snap && navigator.locks) return navigator.locks.request('floor8-'+snap.scope,sendQueue);
  return sendQueue();
}
async function sendQueue(){
  if(busy) return;
  busy=true;warning='';
  try{
    const initial=!snap;
    await refresh();
    if(initial && navigator.locks && queue().length){setTimeout(sync,0);return;}
    for(const job of queue()){
      if(job.error) continue;
      const key=prefix()+job.table;
      if(JSON.stringify(job)!==localStorage.getItem(key)) continue;
      job.locked=true;
      localStorage[key]=JSON.stringify(job);
      const {locked,error,base,...batch}=job;
      const res=await fetch('/offline-sync.php',{method:'POST',body:new URLSearchParams({batch:JSON.stringify(batch)}),signal:AbortSignal.timeout(8000)});
      const result=await res.json();
      if(res.ok&&(result.synced||result.duplicate)){
        await refresh();
        if(JSON.stringify(job)===localStorage.getItem(key)) localStorage.removeItem(key);
      }else if([409,400].includes(res.status)){
        job.error=result.error||'تداخل';localStorage[key]=JSON.stringify(job);
      }else throw Error();
    }
  }catch{online=false;warning='ارتباط با سرور برقرار نشد.';}
  finally{
    busy=false;render();
    if(snap&&(!online||queue().length||recovery)&&!dialog.open)dialog.showModal();
  }
}
try{
  const saved=JSON.parse(sessionStorage.floor8||'null');
  if(saved&&saved.stamp===stamp()){snap=saved.snap;offset=saved.offset;}
  if('serviceWorker' in navigator&&!recovery) navigator.serviceWorker.register('/floor-worker.js').catch(()=>{});
  window.addEventListener('offline',()=>{online=false;render();if(snap&&!dialog.open)dialog.showModal();});
  window.addEventListener('online',sync);
  window.addEventListener('storage',e=>{if(e.key==='metroAccountChange'){sessionStorage.removeItem('floor8');location.reload();}else if(snap&&e.key?.startsWith(prefix()))render();});
  setInterval(tick,1000);
  setInterval(()=>{if(!document.hidden&&navigator.onLine)sync();},15000);
  window.addEventListener('floor-change',()=>setTimeout(sync,50));
  if(navigator.onLine && !recovery) window.addEventListener('pageshow',()=>{if(!busy) sync();});
  sync();
}catch{status.hidden=false;status.textContent='ذخیره آفلاین در دسترس نیست';}
