import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import type { ChatService } from './chat.service.js';
import { chatMessageSchema } from './chat.validation.js';

export function createChatRouter(service: ChatService): Router {
  const router = Router();

  router.get(
    '/chat/:partnerId',
    asyncHandler(async (req, res) => {
      const result = await service.getMessages(req.user!, String(req.params.partnerId));
      res.json(result);
    })
  );

  router.post(
    '/chat/:partnerId',
    asyncHandler(async (req, res) => {
      const body = chatMessageSchema.parse(req.body);
      const result = await service.sendMessage(
        req.user!,
        String(req.params.partnerId),
        body
      );
      res.status(201).json(result);
    })
  );

  return router;
}
