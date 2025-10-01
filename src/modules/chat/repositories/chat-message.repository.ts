import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, MoreThan, LessThan, In } from 'typeorm';
import { ChatMessage } from '../entities/chat-message.entity';
import { MessageAttachment } from '../entities/message-attachment.entity';
import { GetMessagesQueryDto } from '../dtos/get-messages-query.dto';
import { MessageType } from '../entities/chat-message.entity';

@Injectable()
export class ChatMessageRepository {
  constructor(
    @InjectRepository(ChatMessage)
    private readonly messageRepository: Repository<ChatMessage>,
    @InjectRepository(MessageAttachment)
    private readonly attachmentRepository: Repository<MessageAttachment>,
  ) {}

  async createMessage(messageData: Partial<ChatMessage>): Promise<ChatMessage> {
    const message = this.messageRepository.create(messageData);
    return await this.messageRepository.save(message);
  }

  async findByTicketId(
    ticketId: string,
    query: GetMessagesQueryDto,
  ): Promise<[ChatMessage[], number]> {
    const queryBuilder = this.messageRepository
      .createQueryBuilder('message')
      .leftJoinAndSelect('message.sender', 'sender')
      .leftJoinAndSelect('message.attachments', 'attachments')
      .leftJoinAndSelect('attachments.mediaFile', 'mediaFile')
      .where('message.ticketId = :ticketId', { ticketId })
      .orderBy('message.createdAt', 'DESC');

    if (query.messageType) {
      queryBuilder.andWhere('message.messageType = :messageType', {
        messageType: query.messageType,
      });
    }

    const page = query.page || 1;
    const limit = query.limit || 50;
    const offset = (page - 1) * limit;

    queryBuilder.skip(offset).take(limit);

    return await queryBuilder.getManyAndCount();
  }

  async findById(id: string): Promise<ChatMessage | null> {
    return await this.messageRepository.findOne({
      where: { id },
      relations: ['sender', 'attachments', 'attachments.mediaFile'],
    });
  }

  async markAsRead(messageId: string): Promise<void> {
    await this.messageRepository.update(messageId, { isRead: true });
  }

  async markTicketMessagesAsRead(ticketId: string, userId: string): Promise<void> {
    await this.messageRepository
      .createQueryBuilder()
      .update(ChatMessage)
      .set({ isRead: true })
      .where('ticketId = :ticketId', { ticketId })
      .andWhere('senderId != :userId', { userId })
      .andWhere('isRead = false')
      .execute();
  }

  async getUnreadCount(ticketId: string, userId: string): Promise<number> {
    return await this.messageRepository.count({
      where: {
        ticketId,
        senderId: { $ne: userId },
        isRead: false,
      },
    });
  }

  async findRecentMessages(ticketId: string, limit = 50): Promise<ChatMessage[]> {
    return await this.messageRepository
      .createQueryBuilder('message')
      .leftJoinAndSelect('message.sender', 'sender')
      .leftJoinAndSelect('message.attachments', 'attachments')
      .leftJoinAndSelect('attachments.mediaFile', 'mediaFile')
      .where('message.ticketId = :ticketId', { ticketId })
      .orderBy('message.createdAt', 'DESC')
      .take(limit)
      .getMany();
  }

  async deleteMessage(messageId: string): Promise<void> {
    await this.messageRepository.softDelete(messageId);
  }

  async addAttachments(
    messageId: string,
    mediaFileIds: string[],
  ): Promise<MessageAttachment[]> {
    const attachments = mediaFileIds.map((mediaFileId) =>
      this.attachmentRepository.create({
        messageId,
        mediaFileId,
      }),
    );

    return await this.attachmentRepository.save(attachments);
  }
}