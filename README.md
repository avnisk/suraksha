# Suraksha — Women Safety & Emergency Response Platform

This repository contains the Android application and the P2 backend service.

## Project layout

- `app/` — existing Android Kotlin / Jetpack Compose application.
- `backend/` — Node.js REST + WebSocket API, PostgreSQL/Prisma schema, SMS/FCM adapters, OTP authentication, trip monitoring, anonymous reports, moderation and admin analytics.

## Start the backend

Follow [`backend/README.md`](backend/README.md) for the complete setup, environment variables, admin bootstrap, API examples and testing steps.

Quick start:

```bash
cd backend
docker compose up -d
cp .env.example .env
npm install
npm run prisma:generate
npx prisma migrate deploy
npm run dev
```

Health check: `GET http://localhost:8080/health`.

The Android UI in this starter archive remains the original local SOS prototype. The new backend is available as a separate service; the current Compose screen has not yet been wired to its OTP and alert endpoints. Use the API reference in `backend/README.md` for Postman/API testing and subsequent Android integration.
