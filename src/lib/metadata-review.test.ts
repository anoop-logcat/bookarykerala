import { describe, it, expect } from 'vitest';
import { metadataPatch, groupCopies } from './metadata-review';
import type { IsbnDetails } from './isbn';
const details: IsbnDetails = { isbn: '9789364872737', title: 'Publisher title', author: 'Author', publisher: 'DC Books', pages: '120', year: '2024', language: '', genre: '', description: '', coverUrl: '', source: 'DC Books' };
describe('staff metadata choices', () => {
  it('changes only explicitly selected fields', () => expect(metadataPatch(details, ['pages'])).toEqual({ pages: 120 }));
  it('keeps everything when no field is selected', () => expect(metadataPatch(details, [])).toEqual({}));
  it('never erases data for missing publisher fields', () => expect(metadataPatch(details, ['description', 'language', 'cover_url'])).toEqual({}));
  it('rejects invalid numeric metadata', () => expect(() => metadataPatch({ ...details, pages: 'about 120' }, ['pages'])).toThrow());
});

import { enrichArea, inMetadataQueue } from './metadata-review';
const found = { found: { isbn: '9789364872737', coverUrl: 'https://dcbookstore.com/c.jpg', description: 'A story.' } };
describe('Enrich areas', () => {
  it('moves a book whose publisher data was already used to Used, even without a saved flag', () => {
    expect(enrichArea({ cover_url: 'https://dcbookstore.com/c.jpg' }, found, { complete: true })).toBe('used');
    expect(enrichArea({ isbn: '978-93-6487-273-7' }, found, { complete: true })).toBe('used');
  });
  it('keeps unused publisher data in Data found', () => expect(enrichArea({ cover_url: null }, found, { complete: true })).toBe('found'));
  it('honours the shared Used and Done marks', () => {
    expect(enrichArea({}, found, { used: true, complete: true })).toBe('used');
    expect(enrichArea({}, null, { done: true, complete: true })).toBe('done');
  });
  it('allows used data to be marked Done without losing its used history', () => {
    expect(enrichArea({}, found, { used: true, done: true, complete: true })).toBe('done');
    expect(enrichArea({}, found, { used: true, done: false, complete: true })).toBe('used');
  });
  it('separates not found from not yet checked', () => {
    expect(enrichArea({}, null, { complete: true })).toBe('missing');
    expect(enrichArea({}, undefined, { complete: false })).toBe('waiting');
    expect(enrichArea({}, 'error', { complete: false })).toBe('waiting');
  });
});

describe('Metadata work queues', () => {
  it('puts only unused same-title and writer matches in Exact match', () => {
    expect(inMetadataQueue('exact', 'found', 'verified')).toBe(true);
    expect(inMetadataQueue('exact', 'found', 'review')).toBe(false);
    expect(inMetadataQueue('exact', 'used', 'verified')).toBe(false);
  });
  it('requires review for missing or conflicting writers', () => {
    expect(inMetadataQueue('review', 'found', 'review')).toBe(true);
    expect(inMetadataQueue('review', 'found', 'conflict')).toBe(true);
    expect(inMetadataQueue('review', 'found', 'verified')).toBe(false);
  });
  it('keeps used and done books out of the active found queue', () => {
    expect(inMetadataQueue('found', 'used', 'verified')).toBe(false);
    expect(inMetadataQueue('found', 'done', 'review')).toBe(false);
    expect(inMetadataQueue('used', 'used')).toBe(true);
    expect(inMetadataQueue('done', 'done')).toBe(true);
  });
  it('shows unchecked and completed books in All', () => {
    expect(inMetadataQueue('all', 'waiting')).toBe(true);
    expect(inMetadataQueue('all', 'used')).toBe(true);
    expect(inMetadataQueue('all', 'done')).toBe(true);
  });
});

describe('one entry per title', () => {
  it('treats copies with the same title and writer as one title, ignoring case and spacing', () => {
    const groups = groupCopies([
      { id: 'a', title: 'Poru', author: 'Anand' }, { id: 'b', title: ' poru ', author: 'ANAND' }, { id: 'c', title: 'Poru', author: 'Someone else' },
    ]);
    expect([...groups.values()].map(g => g.map(r => r.id))).toEqual([['a', 'b'], ['c']]);
  });
  it('never merges books without a title or writer', () => {
    expect(groupCopies([{ id: 'a', title: '', author: 'X' }, { id: 'b', title: '', author: 'X' }]).size).toBe(2);
  });
});
