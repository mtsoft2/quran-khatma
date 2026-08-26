import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REGISTERS, registersFor, otherRegisters } from '../src/lib/registers.ts';

test('every register entry is complete and uses an https URL', () => {
  for (const r of REGISTERS) {
    assert.ok(r.id && r.authority && r.fullName && r.registerName, `incomplete: ${r.id}`);
    assert.ok(r.countries.length > 0, `${r.id} covers no country`);
    assert.match(r.url, /^https:\/\//, `${r.id} must use https`);
    for (const c of r.countries) {
      assert.match(c, /^[A-Z]{2}$/, `${r.id} has a malformed country code: ${c}`);
    }
  }
});

test('register ids are unique', () => {
  const ids = REGISTERS.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('resolves the right regulator for a visitor country', () => {
  assert.deepEqual(registersFor('GB').map((r) => r.id), ['fca']);
  assert.deepEqual(registersFor('CY').map((r) => r.id), ['cysec']);
  assert.deepEqual(registersFor('DE').map((r) => r.id), ['bafin']);
  // The UAE has three, by financial free zone.
  assert.deepEqual(registersFor('AE').map((r) => r.id).sort(), ['dfsa', 'fsra', 'sca']);
  // The US splits securities and retail forex across two bodies.
  assert.deepEqual(registersFor('US').map((r) => r.id).sort(), ['finra', 'nfa']);
});

test('EEA states without a listed national register fall back to ESMA', () => {
  for (const country of ['AT', 'SE', 'PT', 'NO', 'HR']) {
    const ids = registersFor(country).map((r) => r.id);
    assert.ok(ids.includes('esma'), `${country} should resolve to ESMA`);
  }
});

test('an unknown country resolves to no local register rather than a wrong one', () => {
  assert.deepEqual(registersFor(null), []);
  assert.deepEqual(registersFor('ZZ'), []);
});

test('local and other registers partition the full list without overlap', () => {
  for (const country of ['GB', 'AE', 'US', 'SE', null]) {
    const local = registersFor(country);
    const rest = otherRegisters(country);
    assert.equal(local.length + rest.length, REGISTERS.length, `bad partition for ${country}`);
    const overlap = local.filter((l) => rest.some((r) => r.id === l.id));
    assert.equal(overlap.length, 0, `overlap for ${country}`);
  }
});

test('every EU and EEA country the site restricts has a register to point at', () => {
  const eea = [
    'GB', 'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR',
    'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI',
    'ES', 'SE', 'NO', 'IS', 'LI',
  ];
  for (const country of eea) {
    assert.ok(registersFor(country).length > 0, `${country} has no register`);
  }
});
