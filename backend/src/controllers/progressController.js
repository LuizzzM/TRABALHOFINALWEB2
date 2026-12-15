import { asyncHandler } from '../utils/asyncHandler.js';

export function createProgressController({ progressService }) {
  return {
    list: asyncHandler(async (req, res) =>
      res.json(await progressService.list(req.user, req.valid.query)),
    ),
    get: asyncHandler(async (req, res) =>
      res.json(await progressService.getById(req.user, req.valid.params.id)),
    ),
    create: asyncHandler(async (req, res) =>
      res.status(201).json(await progressService.create(req.user, req.valid.body)),
    ),
    update: asyncHandler(async (req, res) =>
      res.json(await progressService.update(req.user, req.valid.params.id, req.valid.body)),
    ),
    history: asyncHandler(async (req, res) =>
      res.json(await progressService.studentHistory(req.user, req.valid.params.id)),
    ),
  };
}
