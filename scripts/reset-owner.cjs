// Local operator recovery. Run inside the api container with "node -" from /app.
const { connect } = require(process.cwd() + '/apps/api/dist/migrate')
const { encodePassword } = require(process.cwd() + '/apps/api/dist/password')
const { randomBytes } = require('node:crypto')
async function reset() {
  const db = connect()
  const client = await db.connect()
  try {
    const password = randomBytes(15).toString('base64url')
    await client.query('begin')
    const changed = await client.query(
      "update owners set password_digest=$1 where login='bruno' returning id",
      [await encodePassword(password)]
    )
    if (changed.rowCount !== 1) throw Error('No local owner.')
    await client.query('update sessions set revoked_at=now() where owner_id=$1 and revoked_at is null', [
      changed.rows[0].id,
    ])
    await client.query('commit')
    console.log(
      'Local owner password replaced. Store it now.\nUsername    bruno\nPassword    ' + password
    )
  } catch (e) {
    await client.query('rollback')
    throw e
  } finally {
    client.release()
    await db.end()
  }
}
reset().catch(() => {
  console.error('Could not reset the local owner. Check the API and database.')
  process.exitCode = 1
})
