import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createConsentService
} from '../src/services/consentService.js';

import {
  createConsentRepository
} from '../src/repositories/consentRepository.js';

import {
  initPrivacyConsent
} from '../../public/js/privacy-consent.js';

test('service e repository: null, aceitar, recusar, conflito', async () => {
  let row;

  const repo = createConsentRepository({
    privacyConsent: {
      findUnique: async () => row,

      upsert: async ({ create, update }) =>
        row = row
          ? { ...row, ...update }
          : create
    }
  });

  const service = createConsentService({
    consentRepository: repo
  });

  for (const status of [
    null,
    'ACEITO',
    'RECUSADO'
  ]) {
    assert.equal(
      (await service.save('id', { status })).status,
      status
    );
  }

  await assert.rejects(
    service.save('id', { status: null })
  );

  assert.equal(
    (await service.get('id')).status,
    'RECUSADO'
  );
});

test('reenvia resposta pendente e só confirma após sucesso HTTP', async () => {
  let value = JSON.stringify({
    visitorId: 'id',
    status: 'ACEITO',
    pending: true
  });

  globalThis.localStorage = {
    getItem: () => value,
    setItem: (_, v) => value = v
  };

  globalThis.fetch = async () => ({
    ok: false,
    status: 503,
    json: async () => ({})
  });

  await assert.rejects(initPrivacyConsent());

  assert.equal(
    JSON.parse(value).pending,
    true
  );

  globalThis.fetch = async (url, options) => {
    assert.equal(
      url,
      '/api/consents/id'
    );

    assert.deepEqual(
      JSON.parse(options.body),
      { status: 'ACEITO' }
    );

    return {
      ok: true,
      json: async () => ({})
    };
  };

  assert.equal(
    await initPrivacyConsent(),
    'ACEITO'
  );

  assert.equal(
    JSON.parse(value).pending,
    false
  );
});