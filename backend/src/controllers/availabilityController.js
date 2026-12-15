import { asyncHandler } from '../utils/asyncHandler.js';

export function createAvailabilityController({ availabilityService }) {
  return {
    list: asyncHandler(async (req, res) =>
      res.json(await availabilityService.list(req.user, req.valid.query)),
    ),
    create: asyncHandler(async (req, res) =>
      res.status(201).json(await availabilityService.create(req.user, req.valid.body)),
    ),
    update: asyncHandler(async (req, res) =>
      res.json(await availabilityService.update(req.user, req.valid.params.id, req.valid.body)),
    ),
    remove: asyncHandler(async (req, res) => {
      await availabilityService.remove(req.user, req.valid.params.id);
      res.status(204).end();
    }),
  };
}
