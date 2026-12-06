
# Build 1

## Prompt 1: Build 1 domain core (docs/build-1.md)
- **What I asked:** Create `src/domain/errors.js`, `src/domain/ids.js`, `src/domain/waitlistQueue.js`, `src/domain/inventory.js`, `scripts/demo.js`, and `scripts/benchmark-lookup.js` with `"type": "module"` and npm scripts.
- **What came back:** In-memory domain logic (events, tiers, bookings, waitlist, errors, IDs), FIFO linked-list queue, benchmark and demo scripts.
- **What was wrong (or "nothing"):** In `src/domain/ids.js`, the reference generator was originally named `referenceCode` instead of `newReference`; exported `newReference` and kept `referenceCode` as an alias for backwards compatibility.

