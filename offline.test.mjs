
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {runWithDataDir,runAction,readData,floorSnapshot} from './backend.mjs';
import {notifyReply} from './notifications.mjs';

test('20 active tables, 30 minute outage, pause, replay and delayed billing',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'metro-floor-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  let time=1800000000;
  t.mock.method(Date,'now',()=>time*1000);
  const actor={username:'test',role:'owner',syncKey:randomUUID()};
  await runWithDataDir(dir,async()=>{
    const post=(name,body)=>runAction(name+'.php',new URLSearchParams(body),actor);
    await post('console_costs',{optionsRadios:'ps4',optionsRadios_title:'PS4',priceForOne:120000,
      priceForTwo:150000,priceForThree:180000,priceForFour:200000});
    for(let i=1;i<=20;i++){
      await post('process',{tableNumber:i,consoleType:'ps4',priceType:'one_player_price'});
      await post('timing',{tableNumber:i});
    }
    const snapshot=await floorSnapshot(actor.syncKey);
    assert.equal(snapshot.rows.length,20);
    const {scope,at}=snapshot;
    time+=1800;
    for(const {table} of snapshot.rows){
      const batch=JSON.stringify({id:randomUUID(),scope,at,table,proof:snapshot.proofs[table],
        events:[{kind:'pause',time:at+300},{kind:'resume',time:at+600},{kind:'finish',time:at+1500}]});
      assert.ok((await post('offline-sync',{batch})).synced);
      assert.ok((await post('offline-sync',{batch})).duplicate);
    }
    const games=Object.values(await readData('game_temporary.json'));
    assert.equal(games.length,20);
    for(const rows of games){
      assert.equal(rows.length,1);
      assert.equal(rows[0].playedSeconds,1200);
      assert.equal(rows[0].gameCost,40000);
    }
  });
});

test('disabled by default, simulated SMS and email acceptance, rejection and note privacy',async()=>{
  const customer={phone:'09120000000',email:'owner@example.invalid'};
  const ticket={id:'T-8',messages:[{kind:'reply',body:'private'}]};
  const env={METRO_SMS_URL:'https://sms.invalid/',METRO_SMS_TOKEN:'test',
    METRO_EMAIL_URL:'https://email.invalid/',METRO_EMAIL_TOKEN:'test'};
  const sent=[];
  const mock=async(url,options)=>{
    sent.push(JSON.parse(options.body));
    assert.equal(options.headers.Authorization,'Bearer test');
    assert.equal(options.redirect,'error');
    return {ok:url.includes('sms')};
  };
  assert.deepEqual(await notifyReply(customer,ticket,{},mock),[]);
  assert.deepEqual(await notifyReply(customer,ticket,env,mock),[true,false]);
  assert.deepEqual(sent.map(s=>s.to),[customer.phone,customer.email]);
  assert.ok(sent.every(s=>s.text.includes('T-8')&&!s.text.includes('private')));
  ticket.messages.push({kind:'internal_note'});
  await notifyReply(customer,ticket,env,mock);
  assert.equal(sent.length,2);
});
