# 0011: TMDB image CDN (keyless) and server-built image URLs

Status: Accepted
Date: 2026-12-10
Source: Phase 2, TMDB backend for frontend (PRD API-7)

## Problem

The app needs poster/backdrop/profile images. TMDB image files are served from a separate image CDN that does not require an API key, but we must not leak the TMDB API credential and we must keep image sizing consistent.

## Decision

- The server builds full image URLs (in `providers/tmdb/mapper.ts`) using `TMDB_IMAGE_BASE_URL` and fixed sizes: posters `w342` (list) / `w500` (detail), backdrops `w780` (list) / `w1280` (detail), profiles `w185`.
- The app may load those image files directly from TMDB's public image CDN. This is the one allowed direct TMDB request (images only, no API key, public files) and is recorded here as required by API-7.
- The app never calls the TMDB API and never holds the TMDB credential. The credential is sent only as an `Authorization: Bearer` header from the server.

## Why

- Server-built URLs keep size choices in one place and keep the API response in Matinee's own shape.
- The image CDN is keyless/public, so no secret is exposed and no server proxying of image bytes is needed.
