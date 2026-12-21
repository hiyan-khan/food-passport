import assert from 'node:assert/strict';
import test from 'node:test';
import { accountSnapshot, reconcileAccount } from '../app/account/sync.mjs';
import { createUserState, removeVisit } from '../app/passport/model.mjs';

const enabled = { awards: { geographicRegionCommemorativeStamps: true, continentCommemorativeStamps: true, worldExplorationStamp: true } };
const row = (country) => ({ id: `r-${country}`, name: `Restaurant ${country}`, country_id: country, operating_status: 'confirmed_open', release_status: 'verified' });
const taxonomy = { continentIds: { Asia: 'asia' }, countries: ['aa','bb'].map(id => ({ id, productContinent: 'Asia' })),
  geographicCountryMappings: ['aa','bb'].map(countryId => ({ countryId, regionIds: ['east-asia'] })) };

test('cloud merge does not restore a locally revoked regional award', () => {
  const base = createUserState();
  base.visits = [{ id: 'v-aa', restaurantId: 'r-aa' }, { id: 'v-bb', restaurantId: 'r-bb' }];
  base.awards = [
    { id: 'country:aa', type: 'country', subjectId: 'aa', continentId: 'asia', sourceVisitId: 'v-aa', status: 'pending' },
    { id: 'country:bb', type: 'country', subjectId: 'bb', continentId: 'asia', sourceVisitId: 'v-bb', status: 'pending' },
    { id: 'geo-region:east-asia', type: 'geographic-region', subjectId: 'east-asia', continentId: 'asia', sourceVisitId: 'v-bb', status: 'pending' }
  ];
  base.volumes = [{ id: 'volume-asia', number: 1, continentId: 'asia', themeId: 'asia', pageCount: 1, pageIds: ['page-1'], activePage: 0 }];
  base.awards[2].status = 'placed';
  base.awards[2].placementId = 'old-placement';
  base.placements = [{ id: 'old-placement', awardId: base.awards[2].id, volumeId: 'volume-asia', pageId: 'page-1', pageIndex: 0, x: .4, y: .5 }];
  const partial = removeVisit(base, 'v-aa', { rows: [row('aa')], taxonomy, config: enabled }).state;
  assert.equal(partial.awards.some(a => a.id === 'geo-region:east-asia'), true);
  const local = removeVisit(base, 'v-aa', { rows: [row('aa'), row('bb')], taxonomy, config: enabled }).state;
  assert.equal(local.awards.some(a => a.id === 'geo-region:east-asia'), false);
  const merged = reconcileAccount(accountSnapshot(base), accountSnapshot(local), accountSnapshot(base));
  // A stale snapshot cannot restore a revoked generation.
  assert.equal(merged.awards.some(a => a.id === 'geo-region:east-asia'), false);
  assert.ok(merged.visitTombstones.includes('v-aa'));
  assert.equal(merged.placements.length, 0);
  assert.equal(merged.memorialRevocations.length, 1);
  assert.equal(merged.awards.some(award => award.id === 'country:aa'), false);
  const stale = reconcileAccount(accountSnapshot(base), accountSnapshot(base), merged);
  assert.equal(stale.awards.some(a => a.id === 'geo-region:east-asia'), false);
  const reearned = { ...local, visits: [...local.visits, { id: 'v-new', restaurantId: 'r-aa' }], awards: [
    ...local.awards, { ...base.awards[0], sourceVisitId: 'v-new' },
    { ...base.awards[2], sourceVisitId: 'v-new', status: 'pending', placementId: null }
  ] };
  const restored = reconcileAccount(merged, accountSnapshot(reearned), merged);
  assert.equal(restored.awards.filter(a => a.id === 'geo-region:east-asia').length, 1);
  assert.equal(restored.awards.find(a => a.id === 'geo-region:east-asia').sourceVisitId, 'v-new');
  const afterStale = reconcileAccount(accountSnapshot(base), accountSnapshot(base), restored);
  assert.equal(afterStale.awards.find(a => a.id === 'geo-region:east-asia').sourceVisitId, 'v-new');
  assert.equal(afterStale.placements.length, 0);
});

test('merged concurrent support retains an uncommitted memorial generation and its placement', () => {
  const extended = {
    ...taxonomy, countries: ['aa', 'bb', 'cc'].map(id => ({ id, productContinent: 'Asia' })),
    geographicCountryMappings: ['aa', 'bb', 'cc'].map(countryId => ({ countryId, regionIds: ['east-asia'] }))
  };
  const rows = ['aa', 'bb', 'cc'].map(row);
  const base = createUserState();
  base.visits = ['aa', 'bb'].map(id => ({ id: 'v-' + id, restaurantId: 'r-' + id }));
  base.awards = ['aa', 'bb'].map(id => ({ id: 'country:' + id, type: 'country', subjectId: id,
    continentId: 'asia', status: 'pending', sourceVisitId: 'v-' + id }));
  base.awards.push({ id: 'geo-region:east-asia', type: 'geographic-region', subjectId: 'east-asia', continentId: 'asia',
    status: 'placed', placementId: 'prior-stamp', sourceVisitId: 'v-bb' });
  base.volumes = [{ id: 'asia', continentId: 'asia', themeId: 'asia', number: 1, pageCount: 1, pageIds: ['p'], activePage: 0 }];
  base.placements = [{ id: 'prior-stamp', awardId: 'geo-region:east-asia', volumeId: 'asia', pageId: 'p', pageIndex: 0, x: .5, y: .5 }];
  const deleted = removeVisit(base, 'v-aa', { rows, taxonomy: extended, config: enabled }).state;
  assert.equal(deleted.memorialRevocations.length, 1);
  const other = { ...base, visits: [...base.visits, { id: 'v-cc', restaurantId: 'r-cc' }], awards: [
    ...base.awards, { id: 'country:cc', type: 'country', subjectId: 'cc', continentId: 'asia', status: 'pending', sourceVisitId: 'v-cc' }
  ] };
  const context = { rows, taxonomy: extended, config: enabled, now: '2026-12-20T00:00:00Z' };
  const reconciled = reconcileAccount(accountSnapshot(base), accountSnapshot(deleted), accountSnapshot(other), context);
  assert.equal(reconciled.memorialRevocations, undefined);
  assert.equal(reconciled.awards.find(a => a.id === 'geo-region:east-asia').placementId, 'prior-stamp');
  assert.equal(reconciled.placements[0].id, 'prior-stamp');

  // Once a revocation actually reached the cloud, restoring eligibility must
  // create a new generation and must not restore the previous stamp placement.
  const reearned = reconcileAccount(accountSnapshot(base), accountSnapshot(other), accountSnapshot(deleted), context);
  assert.equal(reearned.memorialRevocations.length, 1);
  assert.equal(reearned.awards.find(a => a.id === 'geo-region:east-asia').status, 'pending');
  assert.equal(reearned.placements.length, 0);
  assert.equal(reearned.awards.filter(a => a.id === 'geo-region:east-asia').length, 1);
});

test('independently qualifying visits issue exactly one memorial after merging', () => {
  const base = createUserState();
  const half = id => ({ ...base, visits: [{ id: 'v-' + id, restaurantId: 'r-' + id }], awards: [
    { id: 'country:' + id, type: 'country', subjectId: id, continentId: 'asia', sourceVisitId: 'v-' + id, status: 'pending' }
  ] });
  const context = { rows: ['aa','bb'].map(row), taxonomy, config: enabled, now: '2026-12-20T00:00:00Z' };
  const merged = reconcileAccount(accountSnapshot(base), accountSnapshot(half('aa')), accountSnapshot(half('bb')), context);
  assert.equal(merged.awards.filter(a => a.id === 'geo-region:east-asia').length, 1);
  const repeated = reconcileAccount(merged, merged, merged, context);
  assert.equal(repeated.awards.filter(a => a.id === 'geo-region:east-asia').length, 1);
  const incomplete = reconcileAccount(accountSnapshot(base), accountSnapshot(half('aa')), accountSnapshot(half('bb')), { ...context, rows: [row('aa')] });
  assert.equal(incomplete.awards.some(a => a.id === 'geo-region:east-asia'), false);
  const disabled = reconcileAccount(accountSnapshot(base), accountSnapshot(half('aa')), accountSnapshot(half('bb')), { ...context, config: {} });
  assert.equal(disabled.awards.some(a => a.id === 'geo-region:east-asia'), false);
});

test('two individually harmless deletions revoke the memorial once combined', () => {
  const extended = { ...taxonomy,
    countries: ['aa','bb','cc'].map(id => ({ id, productContinent: 'Asia' })),
    geographicCountryMappings: ['aa','bb','cc'].map(countryId => ({ countryId, regionIds: ['east-asia'] })) };
  const base = createUserState();
  base.visits = ['aa','bb','cc'].map(id => ({ id: 'v-' + id, restaurantId: 'r-' + id }));
  base.awards = ['aa','bb','cc'].map(id => ({ id: 'country:' + id, type: 'country', subjectId: id,
    continentId: 'asia', status: 'pending', sourceVisitId: 'v-' + id }));
  base.awards.push({ id: 'geo-region:east-asia', type: 'geographic-region', subjectId: 'east-asia', continentId: 'asia',
    status: 'pending', sourceVisitId: 'v-cc' });
  const context = { rows: ['aa','bb','cc'].map(row), taxonomy: extended, config: enabled };
  const local = removeVisit(base, 'v-aa', context).state;
  const remote = removeVisit(base, 'v-bb', context).state;
  assert.equal(local.awards.some(a => a.id === 'geo-region:east-asia'), true);
  assert.equal(remote.awards.some(a => a.id === 'geo-region:east-asia'), true);
  const merged = reconcileAccount(accountSnapshot(base), accountSnapshot(local), accountSnapshot(remote), context);
  assert.equal(merged.awards.some(a => a.id === 'geo-region:east-asia'), false);
  assert.equal(merged.memorialRevocations.length, 1);
  assert.equal(merged.memorialRevocations[0].visitId, 'v-aa');
});
