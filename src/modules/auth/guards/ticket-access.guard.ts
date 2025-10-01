import { Injectable, CanActivate, ExecutionContext, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Inject } from '@nestjs/common';

export interface UserPayload {
  sub: string;
  email: string;
  role: string;
  tenantId?: string;
  permissions?: string[];
}

export interface TicketParticipant {
  userId: string;
  role: 'TENANT' | 'TECHNICIAN' | 'SUPERVISOR' | 'ADMIN';
  joinedAt: Date;
  canWrite: boolean;
}

@Injectable()
export class TicketAccessGuard implements CanActivate {
  constructor(
    @Inject('REDIS_CLIENT') private readonly redisClient: any,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user: UserPayload = request.user;

    if (!user) {
      throw new ForbiddenException('User not authenticated');
    }

    // Extract ticket ID from request parameters
    const ticketId = request.params.ticketId;
    if (!ticketId) {
      throw new NotFoundException('Ticket ID is required');
    }

    // Check if user has access to this ticket
    const hasAccess = await this.checkTicketAccess(user, ticketId);

    if (!hasAccess) {
      throw new ForbiddenException('Access denied to this ticket');
    }

    // Add ticket access info to request for later use
    request.ticketAccess = {
      ticketId,
      userId: user.sub,
      role: user.role,
    };

    return true;
  }

  private async checkTicketAccess(user: UserPayload, ticketId: string): Promise<boolean> {
    try {
      // Check cache first
      const cacheKey = `ticket_access:${user.sub}:${ticketId}`;
      const cachedAccess = await this.redisClient.get(cacheKey);

      if (cachedAccess !== null) {
        return cachedAccess === 'true';
      }

      // Get ticket participants from ticket service
      const participants = await this.getTicketParticipants(ticketId);

      // Check if user is a participant or has admin access
      const isParticipant = participants.some(p => p.userId === user.sub);
      const isAdmin = user.role.toUpperCase() === 'ADMIN';

      const hasAccess = isParticipant || isAdmin;

      // Cache the result for 5 minutes
      await this.redisClient.setex(cacheKey, 300, hasAccess.toString());

      return hasAccess;
    } catch (error) {
      // If we can't verify access, deny it for security
      console.error('Error checking ticket access:', error);
      return false;
    }
  }

  private async getTicketParticipants(ticketId: string): Promise<TicketParticipant[]> {
    // This would typically call the ticket service to get participants
    // For now, implement a basic version with Redis caching

    const cacheKey = `ticket_participants:${ticketId}`;
    const cachedParticipants = await this.redisClient.get(cacheKey);

    if (cachedParticipants) {
      return JSON.parse(cachedParticipants);
    }

    // Mock data - in real implementation, call ticket service
    const participants: TicketParticipant[] = [
      {
        userId: 'tenant1',
        role: 'TENANT',
        joinedAt: new Date(),
        canWrite: true,
      },
      {
        userId: 'technician1',
        role: 'TECHNICIAN',
        joinedAt: new Date(),
        canWrite: true,
      },
      {
        userId: 'supervisor1',
        role: 'SUPERVISOR',
        joinedAt: new Date(),
        canWrite: true,
      },
    ];

    // Cache participants for 5 minutes
    await this.redisClient.setex(cacheKey, 300, JSON.stringify(participants));

    return participants;
  }

  async invalidateTicketAccess(ticketId: string, userId?: string): Promise<void> {
    if (userId) {
      // Invalidate specific user access
      const cacheKey = `ticket_access:${userId}:${ticketId}`;
      await this.redisClient.del(cacheKey);
    } else {
      // Invalidate all access for this ticket
      const pattern = `ticket_access:*:${ticketId}`;
      const keys = await this.redisClient.keys(pattern);

      if (keys.length > 0) {
        await this.redisClient.del(...keys);
      }
    }

    // Also invalidate participants cache
    const participantsKey = `ticket_participants:${ticketId}`;
    await this.redisClient.del(participantsKey);
  }
}