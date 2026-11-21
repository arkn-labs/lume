// Port of SignuDoc's src/lib/services/signing-providers.test.ts (base 1df503d).
// Signum changes: a qualified signature needs a chain to a configured CA, so
// the qualified checks and the CSC provider get the test CA as trust store;
// eID Easy defaults to pt-BR. Added: a CSC provider without a trust store finds
// no qualified certificate, an ICP-Brasil certificate qualifies through CSC,
// the environment adapter passes the trust store on and names an unnamed CSC
// provider, and calls that carry credentials do not follow redirects.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import test from 'node:test';

import { checkSignerSignature } from '../src/lib/sign/engine/signer-cms';
import {
  configuredSigningProvider,
  createCscProvider,
  createEidEasyProvider,
  SigningProviderError,
  signingProviderById,
  type SigningProvider,
} from '../src/lib/sign/engine/signing-providers';
import { ICP_BRASIL_OIDS, icpBrasilCpfRecord, startTestPki, type TestPki } from './support/sign-pki';
import { followSigner, STAND_IN_CLIENT, startProviderStandIns, type ProviderStandIns } from './support/sign-provider-stand-ins';

const RETURN_URL = 'https://sign.example.org/api/signing/provider/return';
const digest = createHash('sha256').update('revision bytes').digest();

async function withStandIns(body: (standIns: ProviderStandIns, pki: TestPki) => Promise<void>) {
  const pki = await startTestPki();
  const signer = pki.issueSigner({ commonName: 'Alice Example', qualified: true });
  const standIns = await startProviderStandIns({
    chain: [signer.certificate, pki.caCertificate],
    privateKeyPem: signer.privateKeyPem,
  });

  try {
    await body(standIns, pki);
  } finally {
    await standIns.close();
    await pki.close();
  }
}

function csc(standIns: ProviderStandIns, pki: TestPki | null, url = standIns.cscUrl) {
  return createCscProvider({
    apiUrl: url,
    clientId: STAND_IN_CLIENT.id,
    clientSecret: STAND_IN_CLIENT.secret,
    name: 'Test QTSP',
    trustStore: pki ? [pki.caCertificatePem] : [],
  });
}

/** Runs a provider's whole flow, following each redirect as a browser. */
async function signWith(provider: SigningProvider, level: 'advanced' | 'qualified' = 'qualified') {
  const started = await provider.start({
    contentDigest: digest,
    documentName: 'Contrato de fornecimento / 2026',
    level,
    returnUrl: RETURN_URL,
    signer: { email: 'alice@example.org', name: 'Alice Example' },
    state: 'session-1',
  });
  let data = started.data;
  let redirectUrl = started.redirectUrl;

  for (let step = 0; step < 4; step += 1) {
    const query = await followSigner(redirectUrl);

    assert.equal(query.get('state'), 'session-1');

    const next = await provider.resume({ contentDigest: digest, data, query, returnUrl: RETURN_URL, state: 'session-1' });

    if (next.kind === 'signed') {
      return { cms: next.cms, method: next.method, redirectUrl: started.redirectUrl, steps: step + 1 };
    }

    data = next.data;
    redirectUrl = next.redirectUrl;
  }

  throw new Error('Too many steps.');
}

test("eID Easy signs the revision's hash in one redirect", async () => {
  await withStandIns(async (standIns, pki) => {
    const provider = createEidEasyProvider({
      apiUrl: standIns.eidEasyUrl,
      clientId: STAND_IN_CLIENT.id,
      secret: STAND_IN_CLIENT.secret,
    });
    const signed = await signWith(provider);
    const checked = checkSignerSignature(signed.cms, digest, { level: 'qualified', trustStore: [pki.caCertificatePem] });

    assert.equal(signed.steps, 1);
    assert.equal(signed.method, 'smart-id-signature');
    assert.equal(new URL(signed.redirectUrl).searchParams.get('lang'), 'pt');
    assert.equal(checked.qualified, true);
    assert.match(checked.subject, /Alice Example/);
  });
});

test('a signer who cancels at eID Easy gets no signature', async () => {
  await withStandIns(async (standIns) => {
    standIns.state.signerCancels = true;

    await assert.rejects(
      signWith(createEidEasyProvider({ apiUrl: standIns.eidEasyUrl, clientId: STAND_IN_CLIENT.id, secret: STAND_IN_CLIENT.secret })),
      (error: unknown) => error instanceof SigningProviderError && /no signature for this document/.test(error.message),
    );
  });
});

test('wrong eID Easy credentials are reported', async () => {
  await withStandIns(async (standIns) => {
    await assert.rejects(
      createEidEasyProvider({ apiUrl: standIns.eidEasyUrl, clientId: STAND_IN_CLIENT.id, secret: 'wrong' }).start({
        contentDigest: digest,
        documentName: 'x',
        level: 'advanced',
        returnUrl: RETURN_URL,
        signer: { email: 'a@example.org', name: 'A' },
        state: 's',
      }),
      /eID Easy failed: Unknown client/,
    );
  });
});

test('a CSC provider signs after the signer chooses a certificate and authorizes the hash', async () => {
  await withStandIns(async (standIns, pki) => {
    const signed = await signWith(csc(standIns, pki));
    const checked = checkSignerSignature(signed.cms, digest, { level: 'qualified', trustStore: [pki.caCertificatePem] });

    assert.equal(signed.steps, 2);
    assert.equal(checked.qualified, true);
    // The second sign-in authorized one signature of one hash.
    assert.equal(standIns.state.lastAuthorize?.get('scope'), 'credential');
    assert.equal(standIns.state.lastAuthorize?.get('numSignatures'), '1');
    assert.equal(standIns.state.refusedHashes, 0);
  });
});

test("for a qualified signature the CSC provider uses the signer's qualified certificate", async () => {
  await withStandIns(async (standIns, pki) => {
    const trustStore = [pki.caCertificatePem];
    const ordinary = pki.issueSigner({ commonName: 'Alice Example' });
    const provider = csc(standIns, pki);

    // Alice also holds an ordinary certificate there, listed first.
    standIns.state.otherCredential = { chain: [ordinary.certificate, pki.caCertificate], privateKeyPem: ordinary.privateKeyPem };

    const qualified = await signWith(provider, 'qualified');

    assert.equal(standIns.state.signedWith, 'credential-1');
    assert.equal(checkSignerSignature(qualified.cms, digest, { level: 'qualified', trustStore }).qualified, true);

    // For an advanced signature the first usable one does.
    const advanced = await signWith(provider, 'advanced');

    assert.equal(standIns.state.signedWith, 'credential-0');
    assert.equal(checkSignerSignature(advanced.cms, digest, { level: 'advanced', trustStore }).qualified, false);

    // With only an ordinary certificate there, a qualified signature stops
    // before the signer is asked to authorize anything.
    const onlyOrdinary = await startProviderStandIns({
      chain: [ordinary.certificate, pki.caCertificate],
      privateKeyPem: ordinary.privateKeyPem,
    });

    try {
      await assert.rejects(signWith(csc(onlyOrdinary, pki)), /Test QTSP has no qualified signing certificate/);
      assert.equal(onlyOrdinary.state.lastAuthorize?.get('scope'), 'service');
    } finally {
      await onlyOrdinary.close();
    }
  });
});

test('without a configured CA the CSC provider finds no qualified certificate', async () => {
  await withStandIns(async (standIns) => {
    await assert.rejects(signWith(csc(standIns, null)), /Test QTSP has no qualified signing certificate/);
    // Nothing was put to the signer to authorize.
    assert.equal(standIns.state.lastAuthorize?.get('scope'), 'service');
    assert.equal(standIns.state.signedWith, null);
  });
});

test('an ICP-Brasil certificate qualifies at a CSC provider through the configured CA', async () => {
  await withStandIns(async (standIns, pki) => {
    const icp = pki.issueSigner({
      altNames: [{ oid: ICP_BRASIL_OIDS.cpf, value: icpBrasilCpfRecord('12345678909') }],
      commonName: 'ALICE EXAMPLE:12345678909',
      policies: ['2.16.76.1.2.1.51'],
    });

    standIns.setSigner({ chain: [icp.certificate, pki.caCertificate], privateKeyPem: icp.privateKeyPem });

    const signed = await signWith(csc(standIns, pki));
    const checked = checkSignerSignature(signed.cms, digest, { level: 'qualified', trustStore: [pki.caCertificatePem] });

    assert.equal(checked.qualified, true);
    assert.equal(checked.cpf, '12345678909');
  });
});

test('a signer who cancels at the CSC provider is told where it stopped', async () => {
  await withStandIns(async (standIns, pki) => {
    standIns.state.signerCancels = true;

    await assert.rejects(signWith(csc(standIns, pki)), /Signing at Test QTSP did not finish \(The user cancelled\)/);
  });
});

test('calls that carry credentials do not follow redirects', async () => {
  let redirected = 0;
  const server = createServer((_request, response) => {
    redirected += 1;
    response.writeHead(307, { location: 'http://127.0.0.1:1/elsewhere' }).end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;

    await assert.rejects(
      createEidEasyProvider({ apiUrl: `http://127.0.0.1:${String(port)}`, clientId: 'id', secret: 'secret' }).start({
        contentDigest: digest,
        documentName: 'x',
        level: 'advanced',
        returnUrl: RETURN_URL,
        signer: { email: 'a@example.org', name: 'A' },
        state: 's',
      }),
      (error: unknown) => error instanceof SigningProviderError && /eID Easy could not be reached/.test(error.message),
    );
    assert.equal(redirected, 1);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('the provider comes from the environment', () => {
  assert.equal(configuredSigningProvider({}), null);
  assert.equal(configuredSigningProvider({ EIDEASY_CLIENT_ID: 'id', EIDEASY_SECRET: 'secret' })?.id, 'eideasy');

  const both = {
    CSC_API_URL: 'https://qtsp.example/csc/v2',
    CSC_CLIENT_ID: 'id',
    CSC_CLIENT_SECRET: 'secret',
    CSC_PROVIDER_NAME: 'Example QTSP',
    EIDEASY_CLIENT_ID: 'id',
    EIDEASY_SECRET: 'secret',
    SIGNING_PROVIDER: 'csc',
  };

  assert.equal(configuredSigningProvider(both)?.name, 'Example QTSP');
  // An envelope sent with the other provider can still finish.
  assert.equal(signingProviderById('eideasy', both)?.id, 'eideasy');
  assert.equal(signingProviderById('csc', {}), null);
  // A CSC provider without a name gets the pt-BR default.
  assert.equal(
    configuredSigningProvider({ CSC_API_URL: 'https://qtsp.example/csc/v2', CSC_CLIENT_ID: 'id', CSC_CLIENT_SECRET: 'secret' })?.name,
    'Seu provedor de assinatura',
  );
});

test('the environment adapter passes the trust store to the CSC provider', async () => {
  await withStandIns(async (standIns, pki) => {
    const env = { CSC_API_URL: standIns.cscUrl, CSC_CLIENT_ID: STAND_IN_CLIENT.id, CSC_CLIENT_SECRET: STAND_IN_CLIENT.secret };

    await assert.rejects(signWith(configuredSigningProvider(env)!), /has no qualified signing certificate/);

    const signed = await signWith(signingProviderById('csc', env, [pki.caCertificatePem])!);

    assert.equal(checkSignerSignature(signed.cms, digest, { level: 'qualified', trustStore: [pki.caCertificatePem] }).qualified, true);
  });
});
