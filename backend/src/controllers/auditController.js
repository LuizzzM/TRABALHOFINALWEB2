import { asyncHandler } from '../utils/asyncHandler.js';
import { pageParams, pageResult } from '../utils/pagination.js';

export function createAuditController({ auditService }) {
  return {
    list: asyncHandler(async (req, res) => {
      const { action, resource } = req.valid.query;
      const pg = pageParams({
        page: req.valid.query.page ?? 1,
        limit: req.valid.query.limit ?? 20,
      });
      const [rows, total] = await Promise.all([
        auditService.list({ action, resource }, { skip: pg.skip, take: pg.take }),
        auditService.count({ action, resource }),
      ]);
      res.json(pageResult(rows, total, pg));
    }),
  };
}
