import type pg from 'pg';

export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function transact<T>(
  pool: pg.Pool,
  work: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => { discard = true; });
    throw error;
  } finally {
    client.release(discard);
  }
}

// Keep the inventory independent from the vault schema and R2 configuration.
export function schemaInstaller(key: number, ddl: string) {
  const pending = new WeakMap<pg.Pool, Promise<void>>();
  return (pool: pg.Pool) => {
    let ready = pending.get(pool);
    if (!ready) {
      ready = transact(pool, async (client) => {
        await client.query('SELECT pg_advisory_xact_lock(42420, $1::integer)', [key]);
        await client.query(ddl);
      }).catch((error) => {
        pending.delete(pool);
        throw error;
      });
      pending.set(pool, ready);
    }
    return ready;
  };
}
