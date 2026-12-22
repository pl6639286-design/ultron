# Security Specification — ULTRON-OS Chat History & Memory

## 1. Data Invariants
- Every `Conversation`, `Message`, and `MemoryItem` lives strictly under `/users/{userId}/...`.
- Only the verified authenticated owner (`request.auth != null && request.auth.token.email_verified == true && request.auth.uid == userId`) can read, list, create, update, or delete their own records.
- `ownerId` and `createdAt` are immutable on every update.
- `createdAt` and `updatedAt` must match server `request.time`.
- Every `Message` must reference an existing parent `Conversation` belonging to the same `userId`.
- Document IDs must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
- Every string field has strict `.size()` bounds matching `firebase-blueprint.json`.
- No shadow/extra fields are allowed on create or update (`keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`).

## 2. Adversarial Payloads ("Dirty Dozen")
1. Unauthenticated read of `/users/alice/conversations/c1` -> DENIED.
2. Authenticated `bob` reading `/users/alice/memories/m1` -> DENIED.
3. Unverified email user creating `/users/bob/memories/m1` -> DENIED.
4. Spoofed `ownerId: "alice"` when `request.auth.uid == "bob"` -> DENIED.
5. Extra ghost field `{ isAdmin: true }` on memory create -> DENIED.
6. Updating `ownerId` on an existing conversation -> DENIED.
7. Updating `createdAt` on an existing memory -> DENIED.
8. Client-spoofed past timestamp for `updatedAt` (`!= request.time`) -> DENIED.
9. Oversized `content` string (> 400 chars on memory, > 4000 chars on message) -> DENIED.
10. Invalid document ID containing spaces or special characters (`../hack`) -> DENIED.
11. Creating a `Message` with mismatched `conversationId` or non-existent parent conversation -> DENIED.
12. `list` query by `bob` on `/users/alice/conversations` -> DENIED.
