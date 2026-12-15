// Registro de operações sensíveis. Uma falha ao gravar a auditoria nunca derruba a operação principal.
export function createAuditService({ auditRepository, logger } = {}) {
  return {
    async record(actor, action, resource, resourceId = null) {
      if (!auditRepository) return;
      try {
        await auditRepository.create({ actorId: actor?.id ?? null, action, resource, resourceId });
        logger?.info({ audit: { actorId: actor?.id, action, resource, resourceId } }, 'audit');
      } catch (err) {
        logger?.error({ err }, 'falha ao gravar auditoria');
      }
    },
    list: (filters, pg) => auditRepository.list({ ...filters, ...pg }),
    count: (filters) => auditRepository.count(filters),
  };
}
