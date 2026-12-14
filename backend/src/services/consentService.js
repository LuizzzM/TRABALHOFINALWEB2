import {
  conflict,
  notFound
} from '../utils/AppError.js';

export function createConsentService({
  consentRepository
}) {
  return {
    async get(visitorId) {
      const item =
        await consentRepository.findByVisitorId(
          visitorId
        );

      if (!item) {
        throw notFound(
          'Nenhum registro de consentimento para este visitante'
        );
      }

      return item;
    },

    async save(visitorId, { status }, userAgent) {
      const current =
        await consentRepository.findByVisitorId(
          visitorId
        );

      if (current?.status && status === null) {
        throw conflict(
          'O visitante já respondeu; envie ACEITO ou RECUSADO para alterar'
        );
      }

      return consentRepository.upsert({
        visitorId,
        status,
        userAgent: userAgent?.slice(0, 300) ?? null
      });
    }
  };
}