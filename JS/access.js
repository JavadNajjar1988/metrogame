const el=id=>document.getElementById(id);
const roles={manager:'مدیر',operator:'متصدی',cashier:'صندوق‌دار',accountant:'حسابدار'};
const labels={...roles,owner:'مالک',login:'ورود',password:'تغییر رمز',create:'ساخت حساب',edit:'ویرایش حساب',revoke:'بستن نشست'};
const date=value=>new Date(value).toLocaleString('fa-IR');
const endpoint='/api/tenant/access';
function add(parent,type,text=''){
  const node=document.createElement(type);
  node.textContent=text;
  parent.append(node);
  return node;
}
async function request(body){
  const res=await fetch(endpoint,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  if(res.status===401) location.replace('/login.html');
  const data=await res.json();
  if(!res.ok) throw Error(data.error);
  return data;
}
async function render(){
  const data=await request();
  const login='/p/'+data.slug;
  async function save(body,exit=false){
    try{
      await request(body);
      location.replace(exit?login:'/access.html');
    }catch(error){alert(error.message)}
  }
  el('me').textContent=labels[data.role]+' · '+data.username;
  el('password').onsubmit=e=>{
    e.preventDefault();
    save({action:'password',...Object.fromEntries(new FormData(e.target))},true);
  };
  if(data.role==='owner'){
    const billing=await fetch('/api/tenant/billing',{cache:'no-store'});
    if (billing.ok) {
      const account=await billing.json();
      const section=add(document.body,'section');
      el('team').before(section);
      add(section,'h2','اشتراک و پرداخت‌ها');
      add(section,'p','پایان دوره به وقت تهران '+new Date(account.endsAt).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'}));
      const states={pending:'در انتظار بررسی',paid:'تأیید شده، در انتظار فعال‌سازی',failed:'رد شده',applied:'اعمال شده'};
      for (const invoice of account.invoices) {
        const row=add(section,'article');
        for (const item of [date(invoice.createdAt),invoice.days+' روز',invoice.amount.toLocaleString('fa-IR')+' تومان',
          states[invoice.state],invoice.reference || invoice.id]) add(row,'span',item);
      }
    }
    el('team').hidden=false;
    el('link').textContent='نشانی ورود کارکنان '+location.origin+login;
    for(const member of [null,...data.members]){
      const form=add(el('people'),'form');
      if(member) add(form,'span',member.username+' · '+(member.active?'فعال':'غیرفعال'));
      else {
        const name=add(form,'input');
        Object.assign(name,{name:'username',required:true,placeholder:'نام کاربری انگلیسی',autocomplete:'off'});
      }
      const select=add(form,'select');
      select.name='role';
      select.ariaLabel='نقش';
      for(const [role,title] of Object.entries(roles)) add(select,'option',title).value=role;
      select.value=member?.role || 'operator';
      const password=add(form,'input');
      Object.assign(password,{name:'password',type:'password',minLength:10,required:!member,autocomplete:'new-password',
        placeholder:member?'رمز جدید در صورت نیاز':'رمز، حداقل ۱۰ نویسه'});
      add(form,'button',member?'ذخیره':'افزودن کارمند');
      form.onsubmit=e=>{
        e.preventDefault();
        save({action:member?'edit':'create',id:member?.id,...Object.fromEntries(new FormData(form))});
      };
      if(member){
        const toggle=add(form,'button',member.active?'غیرفعال کردن':'فعال کردن');
        toggle.type='button';
        toggle.onclick=()=>save({action:'edit',id:member.id,active:!member.active});
      }
    }
  }
  for(const session of data.sessions){
    const row=add(el('sessions'),'article');
    add(row,'span',session.username+' · '+date(session.createdAt)+(session.current?' · این دستگاه':''));
    add(row,'button','خروج').onclick=()=>save({action:'revoke',id:session.id},session.current);
  }
  for(const event of data.history){
    const row=add(el('history'),'article');
    for(const item of [date(event.at),event.username,labels[event.action] || event.action,event.target]) add(row,'span',item);
  }
}
render().catch(error=>alert(error.message));
