import {test} from 'node:test';
import assert from 'node:assert/strict';
import {effective,bill} from './billing.mjs';

test('expiry boundary, grace-free access and late renewal',()=>{
  const now=Date.parse('2026-01-01T00:00:00Z');
  const sub={status:'active',endsAt:new Date(now).toISOString(),planId:'gold'};
  assert.equal(effective(sub,now-1),'expiring');
  assert.equal(effective(sub,now),'expired');
  assert.equal(effective({...sub,endsAt:null},now),'expired');
  const start=now+86400000;
  const run=body=>bill({requests:[],subscriptions:[sub]},sub,body,'admin',start);
  run({action:'issue',planId:'gold',amount:500,days:10});
  const invoiceId=sub.invoices[0].id;
  run({action:'verify',amount:500,reference:'12345',invoiceId});
  assert.equal(effective(sub,start),'expired');
  run({action:'apply',invoiceId});
  assert.equal(Date.parse(sub.startsAt),start);
  assert.equal(effective(sub,start),'active');
  assert.equal(effective(sub,start+10*86400000),'expired');
});
