import type { AuthUser } from '../../utils/security.js';
import type { ChatRepository } from './chat.repository.js';

export class ChatService {
  constructor(private readonly repo: ChatRepository) {}

  async getMessages(partnerId: string) {
    const messages = await this.repo.getMessages(partnerId);
    return { messages };
  }

  async sendMessage(
    actor: AuthUser,
    partnerId: string,
    input: { body: string; senderName?: string }
  ) {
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
