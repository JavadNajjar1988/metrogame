import {salesSummary} from './JS/central-report.mjs';
import {computeIncomeReportMetrics} from './JS/dashboard-metrics.mjs';
import {normalizePaymentRecords} from './JS/overview-analytics.mjs';
import {otp} from './access.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

test('workspace isolation, provisioning and revenue reconciliation', async t => {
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
  let cookie = '';
  async function call(path, body, method = body ? 'POST' : 'GET') {
    const headers = { Origin: origin, Accept: 'application/json', Cookie: cookie };
    if (token && path.startsWith(admin)) headers.Authorization = 'Bearer ' + token;
    if (body && path.startsWith('/api/')) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    } else if (body) body = new URLSearchParams(body);
    const res = await fetch(origin + path, { method, headers, body, redirect: 'manual' });
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    if (res.status===303 && method==='POST' && path.endsWith('.php')) return {};
    assert.ok(res.ok, path + ' ' + res.status);
    if(res.headers.has('content-disposition')){
      assert.match(res.headers.get('content-disposition'),/^attachment/);
      return Buffer.from(await res.arrayBuffer()).toString('base64');
    }
    return res.json();
  }
  const publicHome=await fetch(origin+'/');
  assert.equal(publicHome.status,200);
  const homeMarkup=await publicHome.text();
  assert.match(homeMarkup,/href="\/login"[^>]*>ورود مشتریان/);
  assert.doesNotMatch(homeMarkup,/href="\/(?:control-center|admin)"/);
  for(const [path,status,location] of [
    ['/landing',308,'/'],['/login.html?tenant=example',308,'/login?tenant=example'],
    ['/admin',308,'/control-center'],['/index.html',308,'/dashboard'],['/dashboard',303,'/login'],
  ]){
    const res=await fetch(origin+path,{redirect:'manual'});
    assert.equal(res.status,status,path);
    assert.equal(res.headers.get('location'),location,path);
  }
  for(const path of ['/login','/control-center']) assert.equal((await fetch(origin+path)).status,200);
  for (const path of ['/bundle.json', '/customer_data.json']) {
    assert.equal((await fetch(origin + path)).status, 401);
  }
  assert.equal((await fetch(origin + '/costomers.php', {method:'POST'})).status, 401);
  const credentials={username:'testadmin',passcode:randomUUID()};
  const setup=await call(admin+'auth/claim',credentials);
  assert.ok(setup.setupKey && !setup.token);
  credentials.code=otp(setup.setupKey,Math.floor(Date.now()/30000));
  const resultLogin=await call(admin+'auth/login',credentials);
  token=resultLogin.token;
  assert.ok(token && resultLogin.recoveryCodes.length===6);
  await assert.rejects(call(admin+'auth/login',credentials),/401/);
  const recovery={...credentials,code:resultLogin.recoveryCodes[0]};
  assert.ok((await call(admin+'auth/login',recovery)).token);
  await assert.rejects(call(admin+'auth/login',recovery),/401/);
  const adminToken=token;
  await assert.rejects(call(admin+'auth/switch-staff',{staffId:'staff-1'}),/403/);
  for(const role of ['manager','support_rep','sales_rep','finance']){
    const username='central_'+role;
    const passcode=randomUUID();
    const res=await call(admin+'team',{name:'Test Staff',username,password:passcode,role,active:true});
    const id=res.state.team.find(x=>x.username===username).id;
    const login=await call(admin+'auth/login',{username,passcode});
    token=login.token;
    assert.equal(login.state.currentUser.role,role);
    assert.ok(!JSON.stringify(login.state).includes('passwordHash'));
    await assert.rejects(call(admin+'team',{}),/403/);
    await assert.rejects(call(admin+'rates',{}),/403/);
    if(role!=='manager')await assert.rejects(call(admin+'customer',{},'PATCH'),/403/);
    if(role==='sales_rep'||role==='finance')assert.deepEqual((await call(admin+'operations')).panels,[]);
    if(role!=='manager') await assert.rejects(call(admin+'subscriptions/none',{action:'apply'},'PATCH'),/403/);
    await assert.rejects(call(admin+'subscriptions/none',{action:'verify'},'PATCH'),['manager','finance'].includes(role)?/404/:/403/);
    if(role!=='manager') await assert.rejects(call(admin+'subscriptions/none',{status:'active'},'PATCH'),/403/);
    token=adminToken;
    await call(admin+'team/'+id,{active:false},'PATCH');
    token=login.token;
    await assert.rejects(call(admin+'state'),/401/);
    token=adminToken;
  }
  const access='/api/tenant/access';
  assert.ok(!(await call(admin+'state')).customers.some(c=>c.isDemo));
  const sales=await call(admin+'team',{name:'Real Sales',username:'rep_real',password:randomUUID(),role:'sales_rep',active:true});
  const seller=sales.state.team.find(x=>x.username==='rep_real');
  const rate={planId:'gold',base:312500,discount:20,days:30,revision:0};
  assert.equal((await call(admin+'rates',rate)).rate.net,250000);
  await assert.rejects(call(admin+'rates',rate),/409/);
  const lost=await call(admin+'public/inquiries',{customerName:'Lost Owner',centerName:'Lost Club',phone:'09122000111',city:'Test',planId:'basic'});
  await call(admin+'requests/'+lost.requestId,{pipelineStage:'lost',lossReason:'Price too high'},'PATCH');
  const passcode=randomUUID();
  const support=await call(admin+'team',{name:'Club Support',username:'club_support',password:passcode,role:'support_rep',active:true});
  const agent=support.state.team.find(m=>m.username==='club_support');
  const agentToken=(await call(admin+'auth/login',{username:'club_support',passcode})).token;
  let previous,firstTenant,firstFile;
  for (const id of [1, 2]) {
    const q = await call(admin + 'public/inquiries', {
      customerName:'Test Owner', centerName:'Club ' + id, phone:'0912000000' + id, city:'Test', planId:'gold',
    });
    const reqPath=admin+'requests/'+q.requestId;
    await assert.rejects(call(reqPath,{pipelineStage:'won',paymentVerified:true},'PATCH'),/409/);
    const state=await call(admin+'state');
    const customerId=state.requests.find(r=>r.id===q.requestId).customerId;
    const sub=state.subscriptions.find(s=>s.customerId===customerId);
    await call(reqPath,{assignedTo:seller.id},'PATCH');
    await call(admin+'calls',{customerId,requestId:q.requestId,repId:seller.id,calledAt:new Date().toISOString(),outcome:'answered',summary:'Confirmed sale'});
    const update=body=>call(admin+'subscriptions/'+sub.id,body,'PATCH');
    const latest=res=>res.state.subscriptions.find(s=>s.id===sub.id);
    await assert.rejects(update({status:'active',paymentStatus:'verified'}),/409/);
    const issue={action:'issue',amount:250000,planId:'gold',days:30,rateRevision:1};
    await assert.rejects(update({...issue,amount:10}),/400/);
    await assert.rejects(update({...issue,rateRevision:0}),/409/);
    const customer={id:customerId,customerName:'Owner '+id,centerName:'Updated Club '+id,city:'Test',phone:'0912000000'+id,revision:0};
    await call(admin+'customer',customer,'PATCH');
    await assert.rejects(call(admin+'customer',customer,'PATCH'),/409/);
    const failed=latest(await update(issue)).invoices[0];
    await assert.rejects(update(issue),/409/);
    await assert.rejects(update({action:'apply',invoiceId:failed.id}),/409/);
    await assert.rejects(update({action:'fail',invoiceId:failed.id,reason:'stale',revision:0}),/409/);
    const rejected=await update({action:'fail',invoiceId:failed.id,reason:'test'});
    assert.equal(latest(rejected).paymentStatus,'overdue');
    assert.equal(rejected.provisionedPanel,null);
    const invoiceId=latest(await update(issue)).invoices[0].id;
    const verify={action:'verify',invoiceId,amount:issue.amount,reference:'BANK00'+id};
    await assert.rejects(update({...verify,amount:1}),/400/);
    if(id===2) await assert.rejects(update({...verify,reference:'bank۰۰۱'}),/409/);
    const checks=await Promise.allSettled([update(verify),update(verify)]);
    assert.equal(checks.filter(c=>c.status==='fulfilled').length,1);
    const result=await update({action:'apply',invoiceId});
    await assert.rejects(update({action:'apply',invoiceId}),/409/);
    const before=Date.parse(latest(result).endsAt);
    const renew=latest(await update(issue)).invoices[0].id;
    await update({...verify,invoiceId:renew,reference:'RENEW00'+id});
    const renewal=await update({action:'apply',invoiceId:renew});
    assert.equal(Date.parse(latest(renewal).endsAt)-before,30*86400000);
    assert.equal(renewal.provisionedPanel.initialPassword,null);
    const {tenant, initialPassword} = result.provisionedPanel;
    await call('/api/tenant/login', {username:tenant.username, password:initialPassword, slug:tenant.slug});
    assert.equal((await call('/api/tenant/billing')).invoices.length,3);
    assert.equal((await call('/bundle.json'))['cashPay.json'].length, 0);
    await call('/process.php', {tableNumber:'1',consoleType:'ps50',priceType:'one_player_price',paymentType:'pre-payment','pre-payment-cost':10000});
    await call('/timer.php',{tableNumber:'1'});
    await call('/finish_session.php', {tableNumber:'1',playedSeconds:'600',gameCost:'10400'});
    const snap=await call('/floor.json');
    const sync=(batch)=>call('/offline-sync.php',{batch:JSON.stringify(batch)});
    const pending={id:randomUUID(),scope:snap.scope,table:'88',at:snap.at,proof:snap.proofs['88']||snap.empty,events:[{kind:'start',time:snap.at}]};
    await call('/process.php',{tableNumber:'88',consoleType:'ps50',priceType:'one_player_price'});
    await assert.rejects(sync(pending),/409/);
    const fresh=await call('/floor.json');
    const batch={...pending,at:fresh.at,proof:fresh.proofs['88'],events:['start','pause','resume','finish'].map(kind=>({kind,time:fresh.at}))};
    await assert.rejects(sync({...batch,events:batch.events.slice(0,2).concat(batch.events[1])}),/400/);
    assert.ok(!(await call('/floor.json')).rows.find(r=>r.table==='88').timer);
    const results=await Promise.all([sync(batch),sync(batch)]);
    assert.equal(results.filter(r=>r.duplicate).length,1);
    assert.equal((await call('/game_temporary.json'))['88'].length,1);
    await assert.rejects(sync({...batch,id:randomUUID(),scope:'other'}),/409/);
    const pay = {tableNumber:'1',operationId:'a'.repeat(32),method:'cash',expectedPayable:'10000'};
    await assert.rejects(call('/settle_invoice.php',pay),/400/);
    await call('/register.php',{action:'open',amount:50000,requestId:randomUUID()});
    await Promise.all([call('/settle_invoice.php',pay),call('/settle_invoice.php',pay)]);
    const ledger = await call('/cashPay.json');
    assert.equal(ledger.length,1);
    assert.equal(ledger[0].gameTotal,10000);
    await workingDay(call);
    const snapshot=await call(admin+'operations');
    const panel=snapshot.panels.find(t=>t.id===tenant.id);
    assert.ok(panel.ready&&panel.sessions===1&&panel.name===customer.centerName);
    const report=salesSummary(snapshot.state);
    assert.equal(report.net,id*500000);
    assert.equal(report.renewals,id*250000);
    assert.equal(report.lost.length,1);
    const performance=report.reps.find(x=>x.id===seller.id);
    assert.equal(performance.won,id);
    assert.equal(performance.calls,id);
    assert.equal(performance.revenue,id*500000);
    assert.equal(salesSummary(snapshot.state,'1300/01').net,0);
    const inbox='/api/tenant/tickets';
    const attachment={name:'info.pdf',data:Buffer.from('%PDF-1.4 example').toString('base64')};
    const requestTicket={subject:'Game tables',description:'Table help please',attachment};
    await assert.rejects(call(inbox,{...requestTicket,attachment:{...attachment,name:'evil.png'}}),/400/);
    const {ticket}=await call(inbox,requestTicket);
    const file=ticket.messages[0].attachment.id;
    if(firstFile) await assert.rejects(call(inbox+'/files/'+firstFile),/404/);
    firstFile=file;
    assert.equal(await call(admin+'files/'+file),attachment.data);
    const news=await call(admin+'notices',{text:'Update guide'});
    assert.equal((await call(inbox)).notices[0].text,'Update guide');
    await call(admin+'notices',{retire:news.state.notices[0].id});
    assert.equal((await call(inbox)).notices.length,0);
    const diag={tenantId:tenant.id,ticketId:ticket.id,reason:'Table status'};
    const path=admin+'tickets/'+ticket.id;
    if(firstTenant)await assert.rejects(call(admin+'diagnose',{...diag,tenantId:firstTenant}),/403/);
    firstTenant=tenant.id;
    await call(path,{assignedTo:agent.id},'PATCH');
    token=agentToken;
    const resultDiag=await call(admin+'diagnose',diag);
    assert.ok(resultDiag.ready&&resultDiag.recent.length>0);
    assert.ok(!JSON.stringify(resultDiag).includes('password'));
    await assert.rejects(call(admin+'notices',{text:'Not allowed'}),/403/);
    const note=await call(path+'/messages',{body:'Staff only',kind:'internal_note',attachment});
    const hidden=note.state.tickets.find(t=>t.id===ticket.id).messages.at(-1).attachment.id;
    await assert.rejects(call(inbox+'/files/'+hidden),/404/);
    await call(path+'/messages',{body:'Resolved OK',kind:'reply',attachment});
    const mine=await call('/api/tenant/tickets');
    assert.equal(mine.tickets[0].messages.at(-1).body,'Resolved OK');
    assert.ok(!JSON.stringify(mine).includes('Staff only'));
    const last=mine.tickets[0].messages.at(-1);
    assert.equal(await call(inbox+'/files/'+last.attachment.id),attachment.data);
    assert.equal(mine.unreadRepliesCount,1);
    await call(inbox+'/read',{id:ticket.id,messageId:'stale'});
    assert.equal((await call(inbox)).unreadRepliesCount,1);
    await call(inbox+'/read',{id:ticket.id,messageId:last.id});
    assert.equal((await call(inbox)).unreadRepliesCount,0);
    await call(inbox+'/'+ticket.id+'/messages',{body:'Thanks!',attachment});
    await call(path,{status:'closed'},'PATCH');
    await assert.rejects(call(inbox+'/'+ticket.id+'/messages',{body:'Closed'}),/409/);
    await assert.rejects(call(path+'/messages',{body:'Closed'}),/409/);
    await call(path,{status:'resolved'},'PATCH');
    await assert.rejects(call(admin+'diagnose',diag),/403/);
    token=adminToken;
    const {audit}=await call(admin+'operations');
    assert.ok(audit.some(r=>r.ticketId===ticket.id&&r.allowed&&r.actor===agent.id));
    assert.ok(audit.some(r=>r.ticketId===ticket.id&&r.allowed===false));
    const owner=cookie;
    const slug=tenant.slug;
    if (previous) await assert.rejects(call('/api/tenant/login',{...previous,slug}),/401/);
    for (const role of ['operator','cashier','accountant','manager']) {
      const login={slug,username:'test_'+role,password:randomUUID()};
      await call(access,{...login,action:'create',role});
      const member=(await call(access)).members.find(m=>m.role===role);
      await call('/api/tenant/login',login);
      if(role==='operator') previous=login;
      await assert.rejects(call('/api/tenant/billing'),/403/);
      assert.equal((await call(access)).role,role);
      assert.equal((await call(access)).members.length,0);
      await assert.rejects(call(access,{action:'edit',id:member.id,role:'manager'}),/403/);
      const bundle=await call('/bundle.json');
      if(['operator','cashier'].includes(role)) {
        assert.ok(!bundle['cashPay.json']);
        await assert.rejects(call('/cashPay.json'),/403/);
      } else assert.equal(bundle['cashPay.json'].length,1);
      if(role==='accountant') await assert.rejects(call('/process.php',{}),/403/);
      if(role==='cashier') await assert.rejects(call('/register.php',{action:'refund',requestId:randomUUID()}),/400/);
      if(role==='operator') await assert.rejects(call('/register.json'),/403/);
      if(role==='operator') await assert.rejects(call('/settle_invoice.php',pay),/403/);
      if(role==='cashier') await call('/settle_invoice.php',pay);
      if(role==='manager') await call('/customer_data.json');
      const employee=cookie;
      cookie=owner;
      await call(access,{action:'edit',id:member.id,active:false});
      cookie=employee;
      await assert.rejects(call('/bundle.json'),/401/);
      if (id===1) await assert.rejects(call('/api/tenant/login',login),/401/);
      cookie=owner;
    }
    if(id===2) {
      const password=randomUUID();
      await call(access,{action:'password',current:initialPassword,password});
      await assert.rejects(call('/bundle.json'),/401/);
      await call('/api/tenant/login',{username:tenant.username,password,slug});
    }
    await financeDay(call);
    const current=(await call(access)).sessions.find(x=>x.current);
    assert.ok(current);
    if(id===1) {
      await call(access,{action:'revoke',id:current.id});
      await assert.rejects(call('/bundle.json'),/401/);
    }
    if(id===2) {
      await update({action:'suspend'});
      await assert.rejects(call('/bundle.json'),/401/);
      await update({action:'resume'});
      await update({action:'cancel'});
      await assert.rejects(update({action:'resume'}),/409/);
      await assert.rejects(call('/bundle.json'),/401/);
    }
    await call('/api/tenant/logout', {});
    assert.equal((await fetch(origin + '/bundle.json')).status,401);
  }
});

async function workingDay(call) {
  await call('/console_costs.php',{optionsRadios:'ps4',optionsRadios_title:'PS4',priceForOne:120000,
    priceForTwo:150000,priceForThree:180000,priceForFour:200000});
  await call('/buffet.php',{optionsRadios:'snack','title-tag':'Snack',stock:2,unitPrice:5000});
  const products=()=>call('/products.json');
  const [{productCode}]=await products();
  await call('/costomers.php',{costomerName:'Customer',acountCharge:100000});
  const customers=()=>call('/customer_data.json');
  const [customerId]=Object.keys(await customers());
  const recharge={customerId,accountCharge:50000,requestId:randomUUID()};
  await Promise.all([call('/editCustomerCharge.php',recharge),call('/editCustomerCharge.php',recharge)]);
  assert.equal((await customers())[customerId].accountCharge,150000);
  const reservation={tableNumber:'2',consoleType:'ps4',priceType:'one_player_price',customerId};
  await call('/process.php',reservation);
  await call('/timing.php',{tableNumber:2,clickTime:1});
  assert.ok((await call('/clickTime.json'))[0].clickTime>1);
  const change=(tableNumber,action,target='')=>call('/table_action.php',{tableNumber,action,target});
  await assert.rejects(call('/game_temporary.php',{}),/403/);
  await assert.rejects(call('/delete_reservation.php',{tableNumber:2}),/400/);
  await change(2,'pause');
  await assert.rejects(change(2,'pause'),/400/);
  const order=()=>call('/buffet_temporary.php',{productCode,quantity:2,tableNumber:2});
  const orders=await Promise.allSettled([order(),order()]);
  assert.equal(orders.filter(x=>x.status==='fulfilled').length,1);
  assert.equal((await products())[0].stock,0);
  await call('/delete_buffet_temperory.php',{factor_name:2,itemIndex:0});
  assert.equal((await products())[0].stock,2);
  await order();
  await call('/inventory.php',{productCode,quantity:4});
  await call('/process.php',{...reservation,tableNumber:4});
  await assert.rejects(change(2,'move',4),/400/);
  await change(2,'move',3);
  assert.equal((await call('/buffet_temporary.json'))['3'][0].quantity,2);
  assert.ok((await call('/clickTime.json'))[0].pausedAt);
  await change(3,'resume');
  await call('/finish_session.php',{tableNumber:3,gameCost:1,playedSeconds:99999});
  assert.equal((await call('/bundle.json'))['game_temporary.json']['3'][0].gameCost,2000);
  await call('/settle_invoice.php',{tableNumber:3,operationId:'b'.repeat(32),method:'debt',expectedPayable:12000,debtorname:'Test'});
  const [debt]=await call('/debtpay.json');
  const collect=()=>call('/collect_debt.php',{debtorId:Object.keys(debt)[0],method:'pos',operationId:'b'.repeat(32)});
  const collections=await Promise.allSettled([collect(),collect()]);
  assert.equal(collections.filter(x=>x.status==='fulfilled').length,1);
  assert.equal((await call('/debtpay.json')).length,0);
  const pos=await call('/creditpay.json');
  assert.equal(pos.length,1);
  assert.equal(pos[0].payable,12000);
  assert.equal((await products())[0].stock,4);
  await call('/delete_reservation.php',{tableNumber:4});
  await call('/loyalty_config.php',{milestoneHours:1,discountPercent:10});
  await call('/customer_loyalty.php',{customerId,addHours:1});
  await call('/process.php',{...reservation,tableNumber:5,paymentType:'pre-payment','pre-payment-cost':30000});
  await call('/timer.php',{tableNumber:5});
  await call('/charging.php',{tableNumber:5,charge_Time:900});
  await call('/finish_session.php',{tableNumber:5});
  await call('/settle_invoice.php',{tableNumber:5,method:'acount',customerId,redeemReward:1,expectedPayable:54000,operationId:'c'.repeat(32)});
  assert.equal((await customers())[customerId].accountCharge,96000);
  assert.equal((await customers())[customerId].usedRewards,1);
  const layout={floors:[{name:'Ground',items:[{id:'one',type:'ps5-lounge',tableNumber:'1',x:0,z:0,rotation:0}]}]};
  await call('/save_layout.php',{layout:JSON.stringify(layout)});
  assert.equal((await call('/gamenet_layout.json')).floors[0].items[0].tableNumber,'1');
  const {tournament}=await call('/tournaments_api.php',{action:'create',title:'Club Cup',category:'video_games',
    gameId:'valorant',maxSlots:8,prizeFirst:'Free time',scope:'internal'});
  await call('/tournaments_api.php',{action:'register_player',tournamentId:tournament.id,playerName:'Test Player',onlineId:'player123'});
  assert.equal((await call('/tournaments.json'))[0].participants.length,1);
}

async function financeDay(call){
  const read=()=>call('/register.json');
  const first=(await read()).shifts.at(-1);
  const post=body=>call('/register.php',{requestId:randomUUID(),shift:first.id,...body});
  const [customerId]=Object.keys(await call('/customer_data.json'));
  const sale=async(tableNumber,operationId)=>{
    await call('/process.php',{tableNumber,consoleType:'ps4',priceType:'one_player_price',paymentType:'pre-payment','pre-payment-cost':30000});
    await call('/timer.php',{tableNumber});
    await call('/finish_session.php',{tableNumber});
    const body={tableNumber,operationId,method:'mixed',expectedPayable:30000,cash:10000,pos:15000,credit:5000,customerId};
    await assert.rejects(call('/settle_invoice.php',{...body,pos:14000}),/400/);
    await Promise.all([call('/settle_invoice.php',body),call('/settle_invoice.php',body)]);
    return (await read()).events.at(-1).id;
  };
  const source=await sale(6,'d'.repeat(32));
  await post({action:'refund',source,reason:'test refund'});
  await assert.rejects(post({action:'refund',source,reason:'duplicate'}),/400/);
  await post({action:'void',source:await sale(7,'e'.repeat(32)),reason:'correction'});
  assert.equal((await call('/customer_data.json'))[customerId].accountCharge,96000);
  await sale(8,'f'.repeat(32));
  const expense={action:'expense',amount:4000,requestId:randomUUID(),reason:'Test'};
  await Promise.all([post(expense),post(expense)]);
  const book=await read();
  const receipts=book.events.filter(x=>['sale','collection','refund','void'].includes(x.kind));
  const net=receipts.reduce((n,x)=>n+x.cash+x.pos+x.credit,0);
  assert.equal(net,106000);
  const bundle=await call('/bundle.json');
  const rows=['cashPay.json','creditpay.json','customerPay.json'].flatMap(k=>bundle[k]);
  const data={cashPay:bundle['cashPay.json'],creditPay:bundle['creditpay.json'],customerPay:bundle['customerPay.json']};
  assert.equal(computeIncomeReportMetrics(data).totalIncome,net);
  assert.equal(normalizePaymentRecords(data).reduce((sum,r)=>sum+r.totalAmount,0),net);
  assert.equal(rows.reduce((n,r)=>n+r.payable,0),net);
  assert.equal(rows.reduce((n,r)=>n+r.gameTotal+r.Buffet.reduce((a,b)=>a+b[1],0),0),net);
  assert.equal(book.shifts.at(-1).expected,216000);
  await assert.rejects(post({action:'close',amount:215000,next:'unknown'}),/400/);
  const next=(await call('/api/tenant/me')).tenant.username;
  await post({action:'close',amount:215000,next});
  assert.equal((await read()).shifts.at(-1).difference,-1000);
  await post({action:'open',amount:214000});
  assert.equal((await read()).shifts.at(-1).handoverDifference,-1000);
}
