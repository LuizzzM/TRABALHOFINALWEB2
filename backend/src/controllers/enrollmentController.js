import { asyncHandler } from '../utils/asyncHandler.js';

export function createEnrollmentController({ enrollmentService }) {
  return {
    list: asyncHandler(async (req, res) =>
      res.json(await enrollmentService.list(req.user, req.valid.query)),
    ),
    get: asyncHandler(async (req, res) =>
      res.json(await enrollmentService.getById(req.user, req.valid.params.id)),
    ),
    create: asyncHandler(async (req, res) =>
      res.status(201).json(await enrollmentService.create(req.user, req.valid.body)),
    ),
    update: asyncHandler(async (req, res) =>
      res.json(await enrollmentService.update(req.user, req.valid.params.id, req.valid.body)),
    ),
  };
}
