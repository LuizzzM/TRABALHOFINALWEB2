import {
  asyncHandler
} from '../utils/asyncHandler.js';

export function createConsentController({
  consentService
}) {
  return {
    get: asyncHandler(async (req, res) =>
      res.json(
        await consentService.get(
          req.valid.params.visitorId
        )
      )
    ),

    save: asyncHandler(async (req, res) =>
      res.json(
        await consentService.save(
          req.valid.params.visitorId,
          req.valid.body,
          req.get('user-agent')
        )
      )
    )
  };
}