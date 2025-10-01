import { Injectable, Logger, NotFoundException, ForbiddenException } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { ChatMessageRepository } from '../repositories/chat-message.repository';
import { SendMessageDto } from '../dtos/send-message.dto';
import { GetMessagesQueryDto } from '../dtos/get-messages-query.dto';
import { ChatMessageResponseDto } from '../dtos/chat-message-response.dto';
import { MessageType } from '../entities/chat-message.entity';
import { ClientProxy } from '@nestjs/microservices';

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private readonly chatMessageRepository: ChatMessageRepository,
    @Inject('REDIS_CLIENT') private readonly redisClient: any,
    @Inject('NOTIFICATION_SERVICE') private readonly notificationClient: ClientProxy,
  ) {}

  async sendMessage(
    ticketId: string,
    senderId: string,
    sendMessageDto: SendMessageDto,
  ): Promise<ChatMessageResponseDto> {
    // Check if user is part of the ticket (this would be implemented with ticket service)
    await this.validateTicketAccess(ticketId, senderId);

    // Check rate limiting
    await this.checkRateLimit(senderId);

    // Create message
    const messageData = {
      ticketId,
      senderId,
      content: sendMessageDto.content,
      messageType: sendMessageDto.messageType || MessageType.TEXT,
    };

    const message = await this.chatMessageRepository.createMessage(messageData);

    // Add attachments if any
    if (sendMessageDto.attachments && sendMessageDto.attachments.length > 0) {
      await this.chatMessageRepository.addAttachments(
        message.id,
        sendMessageDto.attachments,
      );
      // Reload message with attachments
      const fullMessage = await this.chatMessageRepository.findById(message.id);
      if (fullMessage) {
        Object.assign(message, fullMessage);
      }
    }

    // Publish to Redis for real-time delivery
    await this.publishMessageToRedis(ticketId, message);

    // Send notifications to other ticket participants
    await this.sendChatNotifications(ticketId, message, senderId);

    // Log message creation
    this.logger.log(`Message sent: ${message.id} by user ${senderId} in ticket ${ticketId}`);

    return this.mapToResponseDto(message);
  }

  async getMessages(
    ticketId: string,
    userId: string,
    query: GetMessagesQueryDto,
  ): Promise<{ messages: ChatMessageResponseDto[]; total: number; page: number; limit: number }> {
    // Check if user is part of the ticket
    await this.validateTicketAccess(ticketId, userId);

    const [messages, total] = await this.chatMessageRepository.findByTicketId(ticketId, query);

    // Mark messages as read for this user
    await this.chatMessageRepository.markTicketMessagesAsRead(ticketId, userId);

    return {
      messages: messages.map((message) => this.mapToResponseDto(message)),
      total,
      page: query.page || 1,
      limit: query.limit || 50,
    };
  }

  async getUnreadCount(ticketId: string, userId: string): Promise<number> {
    await this.validateTicketAccess(ticketId, userId);
    return await this.chatMessageRepository.getUnreadCount(ticketId, userId);
  }

  async markMessageAsRead(messageId: string, userId: string): Promise<void> {
    const message = await this.chatMessageRepository.findById(messageId);
    if (!message) {
      throw new NotFoundException('Message not found');
    }

    // Check if user is part of the ticket
    await this.validateTicketAccess(message.ticketId, userId);

    // Don't mark own messages as read
    if (message.senderId === userId) {
      return;
    }

    await this.chatMessageRepository.markAsRead(messageId);
  }

  private async validateTicketAccess(ticketId: string, userId: string): Promise<void> {
    // This would typically call the ticket service to validate access
    // For now, we'll implement a basic validation
    // TODO: Integrate with ticket service for proper access control
    this.logger.debug(`Validating access for user ${userId} to ticket ${ticketId}`);
  }

  private async checkRateLimit(userId: string): Promise<void> {
    const key = `chat_rate_limit:${userId}`;
    const currentMinute = new Date().getMinutes();
    const redisKey = `${key}:${currentMinute}`;

    const currentCount = await this.redisClient.incr(redisKey);

    if (currentCount === 1) {
      // Set expiration for 1 minute
      await this.redisClient.expire(redisKey, 60);
    }

    if (currentCount > 60) {
      throw new ForbiddenException('Rate limit exceeded: Maximum 60 messages per minute');
    }
  }

  private async publishMessageToRedis(ticketId: string, message: any): Promise<void> {
    try {
      const channel = `ticket_chat:${ticketId}`;
      await this.redisClient.publish(
        channel,
        JSON.stringify({
          event: 'new_message',
          data: this.mapToResponseDto(message),
        }),
      );
    } catch (error) {
      this.logger.error('Failed to publish message to Redis:', error);
    }
  }

  private async sendChatNotifications(ticketId: string, message: any, senderId: string): Promise<void> {
    try {
      // Get ticket participants (this would come from ticket service)
      const participants = await this.getTicketParticipants(ticketId);

      // Filter out the sender
      const otherParticipants = participants.filter(p => p.id !== senderId);

      if (otherParticipants.length === 0) return;

      // Check for mentions in the message
      const mentions = this.extractMentions(message.content);

      // Send notifications
      for (const participant of otherParticipants) {
        const isMentioned = mentions.includes(participant.id);

        const notificationData = {
          userId: participant.id,
          type: isMentioned ? 'CHAT_MENTION' : 'CHAT_MESSAGE_RECEIVED',
          title: isMentioned
            ? `You were mentioned in ${ticketId}`
            : `New message in ${ticketId}`,
          message: isMentioned
            ? `${message.sender?.firstName || 'Someone'} mentioned you`
            : `${message.sender?.firstName || 'Someone'}: ${message.content.substring(0, 100)}`,
          data: {
            ticketId,
            messageId: message.id,
            senderName: `${message.sender?.firstName || ''} ${message.sender?.lastName || ''}`.trim() || 'Someone',
            senderRole: message.sender?.role || 'UNKNOWN',
            messageContent: message.content,
            hasAttachments: message.attachments?.length > 0,
            messageCount: 1,
            isMentioned,
          },
          priority: isMentioned ? 'HIGH' : 'MEDIUM',
          sendImmediately: true,
        };

        // Send notification via microservice
        this.notificationClient.emit('notification.create', notificationData);
      }

      this.logger.log(`Sent chat notifications to ${otherParticipants.length} participants`);
    } catch (error) {
      this.logger.error('Failed to send chat notifications:', error);
      // Don't throw - notifications shouldn't break the chat flow
    }
  }

  private async getTicketParticipants(ticketId: string): Promise<Array<{ id: string; role: string }>> {
    // This would typically call the ticket service to get participants
    // For now, return a mock implementation
    // TODO: Integrate with ticket service
    return [
      { id: 'user1', role: 'TENANT' },
      { id: 'user2', role: 'TECHNICIAN' },
      { id: 'user3', role: 'SUPERVISOR' },
    ];
  }

  private extractMentions(content: string): string[] {
    const mentionRegex = /@(\w+)/g;
    const mentions = [];
    let match;

    while ((match = mentionRegex.exec(content)) !== null) {
      mentions.push(match[1]);
    }

    return mentions;
  }

  private mapToResponseDto(message: any): ChatMessageResponseDto {
    return {
      id: message.id,
      ticketId: message.ticketId,
      senderId: message.senderId,
      content: message.content,
      messageType: message.messageType,
      isRead: message.isRead,
      createdAt: message.createdAt,
      sender: message.sender
        ? {
            id: message.sender.id,
            firstName: message.sender.firstName,
            lastName: message.sender.lastName,
            role: message.sender.role,
            avatar: message.sender.avatar,
          }
        : {
            id: message.senderId,
            firstName: 'Unknown',
            lastName: 'User',
            role: 'UNKNOWN',
          },
      attachments: message.attachments?.map((attachment: any) => ({
        id: attachment.id,
        mediaFile: attachment.mediaFile,
      })),
    };
  }
}