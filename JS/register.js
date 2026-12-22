import {downloadBook} from './workbook.mjs';
const el=id=>document.getElementById(id);
const fa=n=>typeof n==='number'?n.toLocaleString('fa-IR'):n??'';
const calendar=new Intl.DateTimeFormat('fa-IR-u-nu-latn',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit'});
const stamp=t=>new Date(t).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'});
const labels={open:'افتتاح',close:'بستن',sale:'فروش',expense:'هزینه',refund:'برگشت وجه',void:'ابطال',debt:'نسیه',collection:'وصول بدهی',deposit:'شارژ حساب',withdraw:'برداشت اعتبار'};
function add(root,tag,value=''){
  const node=document.createElement(tag);node.textContent=fa(value);root.append(node);return node;
}
function table(id,rows){
  const root=el(id);root.replaceChildren();
  return rows.map((row,i)=>{
    const tr=add(root,'tr');
    for(const value of row) add(tr,i?'td':'th',value);
    return tr;
  });
}
function error(e){el('notice').textContent=e.message;el('notice').scrollIntoView()}
async function init(){
  const [book,me]=await Promise.all(['/register.json','/api/tenant/me'].map(async url=>{
    const r=await fetch(url,{cache:'no-store'});if(!r.ok) throw Error('دسترسی به صندوق ممکن نیست. دوباره وارد شوید.');return r.json();
  }));
  const tenant=me.tenant;
  for(const name of tenant.holders||[]) add(el('next'),'option',name).value=name;
  const admin=['manager','owner'].includes(tenant.role);
  const shift=book.shifts.at(-1);
  const active=shift&&!shift.closedAt;
  const canWrite=admin||tenant.role==='cashier';
  el('who').textContent=tenant.centerName+' · '+tenant.username+' · همه مبالغ به تومان';
  el('status').textContent=active?'شیفت '+shift.holder+' · موجودی مورد انتظار '+fa(shift.expected):'صندوق بسته است'+(shift?.next?' · تحویل به '+shift.next:'');
  el('opening').hidden=!!active||!canWrite;
  el('closing').hidden=el('expense').hidden=!active||!(admin||tenant.username===shift.holder);
  let busy=false;
  async function send(action,fields){
    if(busy)return;
    busy=true;
    const key='register:'+tenant.id+':'+tenant.username;
    const body={action,shift:shift?.id||'',...fields};
    const fingerprint=JSON.stringify(body);
    const previous=JSON.parse(sessionStorage.getItem(key)||'null');
    const requestId=previous?.fingerprint===fingerprint?previous.requestId:crypto.randomUUID();
    sessionStorage.setItem(key,JSON.stringify({fingerprint,requestId}));
    try{
      const res=await fetch('/register.php',{method:'POST',body:new URLSearchParams({...body,requestId})});
      const result=await res.json();
      if(!res.ok) throw Error(result.error);
      sessionStorage.removeItem(key);location.reload();
    }catch(e){busy=false;error(e)}
  }
  for(const [id,action] of [['opening','open'],['expense','expense'],['closing','close']]){
    el(id).onsubmit=e=>{
      e.preventDefault();
      if(action==='close'&&!confirm('شیفت با موجودی شمارش‌شده بسته شود؟')) return;
      send(action,Object.fromEntries(new FormData(e.target)));
    };
  }
  const shifts=[['شروع','مسئول','اول دوره','انتظار','شمارش','مغایرت','پایان','تحویل به','اختلاف تحویل'],
    ...book.shifts.slice().reverse().map(s=>[stamp(s.openedAt),s.holder,s.opening,s.expected,s.counted,s.difference,s.closedAt?stamp(s.closedAt):'باز',s.next,s.handoverDifference])];
  table('shifts',shifts);
  const period=el('period'),date=el('date');
  const key=t=>calendar.format(new Date(t)).split('/').slice(0,({day:3,month:2,year:1,all:0})[period.value]).join('/');
  function render(){
    const events=book.events.filter(e=>key(e.at)===date.value).reverse();
    const revenue=events.filter(e=>['sale','collection','refund','void'].includes(e.kind));
    const sum=(rows,k)=>rows.reduce((n,e)=>n+e[k],0);
    const cash=sum(revenue,'cash'),pos=sum(revenue,'pos'),credit=sum(revenue,'credit');
    const expenses=-sum(events.filter(e=>e.kind==='expense'),'cash');
    const totals=[['دریافت نقدی خالص',cash],['کارت‌خوان',pos],['اعتبار',credit],['درآمد وصولی',cash+pos+credit],['هزینه',expenses],['پس از هزینه',cash+pos+credit-expenses],['تغییر وجه نقد',sum(events,'cash')]];
    el('metrics').replaceChildren();
    for(const [name,value] of totals) add(add(el('metrics'),'div',name),'strong',value);
    el('range').textContent=(date.value||'تمام دوره‌ها')+' · به وقت تهران';
    const rows=[['زمان','عملیات','کاربر','میز','نقدی','کارت‌خوان','اعتبار','مبلغ سند','شرح','شناسه'],
      ...events.map(e=>[stamp(e.at),labels[e.kind],e.actor,e.table,e.cash,e.pos,e.credit,e.amount??e.cash+e.pos+e.credit,e.reason,e.operationId||e.id])];
    const visible=table('events',rows.map(r=>r.slice(0,-1)));
    const reversed=new Set(book.events.map(e=>e.source));
    events.forEach((e,i)=>{
      const tr=visible[i+1];tr.title=e.operationId||e.id;
      if(!admin||!active||reversed.has(e.id)||!['sale','collection','debt'].includes(e.kind))return;
      const cell=add(tr,'td');
      for(const action of e.kind==='debt'?['void']:['refund','void']){
        const btn=add(cell,'button',labels[action]);btn.className='danger';
        btn.onclick=()=>{
          const reason=prompt('علت '+labels[action]+' کامل سند را وارد کنید. این ثبت دستور بانکی ارسال نمی‌کند.');
          if(reason?.trim()) send(action,{source:e.id,reason});
        };
      }
    });
    el('export').onclick=()=>downloadBook([[tenant.centerName,el('range').textContent,'تومان'],...totals,[],...rows,[],...shifts]);
  }
  period.onchange=()=>{
    date.replaceChildren();date.hidden=period.value==='all';
    for(const value of [...new Set([key(Date.now()),...book.events.map(e=>key(e.at))])].sort().reverse()) add(date,'option',value).value=value;
    render();
  };
  date.onchange=render;period.onchange();
}
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
window.addEventListener('storage',e=>{if(e.key==='metroAccountChange')location.replace('/dashboard')});
init().catch(error);
