import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_EVENT_ZONE, googleEventZone, isRegionZone } from '@k5/contracts/google-event-zone';

test('only zones named after a place count as the device zone', () => {
  for (const zone of ['America/Sao_Paulo', 'America/Argentina/Buenos_Aires', 'Europe/Lisbon', 'America/Port-au-Prince']) assert.equal(isRegionZone(zone), true, zone);
  for (const zone of ['GMT', 'UTC', 'Etc/GMT', 'Etc/GMT+3', 'Etc/UTC', '', '  ', 'Lugar/Inexistente', null, undefined]) assert.equal(isRegionZone(zone), false, String(zone));
});

test('a device that reports GMT gets the chosen calendar zone, as the web', () => {
  assert.equal(googleEventZone({ device: 'GMT', calendar: 'America/Manaus' }), 'America/Manaus');
  assert.equal(googleEventZone({ device: 'Etc/UTC', calendar: 'Europe/Lisbon' }), 'Europe/Lisbon');
});

test('without a region from the device or the calendar, the default zone is used', () => {
  assert.equal(DEFAULT_EVENT_ZONE, 'America/Sao_Paulo');
  assert.equal(googleEventZone({ device: 'GMT', calendar: null }), DEFAULT_EVENT_ZONE);
  assert.equal(googleEventZone({ device: 'GMT', calendar: 'Lugar/Inexistente' }), DEFAULT_EVENT_ZONE);
  assert.equal(googleEventZone({ device: '', calendar: undefined }), DEFAULT_EVENT_ZONE);
  assert.equal(googleEventZone({}), DEFAULT_EVENT_ZONE);
});

test('a device in a real region keeps its own zone, ahead of the calendar', () => {
  assert.equal(googleEventZone({ device: 'America/Recife', calendar: 'America/Sao_Paulo' }), 'America/Recife');
  assert.equal(googleEventZone({ device: ' Europe/Lisbon ', calendar: null }), 'Europe/Lisbon');
});

test('an event keeps the zone Google has for it, even when the device reports GMT', () => {
  assert.equal(googleEventZone({ event: 'Asia/Tokyo', device: 'GMT', calendar: 'America/Sao_Paulo' }), 'Asia/Tokyo');
  assert.equal(googleEventZone({ event: 'UTC', device: 'America/Sao_Paulo' }), 'UTC');
  assert.equal(googleEventZone({ event: null, device: 'GMT', calendar: 'America/Manaus' }), 'America/Manaus');
  assert.equal(googleEventZone({ event: 'Lugar/Inexistente', device: 'GMT', calendar: 'America/Manaus' }), 'America/Manaus');
});

test('every answer is a zone Intl accepts', () => {
  for (const device of ['GMT', 'UTC', '', 'America/Sao_Paulo']) {
    for (const calendar of [null, 'GMT', 'America/Manaus', 'Lugar/Inexistente']) {
      const zone = googleEventZone({ device, calendar });
      assert.doesNotThrow(() => new Intl.DateTimeFormat('en-US', { timeZone: zone }), `${device} / ${calendar} -> ${zone}`);
    }
  }
});
