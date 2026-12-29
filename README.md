# Argus Librarian

Argus Librarian is a self-hosted knowledge and project planning application. It includes a document library, research, newsletter, ideas, plans, projects, roadmaps, sprints and an agent integration bridge.

## Run locally

Requirements: Node.js 22.13+ and Docker with Docker Compose.

1. Run `npm run setup` to generate local credentials and owner settings in `.env`. Keep them private.
2. Run `docker compose up -d --build`.
3. Open [http://localhost:18128](http://localhost:18128).

The web interface binds to loopback by default. PostgreSQL and object storage use Docker volumes. Do not publish the service externally without reviewing authentication, TLS, network isolation, and backup requirements.

## Development and tests

`npm ci` installs dependencies using the lockfile. Run `npm run typecheck`, `npm test`, and `npm run build`. Playwright end-to-end tests require their browser setup and an appropriate test environment. Do not run destructive recovery or upgrade fixtures against a live workspace.

## Private data

Database records, uploaded documents, snapshots, local environment settings, and machine-specific Compose overrides are excluded. The setup utility generates new local credentials; never commit a real `.env` or a snapshot. Keep backups private and verify them before recovery.
