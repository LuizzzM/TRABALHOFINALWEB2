export function createConsentRepository(prisma) {
  return {
    findByVisitorId: (visitorId) =>
      prisma.privacyConsent.findUnique({
        where: { visitorId }
      }),

    upsert: ({ visitorId, status, userAgent }) =>
      prisma.privacyConsent.upsert({
        where: { visitorId },

        create: {
          visitorId,
          status,
          userAgent
        },

        update: {
          status,
          userAgent
        }
      })
  };
}