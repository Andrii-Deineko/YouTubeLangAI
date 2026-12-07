# LangAI Deployment Guide

This directory contains the Dockerfiles, Nginx reverse-proxy configuration, and Docker Compose stack for running `@langai/server` and `@langai/web-portal` together with PostgreSQL and MinIO.

## Services Overview

| Service | Container Port | Host Port | Purpose |
| --- | --- | --- | --- |
| `postgres` | `5432` | internal | Primary PostgreSQL 16 database (`pg_data` volume) |
| `minio` | `9000` / `9001` | `9000` / `9001` | S3-compatible media storage and console (`minio_data` volume) |
| `server` | `4000` | `4000` | Fastify API server (`@langai/server`), health check at `/health` |
| `web-portal` | `80` | `4173` | Nginx serving `@langai/web-portal` SPA and proxying `/api/` to `server:4000` |

## Local Development with Docker Compose

1. Create your local environment file from the template:

   ```bash
   cp deploy/.env.example deploy/.env
   ```

2. Edit `deploy/.env` and set strong values for `POSTGRES_PASSWORD`, `MINIO_ROOT_PASSWORD`, and `JWT_SECRET`.

3. Build and start the full stack from the `deploy/` directory:

   ```bash
   cd deploy
   docker compose up --build
   ```

   Or run in detached mode:

   ```bash
   cd deploy
   docker compose up --build -d
   ```

4. Verify the running services:
   - Web Portal: `http://localhost:4173`
   - API Health: `http://localhost:4000/health`
   - MinIO Console: `http://localhost:9001`

5. Stop the stack (keeping database and media volumes):

   ```bash
   cd deploy
   docker compose down
   ```

## Automated VPS Deployment via GitHub Actions

The workflow at `.github/workflows/deploy-and-release.yml` automates verification, container publishing, VPS deployment, and extension packaging:

- **`verify`**: Runs on every push to `main`, `v*` tag, or manual dispatch. Executes `pnpm typecheck`, `pnpm lint`, `pnpm test`, and builds `@langai/server`, `@langai/web-portal`, and `@langai/extension`.
- **`docker-publish`**: Runs after `verify` on `main` pushes and `v*` tags. Builds and pushes `ghcr.io/<owner>/langai-server` and `ghcr.io/<owner>/langai-web-portal` to GitHub Container Registry.
- **`deploy-vps`**: Runs after `docker-publish` on `main` pushes when the `VPS_HOST` secret is configured. Connects to the VPS over SSH and runs `docker compose pull && docker compose up -d --remove-orphans`.
- **`release-extension`**: Runs after `verify`. Builds `@langai/extension`, archives `packages/extension/dist` into `langai-extension.zip`, uploads it as a workflow artifact, and attaches it to a GitHub Release on `v*` tags.

### Required VPS Preparation

1. Install Docker Engine and the Docker Compose plugin (`docker compose`) on the VPS.
2. Create the deployment directory on the VPS (for example, `/opt/langai/deploy`) and copy `deploy/docker-compose.yml` and a configured `deploy/.env` into it.
3. Set `SERVER_IMAGE` and `WEB_IMAGE` in the VPS `.env` to match your repository owner on GHCR:

   ```dotenv
   SERVER_IMAGE=ghcr.io/<github-owner>/langai-server:latest
   WEB_IMAGE=ghcr.io/<github-owner>/langai-web-portal:latest
   ```

4. If your GHCR packages are private, authenticate Docker on the VPS with a read-packages token (`docker login ghcr.io`).

### Required GitHub Repository Secrets

Configure the following secrets in **Settings -> Secrets and variables -> Actions** to enable `deploy-vps`:

| Secret | Required | Description |
| --- | --- | --- |
| `VPS_HOST` | Yes (to enable deploy) | Hostname or IP address of the target VPS |
| `VPS_USER` | Yes (when `VPS_HOST` is set) | SSH username on the VPS |
| `VPS_SSH_KEY` | Yes (when `VPS_HOST` is set) | Private SSH key authorized on the VPS |
| `VPS_PORT` | No (default `22`) | SSH port on the VPS |
| `VPS_DEPLOY_PATH` | No (default `/opt/langai/deploy`) | Path on the VPS containing `docker-compose.yml` and `.env` |
