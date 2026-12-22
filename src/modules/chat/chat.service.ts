import { ForbiddenError } from '../../utils/errors.js';
import type { AuthUser } from '../../utils/security.js';
import type { ChatRepository } from './chat.repository.js';

export class ChatService {
  constructor(private readonly repo: ChatRepository) {}

  private async assertAccess(actor: AuthUser, partnerId: string) {
    const allowed = await this.repo.canAccessPartnerChat(
      actor.sub,
      actor.phone,
      actor.role === 'admin',
      partnerId
    );
    if (!allowed) {
      throw new ForbiddenError('Chat is only available for an active booking or order with this partner.');
    }
  }

  async getMessages(actor: AuthUser, partnerId: string) {
    await this.assertAccess(actor, partnerId);
    const messages = await this.repo.getMessages(partnerId);
    return { messages };
  }

  async sendMessage(
    actor: AuthUser,
    partnerId: string,
    input: { body: string; senderName?: string }
  ) {
    await this.assertAccess(actor, partnerId);
    const senderRole = actor.role === 'partner' ? 'partner' : 'customer';
    const message = await this.repo.sendMessage({
      partnerId,
      senderRole,
      senderName:
        input.senderName || (senderRole === 'partner' ? 'Partner Pro' : 'Customer'),
      body: input.body,
    });
    return { message };
  }
}
