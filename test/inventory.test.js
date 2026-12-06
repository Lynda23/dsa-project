import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  createStore,
  createEvent,
  addTier,
  publishEvent,
  unpublishEvent,
  listEventSummaries,
  bookTickets,
  cancelBooking,
  joinWaitlist,
  offerNextOnWaitlist,
  findBookingByReference,
  seatsLeft,
} from '../src/domain/inventory.js';
import { DomainError } from '../src/domain/errors.js';

const throwsCode = (fn, code) =>
  assert.throws(fn, (error) => error instanceof DomainError && error.code === code);

describe('inventory', () => {
  let store;
  let event;
  let tier;

  beforeEach(() => {
    store = createStore();
    event = createEvent(store, {
      title: 'Test Event',
      city: 'Lagos',
      startsAt: '2026-12-05T17:00:00Z',
      organizerId: 'org-1',
    });
    tier = addTier(store, event.id, { name: 'General', priceCents: 2500, capacity: 3 });
  });

  describe('S02 & S03: creating events and tiers', () => {
    it('starts events as drafts and not on public list (S02)', () => {
      assert.equal(event.status, 'draft');
      assert.ok(event.id);
      const publicSummaries = listEventSummaries(store, { publishedOnly: true });
      assert.equal(publicSummaries.length, 0);
    });

    it('rejects a missing title or city, a bad date and bad numbers without saving (S02, S03)', () => {
      const initialCount = store.events.size;
      throwsCode(() => createEvent(store, { title: ' ', city: 'x', startsAt: '2026-12-05' }), 'VALIDATION');
      throwsCode(() => createEvent(store, { title: 'x', city: ' ', startsAt: '2026-12-05' }), 'VALIDATION');
      throwsCode(() => createEvent(store, { title: 'x', city: 'x', startsAt: 'nope' }), 'VALIDATION');
      assert.equal(store.events.size, initialCount);
      throwsCode(() => addTier(store, event.id, { name: 'x', priceCents: 19.99, capacity: 5 }), 'VALIDATION');
      throwsCode(() => addTier(store, event.id, { name: 'x', priceCents: 100, capacity: 0 }), 'VALIDATION');
      throwsCode(() => addTier(store, event.id, { name: 'x', priceCents: -50, capacity: 10 }), 'VALIDATION');
    });

    it('saves a tier with 0 sold and capacity seats left (S03)', () => {
      const general = addTier(store, event.id, { name: 'General', priceCents: 500000, capacity: 100 });
      assert.equal(general.sold, 0);
      assert.equal(seatsLeft(general), 100);
    });

    it('rejects adding a tier to a non-existent event (S03)', () => {
      throwsCode(() => addTier(store, 'unknown-id', { name: 'VIP', priceCents: 1000, capacity: 10 }), 'NOT_FOUND');
    });
  });

  describe('S04: publishing and unpublishing events', () => {
    it('publishes a draft event with tiers and adds it to public list', () => {
      publishEvent(store, event.id);
      assert.equal(event.status, 'published');
      const publicSummaries = listEventSummaries(store, { publishedOnly: true });
      assert.equal(publicSummaries.length, 1);
      assert.equal(publicSummaries[0].id, event.id);
    });

    it('cannot publish an event with no tiers (INVALID_STATE)', () => {
      const empty = createEvent(store, { title: 'Empty', city: 'Abuja', startsAt: '2026-12-06' });
      throwsCode(() => publishEvent(store, empty.id), 'INVALID_STATE');
      assert.equal(empty.status, 'draft');
    });

    it('unpublishes a published event back to draft and removes from public list', () => {
      publishEvent(store, event.id);
      assert.equal(event.status, 'published');
      unpublishEvent(store, event.id);
      assert.equal(event.status, 'draft');
      const publicSummaries = listEventSummaries(store, { publishedOnly: true });
      assert.equal(publicSummaries.length, 0);
    });

    it('rejects unpublishing an event that is not published (INVALID_STATE)', () => {
      assert.equal(event.status, 'draft');
      throwsCode(() => unpublishEvent(store, event.id), 'INVALID_STATE');
    });
  });

  describe('S06: booking', () => {
    it('reduces the seats left and prices in whole cents', () => {
      const booking = bookTickets(store, tier.id, 'ada', 2);
      assert.equal(booking.amountCents, 5000);
      assert.equal(booking.status, 'pending');
      assert.equal(seatsLeft(tier), 1);
    });

    it('rejects a booking bigger than the seats left, and changes nothing', () => {
      bookTickets(store, tier.id, 'ada', 2);
      throwsCode(() => bookTickets(store, tier.id, 'bayo', 2), 'SOLD_OUT');
      assert.equal(seatsLeft(tier), 1);
    });

    it('lets the last ticket be booked, then reports sold out', () => {
      bookTickets(store, tier.id, 'ada', 3);
      assert.equal(seatsLeft(tier), 0);
      throwsCode(() => bookTickets(store, tier.id, 'bayo', 1), 'SOLD_OUT');
    });

    it('validates the quantity (0, negative, fractional, or > 10)', () => {
      for (const bad of [0, -1, 1.5, 11, '2', undefined]) {
        throwsCode(() => bookTickets(store, tier.id, 'ada', bad), 'VALIDATION');
      }
    });

    it('finds a booking by its reference code', () => {
      const booking = bookTickets(store, tier.id, 'ada', 1);
      assert.match(booking.reference, /^[A-Z2-9]{8}$/);
      assert.equal(findBookingByReference(store, booking.reference), booking);
      assert.equal(findBookingByReference(store, 'NOPE0000'), undefined);
    });
  });

  describe('cancelling', () => {
    it('gives the seats back', () => {
      const booking = bookTickets(store, tier.id, 'ada', 2);
      cancelBooking(store, booking.reference);
      assert.equal(seatsLeft(tier), 3);
      assert.equal(booking.status, 'cancelled');
    });

    it('cannot be done twice (seats are released once)', () => {
      const booking = bookTickets(store, tier.id, 'ada', 2);
      cancelBooking(store, booking.reference);
      throwsCode(() => cancelBooking(store, booking.reference), 'INVALID_STATE');
      assert.equal(seatsLeft(tier), 3);
    });
  });

  describe('waitlist', () => {
    it('only opens when the tier cannot satisfy the request', () => {
      throwsCode(() => joinWaitlist(store, tier.id, 'ada', 1), 'NOT_SOLD_OUT');
      bookTickets(store, tier.id, 'bayo', 3);
      assert.deepEqual(joinWaitlist(store, tier.id, 'ada', 1), { position: 1 });
      assert.deepEqual(joinWaitlist(store, tier.id, 'chidi', 1), { position: 2 });
    });

    it('offers seats first come, first served', () => {
      const booking = bookTickets(store, tier.id, 'bayo', 3);
      joinWaitlist(store, tier.id, 'ada', 1);
      joinWaitlist(store, tier.id, 'chidi', 1);
      assert.equal(offerNextOnWaitlist(store, tier.id), undefined, 'no seats yet');
      cancelBooking(store, booking.reference);
      assert.equal(offerNextOnWaitlist(store, tier.id).userId, 'ada');
      assert.equal(offerNextOnWaitlist(store, tier.id).userId, 'chidi');
    });
  });
});