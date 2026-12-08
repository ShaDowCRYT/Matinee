# 0005: Local ports and Docker project name

Status: Accepted
Date: 2026-12-08
Source: AGENTS.md section 2 (locked); PRD section 7 (Technical Stack)

## Context

Rota may run on the same development machine as Matinee, so both projects must be able to run at the same time without port or container-name collisions.

## Decision

- Docker Compose project name: `matinee`. Container names start with `matinee-`.
- Postgres: host port `5440`, bound to `127.0.0.1`.
- Redis: host port `6390`, bound to `127.0.0.1`.
- API: port `3100`.
- Expo (Metro): port `8082`.
- Banned ports: `5432`, `5433`, `6379`, `3000`, `3001`, `8081`.

## Why

Rota already uses the default ports (`5432`, `6379`, `3000`, `8081`). Distinct Matinee ports and a dedicated Compose project name let both apps run side by side without fighting over a port or sharing containers and volumes.

## Consequences

- Local `DATABASE_URL` points at `localhost:5440`; local `REDIS_URL` points at `localhost:6390`.
- Deployed services are unaffected (Neon, Upstash, Render).
- Docker ports stay on loopback, so nothing is exposed on the network.
