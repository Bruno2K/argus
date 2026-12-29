const { connect } = require(process.cwd() + '/apps/api/dist/migrate')
const { storageClient, bucket } = require(process.cwd() + '/apps/api/dist/storage')
async function probe() {
  const db = connect()
  try {
    const { rows } = await db.query(
      "SELECT workspaces.id FROM workspaces JOIN owners ON owner_id = owners.id WHERE login='bruno'"
    )
    const storage = storageClient()
    const marker = await storage.statObject(bucket, 'system/workspace-marker')
    if (rows.length !== 1 || !marker.etag) throw Error('No persisted marker or workspace')
    const check = await fetch(
      'http://' + process.env.S3_HOST + ':9000/' + bucket + '/system/workspace-marker'
    )
    if (![401, 403].includes(check.status)) throw Error('Storage privacy check failed')
    console.log(rows[0].id, marker.etag)
  } finally {
    await db.end()
  }
}
probe().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
