import { test } from 'node:test';
import assert from 'node:assert/strict';

test('row isolation, rollback and concurrent writes', {skip: !process.env.METRO_TEST_DATABASE_URL}, async () => {
  const { default: pg } = await import('pg');
  const db = new pg.Client({connectionString: process.env.METRO_TEST_DATABASE_URL});
  await db.connect();
  try {
    const {rows} = await db.query('SELECT id FROM venues ORDER BY id LIMIT 2');
    assert.equal(rows.length, 2);
    const [a,b] = rows.map(r => r.id);
    assert.equal((await db.query('SELECT * FROM documents')).rowCount,0);
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.venue',$1,true)",[a]);
    assert.equal((await db.query('SELECT * FROM documents WHERE venue_id=$1',[b])).rowCount,0);
    assert.equal((await db.query('UPDATE documents SET body=body WHERE venue_id=$1',[b])).rowCount,0);
    await assert.rejects(db.query("INSERT INTO documents VALUES ($1,'probe','[]')",[b]),{code:'42501'});
    await db.query('ROLLBACK');
    await assert.rejects(db.query('SELECT * FROM legacy_archive'),{code:'42501'});
    process.env.DATABASE_URL = process.env.METRO_TEST_DATABASE_URL;
    const {workspace,readDocument,saveDocument} = await import('./database.mjs');
    const before = await workspace(a,()=>readDocument('products.json'));
    await assert.rejects(workspace(a,async () => {
      await saveDocument('products.json',[{title:'rollback'}]);
      throw new Error('forced rollback');
    },true),/forced rollback/);
    assert.deepEqual(await workspace(a,()=>readDocument('products.json')),before);
    const other = await workspace(b,()=>readDocument('products.json'));
    await Promise.all(Array.from({length:12},(_,i)=>workspace(a,async () => {
      const list = await readDocument('products.json');
      await saveDocument('products.json',[...list,{title:String(i)}]);
    },true)));
    assert.equal((await workspace(a,()=>readDocument('products.json'))).length,before.length+12);
    assert.deepEqual(await workspace(b,()=>readDocument('products.json')),other);
  } finally {
    await db.end();
  }
});
