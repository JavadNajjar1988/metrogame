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
    assert.ok(res.ok, path + ' ' + res.status);
    return res.json();
  }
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
    if(role!=='manager') await assert.rejects(call(admin+'subscriptions/none',{status:'active'},'PATCH'),/403/);
    token=adminToken;
    await call(admin+'team/'+id,{active:false},'PATCH');
    token=login.token;
    await assert.rejects(call(admin+'state'),/401/);
    token=adminToken;
  }
  const access='/api/tenant/access';
  let previous;
  for (const id of [1, 2]) {
    const q = await call(admin + 'public/inquiries', {
      customerName:'Test Owner', centerName:'Club ' + id, phone:'0912000000' + id, city:'Test', planId:'gold',
    });
    const result = await call(admin + 'requests/' + q.requestId, {pipelineStage:'won',paymentVerified:true}, 'PATCH');
    const {tenant, initialPassword} = result.provisionedPanel;
    await call('/api/tenant/login', {username:tenant.username, password:initialPassword, slug:tenant.slug});
    assert.equal((await call('/bundle.json'))['cashPay.json'].length, 0);
    await call('/process.php', {tableNumber:'1',consoleType:'ps50',priceType:'one_player_price'});
    await call('/finish_session.php', {tableNumber:'1',playedSeconds:'600',gameCost:'10400'});
    const pay = {tableNumber:'1',operationId:'a'.repeat(32),method:'cash',expectedPayable:'10000'};
    await Promise.all([call('/settle_invoice.php',pay),call('/settle_invoice.php',pay)]);
    const ledger = await call('/cashPay.json');
    assert.equal(ledger.length,1);
    assert.equal(ledger[0].gameTotal,10000);
    const owner=cookie;
    const slug=tenant.slug;
    if (previous) await assert.rejects(call('/api/tenant/login',{...previous,slug}),/401/);
    for (const role of ['operator','cashier','accountant','manager']) {
      const login={slug,username:'test_'+role,password:randomUUID()};
      await call(access,{...login,action:'create',role});
      const member=(await call(access)).members.find(m=>m.role===role);
      await call('/api/tenant/login',login);
      if(role==='operator') previous=login;
      assert.equal((await call(access)).role,role);
      assert.equal((await call(access)).members.length,0);
      await assert.rejects(call(access,{action:'edit',id:member.id,role:'manager'}),/403/);
      const bundle=await call('/bundle.json');
      if(['operator','cashier'].includes(role)) {
        assert.ok(!bundle['cashPay.json']);
        await assert.rejects(call('/cashPay.json'),/403/);
      } else assert.equal(bundle['cashPay.json'].length,1);
      if(role==='accountant') await assert.rejects(call('/process.php',{}),/403/);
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
    const current=(await call(access)).sessions.find(x=>x.current);
    assert.ok(current);
    if(id===1) {
      await call(access,{action:'revoke',id:current.id});
      await assert.rejects(call('/bundle.json'),/401/);
    }
    if(id===2) {
      await call(admin+'subscriptions/'+tenant.subscriptionId,{status:'expired'},'PATCH');
      await assert.rejects(call('/bundle.json'),/401/);
    }
    await call('/api/tenant/logout', {});
    assert.equal((await fetch(origin + '/bundle.json')).status,401);
  }
});
