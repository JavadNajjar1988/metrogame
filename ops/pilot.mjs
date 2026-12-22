import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {otp} from '/app/access.mjs';

const origin='https://45.11.186.123:3443';
const endpoint='http://127.0.0.1:3000';
const admin='/api/control-center/';
let token;
function client(){
  let cookie;
  return async (path,body,method=body?'POST':'GET')=>{
    const headers={'x-forwarded-host':new URL(origin).host,origin,'x-forwarded-proto':'https',accept:'application/json'};
    if(cookie) headers.cookie=cookie;
    if(token&&path.startsWith(admin)) headers.authorization='Bearer '+token;
    if(body) {
      if(path.startsWith('/api/')){
        headers['content-type']='application/json';
        body=JSON.stringify(body);
      }else body=new URLSearchParams(body);
    }
    const res=await fetch(endpoint+path,{method,headers,body,redirect:'manual'});
    if(res.headers.has('set-cookie')) cookie=res.headers.get('set-cookie').split(';')[0];
    assert.ok(res.ok || res.status===303,path+' '+res.status);
    return res.status===303?{}:res.json();
  };
}
const control=client();
assert.equal((await control(admin+'auth/status')).authMode,'needs_claim');
const credentials={username:'pilot_admin',passcode:randomUUID()};
const {setupKey}=await control(admin+'auth/claim',credentials);
token=(await control(admin+'auth/login',{...credentials,code:otp(setupKey,Math.floor(Date.now()/30000))})).token;
assert.ok(token);
console.log(JSON.stringify({admin:{...credentials,setupKey}}));
const venues=[];
for(const [id,devices,label] of [[1,5,'کوچک'],[2,15,'متوسط'],[3,30,'بزرگ']]){
  const name='گیم‌نت آزمایشی '+label;
  const call=client();
  const {requestId}=await control(admin+'public/inquiries',{customerName:'مدیر آزمایشی',centerName:name,phone:'0912000000'+id,city:'تهران',planId:'gold'});
  const state=await control(admin+'state');
  const customerId=state.requests.find(r=>r.id===requestId).customerId;
  const {id:subId}=state.subscriptions.find(s=>s.customerId===customerId);
  const update=body=>control(admin+'subscriptions/'+subId,body,'PATCH');
  const issued=await update({action:'issue',amount:100000,days:30,planId:'gold'});
  const invoiceId=issued.state.subscriptions.find(x=>x.id===subId).invoices[0].id;
  await update({action:'verify',invoiceId,amount:100000,reference:'PILOT000'+id});
  const {tenant,initialPassword:password}=(await update({action:'apply',invoiceId})).provisionedPanel;
  await call('/api/tenant/login',{slug:tenant.slug,username:tenant.username,password});
  assert.equal((await call('/api/tenant/me')).tenant.id,tenant.id);
  await call('/console_costs.php',{optionsRadios:'ps50',optionsRadios_title:'PlayStation 5',priceForOne:60000,
    priceForTwo:80000,priceForThree:100000,priceForFour:120000});
  const floors=[];
  for(let base=0;base<devices;base+=10){
    const items=Array.from({length:Math.min(10,devices-base)},(_,index)=>{
      const tableNumber=String(base+index+1);
      return {id:'station-'+tableNumber,type:'ps5-lounge',tableNumber,x:(index%5-2)*2.1,z:index<5?-2:2,rotation:0};
    });
    floors.push({name:'سالن '+(floors.length+1),items});
  }
  await call('/save_layout.php',{layout:JSON.stringify({floors})});
  assert.equal((await call('/gamenet_layout.json')).floors.flatMap(f=>f.items).length,devices);
  venues.push({name,devices,url:origin+'/p/'+tenant.slug,slug:tenant.slug,username:tenant.username,password});
  console.log(JSON.stringify(venues.at(-1)));
}
