import { startNews } from './news/editions'
import { buildApp } from './app'
import { connect, prepare } from './migrate'
import { bucket, prepareBucket, storageClient } from './storage'
async function main() {
  const pool = connect()
  const storage = storageClient()
  const origin = process.env.APP_ORIGIN ?? 'http://127.0.0.1:18128'
  await prepare(pool, process.env.OWNER_DIGEST ?? '')
  await prepareBucket(storage)
  const stopNews = await startNews(pool)
  const app = await buildApp({
    pool,
    origin,
    checkStorage: () => storage.statObject(bucket, 'system/workspace-marker'),
  })
  await app.listen(Number(process.env.API_PORT ?? 3100), process.env.API_BIND ?? '127.0.0.1')
  console.log('Private workspace API ready')
  const stop = async () => {
    stopNews()
    await app.close()
    await pool.end()
  }
  process.once('SIGTERM', stop)
  process.once('SIGINT', stop)
}
main().catch((error) => {
  console.error('Startup failed:', error.code ?? error.name, error.message)
  process.exit(1)
})
