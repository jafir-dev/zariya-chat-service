import { Test, TestingModule } from '@nestjs/testing';
import { ChatService } from '../../src/modules/chat/services/chat.service';
import { ChatMessageRepository } from '../../src/modules/chat/repositories/chat-message.repository';
import { SendMessageDto } from '../../src/modules/chat/dtos/send-message.dto';
import { GetMessagesQueryDto } from '../../src/modules/chat/dtos/get-messages-query.dto';
import { MessageType } from '../../src/modules/chat/entities/chat-message.entity';
import { NotFoundException, ForbiddenException } from '@nestjs/common';

describe('ChatService', () => {
  let service: ChatService;
  let repository: ChatMessageRepository;
  let redisClient: any;

  const mockRedisClient = {
    incr: jest.fn(),
    expire: jest.fn(),
    publish: jest.fn(),
    get: jest.fn(),
    set: jest.fn(),
    setex: jest.fn(),
    keys: jest.fn(),
    del: jest.fn(),
  };

  const mockChatMessageRepository = {
    createMessage: jest.fn(),
    addAttachments: jest.fn(),
    findById: jest.fn(),
    findByTicketId: jest.fn(),
    getUnreadCount: jest.fn(),
    markTicketMessagesAsRead: jest.fn(),
    markAsRead: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ChatService,
        {
          provide: ChatMessageRepository,
          useValue: mockChatMessageRepository,
        },
        {
          provide: 'REDIS_CLIENT',
          useValue: mockRedisClient,
        },
        {
          provide: 'NOTIFICATION_SERVICE',
          useValue: {
            emit: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<ChatService>(ChatService);
    repository = module.get<ChatMessageRepository>(ChatMessageRepository);
    redisClient = module.get('REDIS_CLIENT');
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('sendMessage', () => {
    const ticketId = 'ticket-123';
    const senderId = 'user-456';
    const sendMessageDto: SendMessageDto = {
      content: 'Hello world',
      messageType: MessageType.TEXT,
      attachments: [],
    };

    it('should successfully send a message', async () => {
      const mockMessage = {
        id: 'msg-789',
        ticketId,
        senderId,
        content: 'Hello world',
        messageType: MessageType.TEXT,
        isRead: false,
        createdAt: new Date(),
        sender: {
          id: senderId,
          firstName: 'John',
          lastName: 'Doe',
          role: 'TENANT',
        },
        attachments: [],
      };

      mockChatMessageRepository.createMessage.mockResolvedValue(mockMessage);
      mockRedisClient.incr.mockReturnValue(1);
      mockRedisClient.publish.mockResolvedValue(true);

      const result = await service.sendMessage(ticketId, senderId, sendMessageDto);

      expect(result).toEqual({
        id: mockMessage.id,
        ticketId: mockMessage.ticketId,
        senderId: mockMessage.senderId,
        content: mockMessage.content,
        messageType: mockMessage.messageType,
        isRead: mockMessage.isRead,
        createdAt: mockMessage.createdAt,
        sender: {
          id: mockMessage.sender.id,
          firstName: mockMessage.sender.firstName,
          lastName: mockMessage.sender.lastName,
          role: mockMessage.sender.role,
          avatar: mockMessage.sender.avatar,
        },
        attachments: mockMessage.attachments,
      });

      expect(mockChatMessageRepository.createMessage).toHaveBeenCalledWith({
        ticketId,
        senderId,
        content: sendMessageDto.content,
        messageType: sendMessageDto.messageType,
      });

      expect(mockRedisClient.publish).toHaveBeenCalledWith(
        `ticket_chat:${ticketId}`,
        JSON.stringify({
          event: 'new_message',
          data: result,
        }),
      );
    });

    it('should throw ForbiddenException when rate limit exceeded', async () => {
      mockRedisClient.incr.mockReturnValue(61);

      await expect(
        service.sendMessage(ticketId, senderId, sendMessageDto),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should handle attachments when provided', async () => {
      const mockMessage = {
        id: 'msg-789',
        ticketId,
        senderId,
        content: 'Hello with attachment',
        messageType: MessageType.TEXT,
        isRead: false,
        createdAt: new Date(),
        sender: {
          id: senderId,
          firstName: 'John',
          lastName: 'Doe',
          role: 'TENANT',
        },
        attachments: [],
      };

      const sendMessageWithAttachments: SendMessageDto = {
        content: 'Hello with attachment',
        messageType: MessageType.TEXT,
        attachments: ['attachment-1', 'attachment-2'],
      };

      mockChatMessageRepository.createMessage.mockResolvedValue(mockMessage);
      mockChatMessageRepository.addAttachments.mockResolvedValue(true);
      mockChatMessageRepository.findById.mockResolvedValue({
        ...mockMessage,
        attachments: [
          { id: 'att-1', mediaFile: { id: 'file-1', filename: 'test.pdf' } },
        ],
      });
      mockRedisClient.incr.mockReturnValue(1);
      mockRedisClient.publish.mockResolvedValue(true);

      const result = await service.sendMessage(ticketId, senderId, sendMessageWithAttachments);

      expect(mockChatMessageRepository.addAttachments).toHaveBeenCalledWith(
        mockMessage.id,
        sendMessageWithAttachments.attachments,
      );

      expect(result.attachments).toHaveLength(1);
    });
  });

  describe('getMessages', () => {
    const ticketId = 'ticket-123';
    const userId = 'user-456';
    const query: GetMessagesQueryDto = {
      page: 1,
      limit: 20,
    };

    it('should return messages for a ticket', async () => {
      const mockMessages = [
        {
          id: 'msg-1',
          ticketId,
          senderId: 'user-789',
          content: 'Hello',
          messageType: MessageType.TEXT,
          isRead: false,
          createdAt: new Date(),
          sender: {
            id: 'user-789',
            firstName: 'Jane',
            lastName: 'Smith',
            role: 'TECHNICIAN',
          },
          attachments: [],
        },
      ];

      const total = 1;

      mockChatMessageRepository.findByTicketId.mockResolvedValue([mockMessages, total]);

      const result = await service.getMessages(ticketId, userId, query);

      expect(result).toEqual({
        messages: [
          {
            id: mockMessages[0].id,
            ticketId: mockMessages[0].ticketId,
            senderId: mockMessages[0].senderId,
            content: mockMessages[0].content,
            messageType: mockMessages[0].messageType,
            isRead: mockMessages[0].isRead,
            createdAt: mockMessages[0].createdAt,
            sender: {
              id: mockMessages[0].sender.id,
              firstName: mockMessages[0].sender.firstName,
              lastName: mockMessages[0].sender.lastName,
              role: mockMessages[0].sender.role,
              avatar: mockMessages[0].sender.avatar,
            },
            attachments: mockMessages[0].attachments,
          },
        ],
        total,
        page: 1,
        limit: 20,
      });

      expect(mockChatMessageRepository.markTicketMessagesAsRead).toHaveBeenCalledWith(
        ticketId,
        userId,
      );
    });

    it('should use default query values when not provided', async () => {
      mockChatMessageRepository.findByTicketId.mockResolvedValue([[], 0]);

      await service.getMessages(ticketId, userId, {});

      expect(mockChatMessageRepository.findByTicketId).toHaveBeenCalledWith(
        ticketId,
        { page: 1, limit: 50 },
      );
    });
  });

  describe('getUnreadCount', () => {
    it('should return unread message count', async () => {
      const ticketId = 'ticket-123';
      const userId = 'user-456';
      const unreadCount = 5;

      mockChatMessageRepository.getUnreadCount.mockResolvedValue(unreadCount);

      const result = await service.getUnreadCount(ticketId, userId);

      expect(result).toBe(unreadCount);
      expect(mockChatMessageRepository.getUnreadCount).toHaveBeenCalledWith(
        ticketId,
        userId,
      );
    });
  });

  describe('markMessageAsRead', () => {
    it('should mark message as read', async () => {
      const messageId = 'msg-789';
      const userId = 'user-456';
      const mockMessage = {
        id: messageId,
        ticketId: 'ticket-123',
        senderId: 'user-789', // Different from userId
        isRead: false,
      };

      mockChatMessageRepository.findById.mockResolvedValue(mockMessage);
      mockChatMessageRepository.markAsRead.mockResolvedValue(true);

      await service.markMessageAsRead(messageId, userId);

      expect(mockChatMessageRepository.markAsRead).toHaveBeenCalledWith(messageId);
    });

    it('should not mark own message as read', async () => {
      const messageId = 'msg-789';
      const userId = 'user-456';
      const mockMessage = {
        id: messageId,
        ticketId: 'ticket-123',
        senderId: userId, // Same as userId
        isRead: false,
      };

      mockChatMessageRepository.findById.mockResolvedValue(mockMessage);

      await service.markMessageAsRead(messageId, userId);

      expect(mockChatMessageRepository.markAsRead).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException when message not found', async () => {
      const messageId = 'msg-789';
      const userId = 'user-456';

      mockChatMessageRepository.findById.mockResolvedValue(null);

      await expect(
        service.markMessageAsRead(messageId, userId),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('extractMentions', () => {
    it('should extract mentions from message content', async () => {
      const privateMethod = (service as any).extractMentions.bind(service);

      const content = 'Hello @john and @jane, please check this @john123';
      const mentions = privateMethod(content);

      expect(mentions).toEqual(['john', 'jane', 'john123']);
    });

    it('should return empty array when no mentions found', async () => {
      const privateMethod = (service as any).extractMentions.bind(service);

      const content = 'Hello everyone, please check this';
      const mentions = privateMethod(content);

      expect(mentions).toEqual([]);
    });
  });
});