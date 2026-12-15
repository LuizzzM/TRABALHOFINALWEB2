import { asyncHandler } from '../utils/asyncHandler.js';

export function createMaterialController({ materialService }) {
  return {
    list: asyncHandler(async (req, res) =>
      res.json(await materialService.list(req.user, req.valid.query)),
    ),
    create: asyncHandler(async (req, res) =>
      res.status(201).json(await materialService.create(req.user, req.valid.body)),
    ),
    remove: asyncHandler(async (req, res) => {
      await materialService.remove(req.user, req.valid.params.id);
      res.status(204).end();
    }),
  };
}
