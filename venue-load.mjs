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
    env: {  ...process.env, DATABASE_URL: process.env.METRO_TEST_DATABASE_URL || '', HOST: '127.0.0.1', PORT: '0', METROGAME_DATA_DIR: dir, CONTROL_CENTER_PASSCODE: '' },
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
  function client(){
  let cookie = '';
  return async function call(path, body, method = body ? 'POST' : 'GET') {
    const headers = { Origin: origin, Accept: 'application/json', Cookie: cookie };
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
  for(let id=1;id<=10;id++){
    const call=client();
    const q=await control(admin+'public/inquiries',{customerName:'Test Owner',centerName:'Load Club '+id,phone:'0912000'+String(id).padStart(4,'0'),city:'Test',planId:'gold'});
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
    clubs.push({id,call});
  }
  const rss=()=>process.platform==='linux'?import('node:fs').then(fs=>Number(fs.readFileSync('/proc/'+server.pid+'/status','utf8').match(/VmRSS:\s+(\d+)/)[1])/1024):0;
  const baseline=await rss();
  let peak=baseline;
  const monitor=setInterval(async()=>{try{peak=Math.max(peak,await rss())}catch{}},100);
  t.after(()=>clearInterval(monitor));
  const started=performance.now();
  measuring=true;
  for(let i=0;i<rounds;i++){
    await Promise.all(clubs.map(async({id,call})=>{
      const tableNumber=String(i+1);
      const amount=id*10000;
      await call('/process.php',{tableNumber,consoleType:'ps50',priceType:'one_player_price',paymentType:'pre-payment','pre-payment-cost':amount});
      await call('/timer.php',{tableNumber});
      await call('/finish_session.php',{tableNumber});
      const operationId=String(i+1).padStart(32,'0');
      const pay={tableNumber,operationId,method:'mixed',expectedPayable:amount,cash:amount/2,pos:amount/2,credit:0};
      await Promise.all([call('/settle_invoice.php',pay),call('/settle_invoice.php',pay)]);
      const bundle=await call('/bundle.json');
      assert.equal(bundle['cashPay.json'].length,i+1);
      assert.equal(bundle['creditpay.json'].length,i+1);
      assert.equal(bundle['cashPay.json'][i].payable,amount/2);
      const book=await call('/register.json');
      assert.equal(book.shifts[0].expected,id+(i+1)*amount/2);
    }));
    peak=Math.max(peak,await rss());
  }
  const elapsed=(performance.now()-started)/1000;
  durations.sort((a,b)=>a-b);
  console.log(JSON.stringify({venues:clubs.length,rounds,requests:durations.length,seconds:elapsed,rps:durations.length/elapsed,
    p50:durations[Math.floor(durations.length*0.5)],p95:durations[Math.floor(durations.length*0.95)],max:durations.at(-1),baseline,peak,end:await rss()}));
  assert.equal(durations.length,70*rounds);
});
