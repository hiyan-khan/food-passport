import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { CONTINENT_COMMEMORATIVE_STAMPS, CONTINENT_REGION_THRESHOLDS, GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS, WORLD_EXPLORER_STAMP, evaluateCommemorativeAwards } from '../app/passport/collections.mjs';
import { claimPassport, createUserState, placeAward, pendingAwards, removeVisit } from '../app/passport/model.mjs';
import { accountSnapshot } from '../app/account/sync.mjs';

const enabled = { awards: { geographicRegionCommemorativeStamps: true, continentCommemorativeStamps: true, worldExplorationStamp: true } };
const disabled = { awards: { geographicRegionCommemorativeStamps: false, continentCommemorativeStamps: false, worldExplorationStamp: false } };

test('seven stable memorial IDs and exact 60 percent thresholds', () => {
  assert.deepEqual(CONTINENT_REGION_THRESHOLDS, { asia: 5, europe: 5, africa: 3, 'north-america': 5, 'south-america': 3, oceania: 3 });
  assert.equal(WORLD_EXPLORER_STAMP.awardId, 'world:explorer');
  assert.equal(new Set([...CONTINENT_COMMEMORATIVE_STAMPS, WORLD_EXPLORER_STAMP].map(s => s.awardId)).size, 7);
  assert.ok([...CONTINENT_COMMEMORATIVE_STAMPS, WORLD_EXPLORER_STAMP].every(s => s.artworkStatus === 'final-signoff' && s.approved));
});

test('continent and world awards issue only with candidate switches enabled', () => {
  const state = createUserState();
  for (const stamp of GEOGRAPHIC_REGION_COMMEMORATIVE_STAMPS) state.awards.push({ id: stamp.awardId, type: stamp.type, subjectId: stamp.subjectId, continentId: stamp.continentId });
  assert.deepEqual(evaluateCommemorativeAwards(state, { config: disabled, taxonomy: {} }), []);
  const awards = evaluateCommemorativeAwards(state, { config: enabled, taxonomy: {} });
  assert.equal(awards.filter(a => a.type === 'continent-commemorative').length, 6);
  assert.equal(awards.filter(a => a.type === 'world-commemorative').length, 1);
});

test('world award can be placed in an unlocked continent volume', () => {
  const state = claimPassport(createUserState(), { continentId: 'asia', config: enabled });
  state.awards.push({ id: 'world:explorer', type: 'world-commemorative', subjectId: 'explorer', continentId: null, status: 'pending' });
  assert.ok(pendingAwards(state, state.volumes[0]).some(a => a.id === 'world:explorer'));
  assert.equal(placeAward(state, { awardId: 'world:explorer', pageIndex: 0 }).placed, true);
  assert.ok(accountSnapshot(state).awards.some(a => a.id === 'world:explorer'));
});

test('a region award earned by two countries is revoked after a qualifying visit is removed', () => {
  const state = createUserState();
  const taxonomy = { continentIds: { Asia: 'asia' }, countries: [{ id: 'aa', productContinent: 'Asia' }, { id: 'bb', productContinent: 'Asia' }], geographicCountryMappings: [
    { countryId: 'aa', regionIds: ['east-asia'] }, { countryId: 'bb', regionIds: ['east-asia'] }
  ] };
  const rows = ['aa','bb'].map((id) => ({ id: `r-${id}`, name: id, country_id: id, operating_status: 'confirmed_open', release_status: 'verified' }));
  state.visits = [{ id: 'v-aa', restaurantId: 'r-aa' }, { id: 'v-bb', restaurantId: 'r-bb' }];
  state.awards = [
    { id: 'country:aa', type: 'country', subjectId: 'aa', continentId: 'asia', sourceVisitId: 'v-aa' },
    { id: 'country:bb', type: 'country', subjectId: 'bb', continentId: 'asia', sourceVisitId: 'v-bb' },
    { id: 'geo-region:east-asia', type: 'geographic-region', subjectId: 'east-asia', continentId: 'asia', sourceVisitId: 'v-bb' }
  ];
  assert.ok(evaluateCommemorativeAwards({ ...state, awards: state.awards.slice(0,2) }, { config: enabled, taxonomy, rows }).some(a => a.id === 'geo-region:east-asia'));
  const removed = removeVisit(state, 'v-aa', { rows, taxonomy, config: enabled });
  assert.ok(removed.removedAwards.some(a => a.id === 'geo-region:east-asia'));
  assert.ok(!removed.state.awards.some(a => a.id === 'geo-region:east-asia'));
});

test('assets exist with PNG and WebP signatures and production flags remain off', async () => {
  const manifest = JSON.parse(await readFile(new URL('../assets/passports/commemorative/epic-legendary-manifest.json', import.meta.url)));
  assert.equal(manifest.items.length, 7);
  assert.equal(manifest.status, 'final-signoff');
  for (const item of manifest.items) {
    const path = `../assets/passports/commemorative/${item.id === 'world' ? 'world' : 'continents'}/${item.id}`;
    const png = await readFile(new URL(`${path}.png`, import.meta.url));
    const webp = await readFile(new URL(`${path}.webp`, import.meta.url));
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    assert.equal(webp.subarray(8, 12).toString(), 'WEBP');
    assert.equal(png.readUInt32BE(16), 1024);
    assert.equal(png.readUInt32BE(20), 1024);
    assert.equal(createHash('sha256').update(png).digest('hex'), item.sha256);
    assert.equal(createHash('sha256').update(webp).digest('hex'), item.webpSha256);
    assert.equal(item.productionEnabled, false);
    assert.equal(item.artworkStatus, 'final-signoff');
    assert.equal(item.artworkText, 'english-only');
    assert.ok(item.japanese && item.chinese && item.english);
  }
  const gold = manifest.items.find(item => item.id === 'world').goldVariant;
  assert.equal(createHash('sha256').update(await readFile(new URL('../assets/passports/commemorative/world/world-antique-gold.png', import.meta.url))).digest('hex'), gold.sha256);
  assert.equal(createHash('sha256').update(await readFile(new URL('../assets/passports/commemorative/world/world-antique-gold.webp', import.meta.url))).digest('hex'), gold.webpSha256);
  const config = JSON.parse(await readFile(new URL('../app/passport/config.json', import.meta.url)));
  assert.equal(config.awards.continentCommemorativeStamps, false);
  assert.equal(config.awards.worldExplorationStamp, false);
});
