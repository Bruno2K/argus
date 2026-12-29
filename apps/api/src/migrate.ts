import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Pool } from 'pg'
import { resolve } from 'node:path'
import { eq } from 'drizzle-orm'
import { owners, workspaces } from './schema'
export const migrationsFolder = resolve(__dirname, '../../../db/migrations')
export function connect() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('Set DATABASE_URL before starting the API.')
  const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 4000 })
  // pg evicts idle clients automatically when PostgreSQL restarts.
  pool.on('error', () =>
    console.warn('Idle database connection closed. The next request will reconnect.')
  )
  return pool
}
export async function prepare(pool: Pool, hash: string, folder = migrationsFolder) {
  if (!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(hash)) throw new Error('Run the local owner setup.')
  const client = await pool.connect()
  try {
    await client.query('select pg_advisory_lock(18128001)')
    const db = drizzle(client)
    await migrate(db, { migrationsFolder: folder })
    await db.transaction(async (tx) => {
      const [owner] = await tx
        .insert(owners)
        .values({ login: 'bruno', displayName: 'Bruno', passwordDigest: hash })
        .onConflictDoNothing()
        .returning({ id: owners.id })
      if (owner) await tx.insert(workspaces).values({ name: 'Personal library', ownerId: owner.id })
      else {
        const [existing] = await tx
          .select({ id: workspaces.id })
          .from(owners)
          .innerJoin(workspaces, eq(owners.id, workspaces.ownerId))
          .where(eq(owners.login, 'bruno'))
        if (!existing) throw new Error('Incomplete workspace. Check your local backup.')
      }
    })
  } finally {
    client.release(true)
  }
}
if (require.main === module) {
  const pool = connect()
  prepare(pool, process.env.OWNER_DIGEST ?? '')
    .finally(() => pool.end())
    .catch((e) => {
      console.error(e.message)
      process.exitCode = 1
    })
}
