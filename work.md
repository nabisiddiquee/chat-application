# Work Done (this session)

Branch: `feature/group-chat-and-ui-polish`
PR: https://github.com/nabisiddiquee/chat-application/pull/1

## Project setup
- Verified full-stack dev environment: Spring Boot backend (port 8082) + Angular frontend (port 4200) + local MySQL
- Added missing `MESSAGE_ENCRYPTION_SECRET` env var (backend wouldn't boot without it) and synced it into the IntelliJ run config
- Opened frontend in VS Code, backend in IntelliJ

## Message delivery/read ticks (1-1 chat)
- Added `deliveredStatus` to messages; set true automatically if receiver is online at send time
- Added bulk "mark delivered" sweep when a user reconnects (covers messages sent while they were offline)
- Real-time read/delivery receipts broadcast over WebSocket (`/topic/read-receipts/{id}`, `/topic/delivery-receipts/{id}`)
- Frontend ticks: single ✓ (sent) → double ✓✓ gray (delivered) → double ✓✓ blue/cyan (read), updating live with no reload
- Fixed: chat-list preview was showing raw encrypted ciphertext instead of decrypted message text

## Multi-file upload
- Backend: new `/api/messages/files` endpoint accepting up to 100 files per message (was 1 file max)
- Each file becomes its own message bubble; optional caption attaches to the last file
- Raised `multipart.max-request-size` to 500MB to support large batches
- Frontend: multi-select file input, removable chip per selected file

## Group chat (was previously ~0% wired on the frontend)
- Backend: added missing `DELETE /api/groups/{groupId}/members/{userId}` endpoint
- Backend: group messages are now encrypted at rest (were plaintext before)
- Backend: group list now carries last-message preview (text/time/sender)
- Frontend: new `group.ts` API service, real group list loaded from backend (replaced hardcoded fake "Backend Team"/"Angular Squad" entries)
- Frontend: real group messaging — send/receive live over WebSocket (`/topic/groups/{groupId}`)
- Frontend: Create Group modal (name + member picker)
- Frontend: Group Info modal — member list with admin badges, add/remove members (admin-only)
- Sender name shown above received messages in group view

## Typing indicator
- Diagnosed and fixed: indicator only fired once per typing burst (no resend); now re-sends every ~2.5s while actively typing, so one dropped WebSocket message can't cause a missed indicator
- Fixed a latent ordering bug: switching chats/tabs mid-type could send the "stopped typing" signal to the wrong chat
- Built group typing indicator from scratch (didn't exist before): backend `/app/group-typing` STOMP handler with membership validation, broadcast to `/topic/group-typing/{groupId}`, frontend wiring to match 1-1 behavior

## UI professional redesign
- Removed all decorative/playful emoji across login, register, and dashboard (floating emoji, emoji button labels, emoji field icons)
- Replaced with a consistent set of clean outline SVG icons (mail, lock, user, search, phone, video, paperclip, send, logout, etc.)
- New favicon (vector chat-bubble icon, both `.svg` and `.ico`), updated browser tab title to "ChatConnect"
- Changed offline-status color from red to neutral gray (red reserved for real alerts)
- Fixed a CSS specificity bug causing message timestamp/ticks to stack on separate lines

## Other fixes
- Added internet-connectivity check before sending a message/file (blocks with a clear error when offline instead of a silent failed request)
- Fixed message composer: long unbroken text (no spaces) was being clipped with no visual indication it was scrollable — added a visible slim scrollbar

## Git
- Committed all of the above to `feature/group-chat-and-ui-polish` (excluded throwaway test upload artifacts)
- Pushed branch and opened PR #1
