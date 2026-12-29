import { Client } from 'minio'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
export const bucket = 'argus-library'
export function storageClient() {
  const { S3_HOST, S3_ACCESS_KEY, S3_SECRET_KEY } = process.env
  if (!S3_HOST || !S3_ACCESS_KEY || !S3_SECRET_KEY)
    throw new Error('Missing local object storage settings')
  return new Client({
    endPoint: S3_HOST,
    port: Number(process.env.S3_PORT ?? 9000),
    useSSL: false,
    accessKey: S3_ACCESS_KEY,
    secretKey: S3_SECRET_KEY,
    region: 'us-east-1',
    pathStyle: true,
  })
}
export async function prepareBucket(client: Client) {
  for (let attempt = 1; ; attempt++) {
    try {
      if (!(await client.bucketExists(bucket))) await client.makeBucket(bucket, 'us-east-1')
      const key = 'system/workspace-marker'
      try {
        await client.statObject(bucket, key)
      } catch (err: any) {
        if (!['NotFound', 'NoSuchKey', 'NoSuchObject'].includes(err.code)) throw err
        await client.putObject(bucket, key, Buffer.from(randomUUID()))
      }
      return await client.statObject(bucket, key)
    } catch (error) {
      if (attempt >= 25) throw error
      await delay(1250)
    }
  }
}
