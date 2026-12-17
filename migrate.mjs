import pg from 'pg';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { buildEmptyTenantDataDefaults, isValidTenantSlug } from './JS/tenant-provisioning.mjs';

const root = process.env.IMPORT_DIR || '/source';
const client = new pg.Client({ connectionString: process.env.IMPORT_DATABASE_URL });
async function load(path) {
  return JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''));
}
async function check(sql, params, expected) {
  const { rows } = await client.query(sql, params);
  if (rows.length !== 1 || !isDeepStrictEqual(rows[0].body, expected)) {
    throw new Error('Data mismatch during migration');
  }
}
await client.connect();
try {
  await client.query('BEGIN');
  await client.query('LOCK TABLE platform IN ACCESS EXCLUSIVE MODE');
  const files = await readdir(root);
  if (files.includes('.pending-write.json')) throw new Error('Resolve pending transaction first');
  const store = await load(join(root, 'control-center-data.json'));
  if (!Array.isArray(store.team)) throw new Error('Invalid platform store');
  await check('INSERT INTO platform(body) VALUES ($1) RETURNING body', [JSON.stringify(store)], store);
  const slugs = new Set();
  for (const tenant of store.tenants || []) {
    if (!isValidTenantSlug(tenant.slug)) throw new Error('Invalid slug');
    slugs.add(tenant.slug);
    await client.query('INSERT INTO venues VALUES ($1,$2)', [tenant.id, tenant.slug]);
    const dir = join(root, 'tenants', tenant.slug);
    const names = await readdir(dir);
    const defaults = buildEmptyTenantDataDefaults();
    if (names.some(name => !Object.hasOwn(defaults, name))) throw new Error('Unknown tenant file');
    for (const [name, fallback] of Object.entries(defaults)) {
      const value = names.includes(name) ? await load(join(dir, name)) : fallback;
      await check('INSERT INTO documents VALUES ($1,$2,$3) RETURNING body',
        [tenant.id, name, JSON.stringify(value)], value);
    }
  }
  if (files.includes('tenants') && (await readdir(join(root,'tenants'))).some(slug => !slugs.has(slug))) {
    throw new Error('Unassigned tenant directory');
  }
  for (const name of files.filter(n => n !== 'control-center-data.json' && n !== 'tenants')) {
    if (!name.endsWith('.json')) throw new Error('Unexpected legacy file');
    const value = await load(join(root, name));
    await check('INSERT INTO legacy_archive VALUES ($1,$2) RETURNING body', [name, JSON.stringify(value)], value);
  }
  await client.query('COMMIT');
  console.log('Verified migration', files.length, 'source entries', slugs.size, 'venues');
} catch (error) {
  await client.query('ROLLBACK');
  console.error(error.message.split('\n')[0]);
  process.exitCode = 1;
} finally {
  await client.end();
}
