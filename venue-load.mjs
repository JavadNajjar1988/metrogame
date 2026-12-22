import {otp} from './access.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

test('concurrent venue load and financial isolation', async t => {
  const url=process.env.METRO_TEST_DATABASE_URL;
  if(url && !/^\/metro_load_[a-z0-9_]+$/.test(new URL(url).pathname)) throw Error('Isolated load database required');
  const dir = await mkdtemp(join(tmpdir(), 'metro-test-'));
  const server = spawn(process.execPath, ['server.mjs'], {
    env: {  ...process.env, DATABASE_URL: process.env.METRO_TEST_DATABASE_URL || '', TRUST_PROXY: '1', HOST: '127.0.0.1', PORT: '0', METROGAME_DATA_DIR: dir, CONTROL_CENTER_PASSCODE: '' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(async () => {
    if (server.exitCode === null) {
      server.kill();
      await once(server, 'exit');
    }
    await rm(dir, { recursive: true, force: true });
  });
  const [banner] = await once(server.stdout, 'data');
  const origin = 'http://127.0.0.1:' + String(banner).trim().split(' ').at(-1);
  const admin = '/api/control-center/';
  let token = '';
  const durations=[];
  let measuring=false;
  let clientNumber=0;
  function client(){
  const clientIp='192.0.2.'+(++clientNumber);
  let cookie = '';
  return async function call(path, body, method = body ? 'POST' : 'GET') {
    const headers = { Origin: origin, Accept: 'application/json', Cookie: cookie, 'X-Real-IP': clientIp };
    if (token && path.startsWith(admin)) headers.Authorization = 'Bearer ' + token;
    if (body && path.startsWith('/api/')) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    } else if (body) body = new URLSearchParams(body);
    const start=performance.now();
    const res = await fetch(origin + path, { method, headers, body, redirect: 'manual' });
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    if (res.status===303 && method==='POST' && path.endsWith('.php')) return {};
    assert.ok(res.ok, path + ' ' + res.status);
    const result=await res.json();
    if(measuring) durations.push(performance.now()-start);
    return result;
  }

  }
  const control=client();
  const credentials={username:'testadmin',passcode:randomUUID()};
  const setup=await control(admin+'auth/claim',credentials);
  token=(await control(admin+'auth/login',{...credentials,code:otp(setup.setupKey,Math.floor(Date.now()/30000))})).token;
  const clubs=[];
  const rounds=Number(process.env.LOAD_ROUNDS||10);
  assert.ok(Number.isInteger(rounds)&&rounds>0&&rounds<=100);
  const profile=process.env.LOAD_PROFILE || 'baseline';
  assert.ok(['baseline','pilot','capacity'].includes(profile));
  const venueCount={baseline:10,pilot:3,capacity:100}[profile];
  for(let id=1;id<=venueCount;id++){
    const call=client();
    const q=await call(admin+'public/inquiries',{customerName:'Test Owner',centerName:'Load Club '+id,phone:'0912000'+String(id).padStart(4,'0'),city:'Test',planId:'gold'});
    const state=await control(admin+'state');
    const customerId=state.requests.find(r=>r.id===q.requestId).customerId;
    const sub=state.subscriptions.find(s=>s.customerId===customerId);
    const update=body=>control(admin+'subscriptions/'+sub.id,body,'PATCH');
    const issue=await update({action:'issue',amount:100000,days:30,planId:'gold'});
    const invoiceId=issue.state.subscriptions.find(x=>x.id===sub.id).invoices[0].id;
    await update({action:'verify',invoiceId,amount:100000,reference:'TEST000'+id});
    const {tenant,initialPassword}= (await update({action:'apply',invoiceId})).provisionedPanel;
    await call('/api/tenant/login',{slug:tenant.slug,username:tenant.username,password:initialPassword});
    await call('/register.php',{action:'open',amount:id,requestId:randomUUID()});
    const devices=profile==='pilot'?[5,15,30][id-1]:15;
    let operator=call, productCode;
    if(profile==='pilot' && id>1){
      operator=client();
      const login={username:'pilot_staff_'+id,password:randomUUID()};
      await call('/api/tenant/access',{action:'create',role:'operator',...login});
      await operator('/api/tenant/login',{slug:tenant.slug,...login});
      await call('/buffet.php',{optionsRadios:'snack','title-tag':'Snack',stock:devices,unitPrice:5000});
      [{productCode}]=await call('/products.json');
    }
    clubs.push({id,call,operator,devices,productCode});
  }
  const rss=()=>process.platform==='linux'?import('node:fs').then(fs=>Number(fs.readFileSync('/proc/'+server.pid+'/status','utf8').match(/VmRSS:\s+(\d+)/)[1])/1024):0;
  const baseline=await rss();
  let peak=baseline;
  const monitor=setInterval(async()=>{try{peak=Math.max(peak,await rss())}catch{}},100);
  t.after(()=>clearInterval(monitor));
  const started=performance.now();
  measuring=true;
  const record=async(club,i,startOnly=false,finishOnly=false)=>{
    const {id,call,operator,productCode}=club;
    const tableNumber=String(i+1);
    const amount=id*10000;
    if(!finishOnly){
      await operator('/process.php',{tableNumber,consoleType:'ps50',priceType:'one_player_price',paymentType:'pre-payment','pre-payment-cost':amount});
      await operator('/timer.php',{tableNumber});
      if(productCode) await operator('/buffet_temporary.php',{productCode,quantity:1,tableNumber});
      if(startOnly) return;
    }
    await operator('/finish_session.php',{tableNumber});
    const total=amount+(productCode?5000:0);
    const operationId=String(i+1).padStart(32,'0');
    const pay={tableNumber,operationId,method:'mixed',expectedPayable:total,cash:total/2,pos:total/2,credit:0};
    await Promise.all([call('/settle_invoice.php',pay),call('/settle_invoice.php',pay)]);
  };
  const verify=async({id,call,productCode},count)=>{
    const bundle=await call('/bundle.json');
    const total=id*10000+(productCode?5000:0);
    assert.equal(bundle['cashPay.json'].length,count);
    assert.equal(bundle['creditpay.json'].length,count);
    assert.ok(bundle['cashPay.json'].every(x=>x.payable===total/2));
    const book=await call('/register.json');
    assert.equal(book.shifts[0].expected,id+count*total/2);
    return book;
  };
  if(profile==='baseline'){
    for(let i=0;i<rounds;i++){
      await Promise.all(clubs.map(async club=>{
        await record(club,i);
        await verify(club,i+1);
      }));
    }
    assert.equal(durations.length,70*rounds);
  }else{
    // One active workflow per venue per wave, retaining all device timers before settlement.
    const maxDevices=Math.max(...clubs.map(c=>c.devices));
    for(let i=0;i<maxDevices;i++) await Promise.all(clubs.filter(c=>c.devices>i).map(c=>record(c,i,true)));
    await Promise.all(clubs.map(async c=>assert.equal((await c.call('/finishTime.json')).length,c.devices)));
    for(let i=0;i<maxDevices;i++) await Promise.all(clubs.filter(c=>c.devices>i).map(c=>record(c,i,false,true)));
    await Promise.all(clubs.map(async c=>{
      const book=await verify(c,c.devices);
      if(profile==='pilot' && c.productCode){
        assert.equal((await c.call('/products.json'))[0].stock,0);
        const shift=book.shifts[0];
        await c.call('/register.php',{action:'close',shift:shift.id,amount:shift.expected,requestId:randomUUID()});
        assert.equal((await c.call('/register.json')).shifts[0].difference,0);
      }
    }));
  }
  peak=Math.max(peak,await rss());
  const elapsed=(performance.now()-started)/1000;
  durations.sort((a,b)=>a-b);
  console.log(JSON.stringify({profile,venues:clubs.length,devices:profile==='baseline'?null:clubs.reduce((n,c)=>n+c.devices,0),
    requests:durations.length,seconds:elapsed,rps:durations.length/elapsed,
    p50:durations[Math.floor(durations.length*0.5)],p95:durations[Math.floor(durations.length*0.95)],max:durations.at(-1),baseline,peak,end:await rss()}));
});
