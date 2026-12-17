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
  token = (await call(admin + 'auth/claim', { username:'testadmin', passcode:randomUUID() })).token;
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
    await call('/api/tenant/logout', {});
    assert.equal((await fetch(origin + '/bundle.json')).status,401);
  }
});
