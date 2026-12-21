import { ForbiddenError, NotFoundError } from '../../utils/errors.js';
import type { AuthUser } from '../../utils/security.js';
import type { AuditService } from '../audit/audit.service.js';
import type { ShowcaseRepository } from './showcase.repository.js';

export class ShowcaseService {
  constructor(
    private readonly repo: ShowcaseRepository,
    private readonly audit: AuditService
  ) {}

  async listMyPosts(
    actor: AuthUser,
    filters?: {
      category?: string;
    }
  ) {
    const posts = await this.repo.list({
      authorPhone: actor.phone,
      category: filters?.category,
    });
    return { posts };
  }

  async listPosts(filters?: {
    category?: string;
    businessId?: string;
    businessName?: string;
    authorPhone?: string;
    area?: string;
  }) {
    const posts = await this.repo.list(filters);
    return { posts };
  }

  async createPost(
    actor: AuthUser,
    input: {
      businessId?: string;
      partnerName: string;
      businessName: string;
      category: string;
      area: string;
      title?: string;
      caption?: string;
      mediaType: 'image' | 'video';
      mediaUri: string;
      startingPrice: number;
      serviceId: string;
    }
  ) {
    const cleanCaption = (input.caption ?? '').trim();
    const cleanTitle = (input.title ?? '').trim() || input.category.trim();
    const post = await this.repo.create({
      ...input,
      title: cleanTitle,
      caption: cleanCaption,
      authorPhone: actor.phone,
    });
    await this.audit.log(
      actor.phone,
      actor.role,
      'SHOWCASE_POSTED',
      post.id,
      `${post.category} · ${post.mediaType}`
    );
    return { post };
  }

  async likePost(id: string) {
    const post = await this.repo.like(id);
    if (!post) throw new NotFoundError('Showcase post not found');
    return { post };
  }

  async deletePost(actor: AuthUser, id: string) {
    const deleted = await this.repo.delete(id, actor.phone, actor.role === 'admin');
    if (!deleted) {
      throw new ForbiddenError('Not allowed or showcase post not found');
    }
    return { deleted: true };
  }
}
