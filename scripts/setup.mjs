import { existsSync, writeFileSync } from 'node:fs'
import { scryptSync, randomBytes } from 'node:crypto'
if (existsSync('.env')) {
  console.log('Local settings already exist. Retaining the current owner and keys.')
  process.exit(0)
}
const random = () => randomBytes(24).toString('hex')
const password = randomBytes(15).toString('base64url')
const salt = randomBytes(16).toString('hex')
const key = scryptSync(password, salt, 64, { N: 65536, r: 8, p: 1, maxmem: 96 * 1024 * 1024 }).toString(
  'hex'
)
writeFileSync(
  '.env',
  [
    'POSTGRES_PASSWORD=' + random(),
    'S3_ACCESS_KEY=' + random().slice(0, 18),
    'S3_SECRET_KEY=' + random(),
    'OWNER_DIGEST=' + salt + ':' + key,
    '',
  ].join('\n'),
  { flag: 'wx', mode: 0o600 }
)
console.log(
  '\nSave your private sign-in now. The password appears once.\nUsername    bruno\nPassword    ' +
    password +
    '\n'
)
