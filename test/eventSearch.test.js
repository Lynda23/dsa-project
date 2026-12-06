import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import {
  createStore,
  createEvent,
  addTier,
  publishEvent,
  bookTickets,
  listEventSummaries,
} from '../src/domain/inventory.js';
import { filterEvents, sortEvents, searchEvents } from '../src/domain/eventSearch.js';
import { DomainError } from '../src/domain/errors.js';

const titles = (events) => events.map((e) => e.title);

describe('S05: event search, filtering and sorting', () => {
  let summaries;

  before(() => {
    const store = createStore();
    const make = (title, city, startsAt, tiers, { publish = true } = {}) => {
      const event = createEvent(store, { title, city, venue: `${city} Hall`, startsAt, organizerId: 'org' });
      const created = tiers.map((t) => addTier(store, event.id, t));
      if (publish) publishEvent(store, event.id);
      return { event, created };
    };

    make('Jazz Night', 'Lagos', '2026-12-10T19:00:00Z', [{ name: 'GA', priceCents: 3000, capacity: 50 }]);
    make('Tech Summit', 'Abuja', '2026-12-05T09:00:00Z', [
      { name: 'GA', priceCents: 10000, capacity: 100 },
      { name: 'VIP', priceCents: 25000, capacity: 10 },
    ]);
    make('Food Fair', 'Lagos', '2026-12-05T12:00:00Z', [{ name: 'Entry', priceCents: 0, capacity: 500 }]);
    const sold = make('Sold Out Gig', 'Ibadan', '2026-12-20T20:00:00Z', [
      { name: 'GA', priceCents: 5000, capacity: 2 },
    ]);
    bookTickets(store, sold.created[0].id, 'u1', 2);
    make('Secret Draft', 'Lagos', '2026-12-01T10:00:00Z', [{ name: 'GA', priceCents: 100, capacity: 5 }], {
      publish: false,
    });

    summaries = listEventSummaries(store);
  });

  it('hides drafts from the public list', () => {
    assert.equal(summaries.length, 4);
    assert.ok(!titles(summaries).includes('Secret Draft'));
  });

  it('summarises price and seats across tiers', () => {
    const summit = summaries.find((e) => e.title === 'Tech Summit');
    assert.equal(summit.minPriceCents, 10000);
    assert.equal(summit.seatsLeft, 110);
  });

  describe('filtering (S05 acceptance criteria)', () => {
    it('searches by text query ignoring case (e.g. JAZZ)', () => {
      const result = filterEvents(summaries, { q: 'JAZZ' });
      assert.deepEqual(titles(result), ['Jazz Night']);
    });

    it('filters by city ignoring case', () => {
      assert.deepEqual(titles(filterEvents(summaries, { city: 'lagos' })).sort(), ['Food Fair', 'Jazz Night']);
      assert.deepEqual(titles(filterEvents(summaries, { city: 'LAGOS' })).sort(), ['Food Fair', 'Jazz Night']);
    });

    it('by text in the venue', () => {
      assert.deepEqual(titles(filterEvents(summaries, { q: 'ibadan hall' })), ['Sold Out Gig']);
    });

    it('by maximum price, leaving out events without tiers and including free events', () => {
      assert.deepEqual(titles(filterEvents(summaries, { maxPriceCents: 3000 })).sort(), ['Food Fair', 'Jazz Night']);
      assert.deepEqual(titles(filterEvents(summaries, { maxPriceCents: 0 })), ['Food Fair']);

      const untiered = { id: 'u1', title: 'Untiered', city: 'Lagos', venue: 'Hall', startsAt: '2026-12-05T10:00:00Z', minPriceCents: null, seatsLeft: 0 };
      const filtered = filterEvents([...summaries, untiered], { maxPriceCents: 50000 });
      assert.ok(!titles(filtered).includes('Untiered'));
    });

    it('by date range: an event at 5 PM on 2026-12-05 is included when filtering up to 2026-12-05', () => {
      const eveningEvent = {
        id: 'e-eve',
        title: 'Evening Gala',
        city: 'Lagos',
        venue: 'Hall',
        startsAt: '2026-12-05T17:00:00Z',
        minPriceCents: 1000,
        seatsLeft: 50,
      };
      const result = filterEvents([...summaries, eveningEvent], { to: '2026-12-05' });
      assert.ok(titles(result).includes('Evening Gala'));
      assert.ok(titles(result).includes('Food Fair'));
      assert.ok(titles(result).includes('Tech Summit'));
    });

    it('can hide sold-out events with onlyAvailable', () => {
      assert.ok(!titles(filterEvents(summaries, { onlyAvailable: true })).includes('Sold Out Gig'));
    });

    it('handles an empty list cleanly', () => {
      assert.deepEqual(filterEvents([], { q: 'anything' }), []);
    });

    it('rejects a bad date or price that is not a whole number with VALIDATION', () => {
      assert.throws(() => filterEvents(summaries, { from: 'yesterday-ish' }), (err) => err instanceof DomainError && err.code === 'VALIDATION');
      assert.throws(() => filterEvents(summaries, { to: 'invalid-date' }), (err) => err instanceof DomainError && err.code === 'VALIDATION');
      assert.throws(() => filterEvents(summaries, { maxPriceCents: -5 }), (err) => err instanceof DomainError && err.code === 'VALIDATION');
      assert.throws(() => filterEvents(summaries, { maxPriceCents: 19.99 }), (err) => err instanceof DomainError && err.code === 'VALIDATION');
    });
  });

  describe('sorting (S05 acceptance criteria)', () => {
    it('by date (default), earliest first, and preserves title order on same day', () => {
      const sameDayEvents = [
        { id: '2', title: 'Zebra Meetup', city: 'Lagos', venue: 'V', startsAt: '2026-12-05T12:00:00Z', minPriceCents: 100, seatsLeft: 10 },
        { id: '1', title: 'Alpha Meetup', city: 'Lagos', venue: 'V', startsAt: '2026-12-05T12:00:00Z', minPriceCents: 100, seatsLeft: 10 },
        { id: '3', title: 'Morning Talk', city: 'Lagos', venue: 'V', startsAt: '2026-12-05T09:00:00Z', minPriceCents: 100, seatsLeft: 10 },
      ];
      const sorted = sortEvents(sameDayEvents, 'date');
      assert.deepEqual(titles(sorted), ['Morning Talk', 'Alpha Meetup', 'Zebra Meetup']);
    });

    it('by price, cheapest first, with unpriced events last', () => {
      const withUnpriced = [
        ...summaries,
        { id: 'u1', title: 'No Price Event', city: 'Lagos', venue: 'V', startsAt: '2026-12-01T12:00:00Z', minPriceCents: null, seatsLeft: 0 },
      ];
      const sorted = sortEvents(withUnpriced, 'price');
      assert.deepEqual(titles(sorted), ['Food Fair', 'Jazz Night', 'Sold Out Gig', 'Tech Summit', 'No Price Event']);
    });

    it('by availability, most seats first', () => {
      assert.deepEqual(titles(sortEvents(summaries, 'availability')), [
        'Food Fair',
        'Tech Summit',
        'Jazz Night',
        'Sold Out Gig',
      ]);
    });

    it('does not change the input array', () => {
      const copy = [...summaries];
      sortEvents(summaries, 'price');
      assert.deepEqual(summaries, copy);
    });

    it('handles an empty list cleanly', () => {
      assert.deepEqual(sortEvents([], 'date'), []);
    });

    it('rejects unknown sort keys with VALIDATION', () => {
      assert.throws(() => sortEvents(summaries, 'popularity'), (err) => err instanceof DomainError && err.code === 'VALIDATION');
      assert.throws(() => sortEvents(summaries, 'constructor'), (err) => err instanceof DomainError && err.code === 'VALIDATION');
    });
  });

  describe('searchEvents combined', () => {
    it('filters then sorts and does not change the original list', () => {
      const copy = [...summaries];
      const result = searchEvents(summaries, { city: 'Lagos' }, 'price');
      assert.deepEqual(titles(result), ['Food Fair', 'Jazz Night']);
      assert.deepEqual(summaries, copy);
    });

    it('returns empty array when no events match', () => {
      assert.deepEqual(searchEvents(summaries, { city: 'Kano' }), []);
    });
  });
});