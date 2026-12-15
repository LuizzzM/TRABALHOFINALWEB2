import { asyncHandler } from '../utils/asyncHandler.js';

export function createDashboardController({ dashboardService }) {
  return {
    summary: asyncHandler(async (req, res) =>
      res.json(await dashboardService.summary(req.user, req.valid.query)),
    ),
  };
}
