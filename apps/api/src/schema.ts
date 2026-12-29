import { pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
const primary = () => uuid('id').primaryKey().defaultRandom()
const created = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
export const owners = pgTable('owners', {
  id: primary(),
  login: text().notNull().unique(),
  displayName: text('display_name').notNull(),
  passwordDigest: text('password_digest').notNull(),
  createdAt: created(),
})
export const workspaces = pgTable('workspaces', {
  id: primary(),
  ownerId: uuid('owner_id')
    .references(() => owners.id)
    .notNull()
    .unique(),
  name: text().notNull(),
  createdAt: created(),
})
export const sessions = pgTable('sessions', {
  id: primary(),
  ownerId: uuid('owner_id')
    .references(() => owners.id, { onDelete: 'cascade' })
    .notNull(),
  tokenDigest: text('token_digest').notNull().unique(),
  createdAt: created(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
})
