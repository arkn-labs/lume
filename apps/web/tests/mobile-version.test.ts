import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { isBelowMinimum, isStoreUrl, isVersion, mobileVersionPolicy } from '@k5/contracts/mobile-version';
import { GET } from '../src/app/api/mobile/version/route';

const SETTINGS = ['MOBILE_MIN_VERSION_IOS', 'MOBILE_MIN_VERSION_ANDROID', 'MOBILE_STORE_URL_IOS', 'MOBILE_STORE_URL_ANDROID'] as const;
const PLAY_STORE = 'https://play.google.com/store/apps/details?id=software.lume.app';

/** Answers the route with only these settings in the environment, and puts the environment back after the test. */
async function answerWith(t: TestContext, settings: Partial<Record<(typeof SETTINGS)[number], string>>) {
  const previous = SETTINGS.map(name => [name, process.env[name]] as const);
  t.after(() => {
    for (const [name, value] of previous) {
      if (value === undefined) Reflect.deleteProperty(process.env, name); else process.env[name] = value;
    }
  });
  for (const name of SETTINGS) Reflect.deleteProperty(process.env, name);
  Object.assign(process.env, settings);
  const logged = t.mock.method(console, 'error', () => undefined);
  const response = GET();
  return { response, body: mobileVersionPolicy.parse(await response.json()), logged: logged.mock.callCount() };
}

test('a version is refused only when it is older than the minimum, compared number by number', () => {
  const cases: Array<[version: string, minimum: string, refused: boolean]> = [
    ['0.1.0', '0.0.0', false],
    ['0.1.0', '0.1.0', false],
    ['0.1.0', '0.1.1', true],
    ['0.1.0', '0.2.0', true],
    ['0.1.0', '1.0.0', true],
    ['1.0.0', '0.9.9', false],
    ['0.10.0', '0.9.0', false],
    ['0.9.0', '0.10.0', true],
    ['2.0.0', '1.99.99', false],
  ];
  for (const [version, minimum, refused] of cases) assert.equal(isBelowMinimum(version, minimum), refused, `${version} against ${minimum}`);
});

test('a version or a minimum the app cannot read never refuses the app', () => {
  assert.equal(isBelowMinimum('', '9.9.9'), false);
  assert.equal(isBelowMinimum('1.2', '9.9.9'), false);
  assert.equal(isBelowMinimum('0.1.0', 'abc'), false);
  assert.equal(isVersion('1.2.3'), true);
  assert.equal(isVersion('1.2'), false);
  assert.equal(isVersion('1.2.3-beta'), false);
});

test('the app accepts only an answer with both stores, full versions and https store pages', () => {
  const store = { minimumVersion: '0.0.0', storeUrl: null };
  assert.equal(mobileVersionPolicy.safeParse({ ios: store, android: { ...store, storeUrl: PLAY_STORE } }).success, true);
  assert.equal(mobileVersionPolicy.safeParse({ ios: store }).success, false);
  assert.equal(mobileVersionPolicy.safeParse({ ios: store, android: { ...store, minimumVersion: '1.2' } }).success, false);
  assert.equal(mobileVersionPolicy.safeParse({ ios: store, android: { ...store, storeUrl: 'http://play.google.com/x' } }).success, false);
  assert.equal(mobileVersionPolicy.safeParse({ ios: store, android: { ...store, storeUrl: 'javascript:alert(1)' } }).success, false);
  assert.equal(isStoreUrl('https://apps.apple.com/br/app/lume/id1'), true);
  assert.equal(isStoreUrl('itms-apps://apps.apple.com/app/id1'), false);
});

test('with nothing configured the server refuses no version and points Android at its Play Store page', async t => {
  const { response, body, logged } = await answerWith(t, {});
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(body, { ios: { minimumVersion: '0.0.0', storeUrl: null }, android: { minimumVersion: '0.0.0', storeUrl: PLAY_STORE } });
  assert.equal(isBelowMinimum('0.0.1', body.ios.minimumVersion), false);
  assert.equal(logged, 0);
});

test('each store answers its own configured minimum and page', async t => {
  const { body } = await answerWith(t, {
    MOBILE_MIN_VERSION_IOS: ' 1.4.0 ',
    MOBILE_MIN_VERSION_ANDROID: '1.5.2',
    MOBILE_STORE_URL_IOS: 'https://apps.apple.com/br/app/lume/id1',
    MOBILE_STORE_URL_ANDROID: 'https://play.google.com/apps/internaltest/1',
  });
  assert.deepEqual(body, {
    ios: { minimumVersion: '1.4.0', storeUrl: 'https://apps.apple.com/br/app/lume/id1' },
    android: { minimumVersion: '1.5.2', storeUrl: 'https://play.google.com/apps/internaltest/1' },
  });
});

test('a mistyped setting keeps its default, leaves the other store alone and is logged', async t => {
  const { response, body, logged } = await answerWith(t, {
    MOBILE_MIN_VERSION_IOS: '1.4',
    MOBILE_STORE_URL_IOS: 'http://apps.apple.com/br/app/lume/id1',
    MOBILE_MIN_VERSION_ANDROID: '2.0.0',
  });
  assert.equal(response.status, 200);
  assert.deepEqual(body, { ios: { minimumVersion: '0.0.0', storeUrl: null }, android: { minimumVersion: '2.0.0', storeUrl: PLAY_STORE } });
  assert.equal(logged, 2);
});
