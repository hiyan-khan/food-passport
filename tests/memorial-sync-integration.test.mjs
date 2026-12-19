import assert from 'node:assert/strict';
import test from 'node:test';
import { accountSnapshot, reconcileAccount } from '../app/account/sync.mjs';
import { createUserState, removeVisit } from '../app/passport/model.mjs';

const enabled = { awards: { geographicRegionCommemorativeStamps: true, continentCommemorativeStamps: true, worldExplorationStamp: true } };
const row = (country) => ({ id: `r-${country}`, name: `Restaurant ${country}`, country_id: country, operating_status: 'confirmed_open', release_status: 'verified' });
const taxonomy = { continentIds: { Asia: 'asia' }, countries: ['aa','bb'].map(id => ({ id, productContinent: 'Asia' })),
  geographicCountryMappings: ['aa','bb'].map(countryId => ({ countryId, regionIds: ['east-asia'] })) };

test('diagnostic: cloud merge restores a locally revoked regional award', () => {
  const base = createUserState();
  base.visits = [{ id: 'v-aa', restaurantId: 'r-aa' }, { id: 'v-bb', restaurantId: 'r-bb' }];
  base.awards = [
    { id: 'country:aa', type: 'country', subjectId: 'aa', continentId: 'asia', sourceVisitId: 'v-aa', status: 'pending' },
    { id: 'country:bb', type: 'country', subjectId: 'bb', continentId: 'asia', sourceVisitId: 'v-bb', status: 'pending' },
    { id: 'geo-region:east-asia', type: 'geographic-region', subjectId: 'east-asia', continentId: 'asia', sourceVisitId: 'v-bb', status: 'pending' }
  ];
  const local = removeVisit(base, 'v-aa', { rows: [row('aa'), row('bb')], taxonomy, config: enabled }).state;
  assert.equal(local.awards.some(a => a.id === 'geo-region:east-asia'), false);
  const merged = reconcileAccount(accountSnapshot(base), accountSnapshot(local), accountSnapshot(base));
  // This assertion records the existing unsafe result. DeepSeek's account
  // integration should invert it after adding explicit memorial revocation.
  assert.equal(merged.awards.some(a => a.id === 'geo-region:east-asia'), true);
  assert.ok(merged.visitTombstones.includes('v-aa'));
});
