import { AsyncLocalStorage } from 'node:async_hooks';
import { buildEmptyTenantDataDefaults } from './JS/tenant-provisioning.mjs';

export const databaseEnabled = Boolean(process.env.DATABASE_URL);
const context = new AsyncLocalStorage();
const pool = databaseEnabled ? new (await import('pg')).default.Pool({
  connectionString: process.env.DATABASE_URL, max: 12, connectionTimeoutMillis: 5000,
}) : null;
pool?.on('error', error => console.error('Database connection lost', error.code));

export async function transaction(fn, readOnly = false) {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
    const result = await context.run(client, fn);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { discard = true; }
    throw error;
  } finally {
    client.release(discard);
  }
}

export async function readControl() {
  const client = context.getStore();
  const sql = 'SELECT body FROM platform WHERE singleton';
  const result = await (client || pool).query(client ? sql + ' FOR UPDATE' : sql);
  if (!result.rowCount) throw new Error('Platform data has not been migrated');
  return result.rows[0].body;
}

export async function saveControl(store) {
  const client = context.getStore();
  const tenants=store.tenants || [];
  if (tenants.length) {
    const inserted=await client.query(
      'INSERT INTO venues(id,slug) SELECT * FROM unnest($1::text[],$2::text[]) ON CONFLICT(id) DO NOTHING RETURNING id',
      [tenants.map(t=>t.id),tenants.map(t=>t.slug)]);
    for (const {id} of inserted.rows) {
      await client.query("SELECT set_config('app.venue', $1, true)", [id]);
      await client.query('INSERT INTO documents(venue_id,name,body) SELECT $1,key,value FROM jsonb_each($2::jsonb)',
        [id,JSON.stringify(buildEmptyTenantDataDefaults())]);
    }
  }
  await client.query('UPDATE platform SET body=$1 WHERE singleton', [JSON.stringify(store)]);
}

export async function workspace(id, fn, write = false) {
  if (!id) throw new Error('Missing venue');
  return transaction(async () => {
    const client = context.getStore();
    await client.query("SELECT set_config('app.venue', $1, true)", [id]);
    const venue = await client.query('SELECT id FROM venues WHERE id=$1' + (write ? ' FOR UPDATE' : ''), [id]);
    if (!venue.rowCount) throw new Error('Unknown venue');
    return fn();
  }, !write);
}

export async function readDocument(name) {
  const result = await context.getStore().query('SELECT body FROM documents WHERE name=$1', [name]);
  if (result.rowCount !== 1) throw new Error('Missing workspace document: ' + name);
  return result.rows[0].body;
}

export async function saveDocument(name, value) {
  const result = await context.getStore().query('UPDATE documents SET body=$2 WHERE name=$1',
    [name, JSON.stringify(value)]);
  if (result.rowCount !== 1) throw new Error('Workspace update failed');
}

export async function sessionStore(id) {
  const result=await pool.query(`
    SELECT t-'history' tenant, s-'invoices' subscription, c customer
    FROM platform p CROSS JOIN LATERAL jsonb_array_elements(p.body->'tenants') t
    LEFT JOIN LATERAL jsonb_array_elements(p.body->'subscriptions') s ON s->>'id'=t->>'subscriptionId'
    LEFT JOIN LATERAL jsonb_array_elements(p.body->'customers') c ON c->>'id'=t->>'customerId'
    WHERE t->>'id'=$1 LIMIT 1`,[id]);
  const row=result.rows[0];
  return {tenants:row?[row.tenant]:[],subscriptions:row?.subscription?[row.subscription]:[],customers:row?.customer?[row.customer]:[]};
}

export async function insertAttachment(venue, name, data) {
  const client = context.getStore();
  await client.query("SELECT set_config('app.venue',$1,true)", [venue]);
  await client.query('INSERT INTO documents(venue_id,name,body) VALUES($1,$2,$3)',
    [venue,name,JSON.stringify(data)]);
}

export async function syncLedger(){
  const result=await context.getStore().query("SELECT body FROM documents WHERE name='.sync.json'");
  return result.rows[0]?.body;
}
export async function saveLedger(value){
  await context.getStore().query(
    "INSERT INTO documents(venue_id,name,body) VALUES(current_setting('app.venue'),'.sync.json',$1) ON CONFLICT(venue_id,name) DO UPDATE SET body=EXCLUDED.body",
    [JSON.stringify(value)]);
}
