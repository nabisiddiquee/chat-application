# Worklog

Running log of work done on the Real-Time Chat Application, grouped by date.
See `README.md` for the phase/feature plan this work maps to.

## 2026-06-27
- Added project roadmap docs (`f43463e`)
- Initialized Spring Boot backend project (`bd987d8`)

## 2026-06-28
- Added base user auth (`bcfebfb`)
- Switched database config to environment variables (`89975c5`)
- Added JWT authentication (`de174dc`)
- Added user list and search APIs (`a8d4cee`)
- Added one-to-one message APIs (`1e87f57`)
- Added chat list API (`9370f8e`)
- Added WebSocket real-time messaging setup (`74d9df2`)

## 2026-06-29
- Iterated on WebSocket real-time messaging setup (`3a34697`, `49a83a6`)
- Added online/offline WebSocket status (`db8ff11`)

## 2026-06-30
- Added WebSocket typing indicator (`732a790`)
- Added group chat backend APIs (`fc80129`)

## 2026-07-01
- Initialized Angular frontend project (`736063c`)

## 2026-07-05
- Added ChatConnect login and register frontend (`3a4b9e2`)
- Added dashboard shell UI (`65cd491`)
- Fixed live online/offline status display in dashboard (`57c362a`)
- Integrated one-to-one chat messages (`ad8a929`)

## 2026-07-06
- Added realtime one-to-one messaging (`4f7586d`)
- Added realtime file sharing with view and download (`c506a27`)

## 2026-07-09
- Added Angular typing indicator (`b12bdc6`)

## 2026-07-10
- Added message text encryption (`5174bef`)

## 2026-07-11
- Added deployment-ready environment configuration (`40380f9`)
- Made backend database and port config deployment ready (`6c5fbd5`)

## 2026-07-12
- Added message text encryption (`8854b53`)

## Status snapshot (as of last entry)
- **Phase 1 — Auth**: done (register, login, JWT, Angular route guards)
- **Phase 2 — One-to-one chat**: done (user list, realtime messaging, message history, file sharing, text encryption)
- **Phase 3 — Group chat**: backend APIs done; frontend group UI not yet confirmed
- **Phase 4 — Chat enhancements**: online/offline status and typing indicator done (backend + frontend); unread count, user/group search UI, and profile avatar initials still to verify/build
- **Phase 5 — Voice/video call**: not started

## Next up
- Confirm/build group chat frontend UI
- Unread message count
- Search users/groups UI
- WebRTC voice/video call (signaling + UI)
