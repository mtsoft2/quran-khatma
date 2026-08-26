import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offersFor, isRestricted, BROKER_RESTRICTED } from '../src/config/monetization.ts';
import { getCountry } from '../src/lib/geo.ts';

const req = (headers: Record<string, string>) =>
  new Request('https://example.com/', { headers });

test('UK and EEA visitors never get broker offers', () => {
  for (const country of ['GB', 'DE', 'FR', 'BE', 'ES', 'IE', 'NO', 'IS', 'LI', 'CY']) {
    assert.equal(offersFor(country).brokers, false, `${country} should be restricted`);
    assert.equal(isRestricted(country), true);
  }
});

test('non-restricted visitors get broker offers', () => {
  for (const country of ['US', 'AE', 'SG', 'ZA', 'AU', 'CA', 'JP', 'BR']) {
    assert.equal(offersFor(country).brokers, true, `${country} should be allowed`);
  }
});

test('restricted visitors still get every non-broker offer', () => {
  const offers = offersFor('GB');
  assert.deepEqual(offers, {
    brokers: false, propFirms: true, software: true, infrastructure: true, ads: true,
  });
});

test('an unresolvable country fails closed', () => {
  assert.equal(offersFor(null).brokers, false);
  assert.equal(isRestricted(null), true);
});

test('reads the country from each supported edge header', () => {
  assert.equal(getCountry(req({ 'cf-ipcountry': 'US' })), 'US');
  assert.equal(getCountry(req({ 'x-vercel-ip-country': 'de' })), 'DE');
  assert.equal(getCountry(req({ 'cloudfront-viewer-country': 'GB' })), 'GB');
});

test('Cloudflare sentinel values are treated as unknown, not as countries', () => {
  // T1 = Tor exit node, XX = undeterminable. Both must fail closed.
  assert.equal(getCountry(req({ 'cf-ipcountry': 'T1' })), null);
  assert.equal(getCountry(req({ 'cf-ipcountry': 'XX' })), null);
  assert.equal(getCountry(req({})), null);
  assert.equal(offersFor(getCountry(req({ 'cf-ipcountry': 'T1' }))).brokers, false);
});

test('the restricted list covers all 27 EU member states', () => {
  const eu27 = [
    'AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IE','IT',
    'LV','LT','LU','MT','NL','PL','PT','RO','SK','SI','ES','SE',
  ];
  assert.equal(eu27.length, 27);
  for (const c of eu27) assert.ok(BROKER_RESTRICTED.has(c), `${c} missing`);
});
