import { Test, TestingModule } from '@nestjs/testing';
import { ChatGateway } from '../../src/modules/websocket/chat.gateway';
import { ChatService } from '../../src/modules/chat/services/chat.service';
import { Socket } from 'socket.io';
import { WsException } from '@nestjs/websockets';

describe('ChatGateway', () => {
  let gateway: ChatGateway;
  let chatService: ChatService;
  let server: any;
  let client: any;

  const mockChatService = {
    getUnreadCount: jest.fn(),
    markTicketMessagesAsRead: jest.fn(),
  };

  const mockSocket = {
    id: 'socket-123',
    handshake: {
      query: {
        ticketId: 'ticket-123',
        token: 'valid-jwt-token',
      },
      headers: {},
    },
    join: jest.fn(),
    leave: jest.fn(),
    emit: jest.fn(),
    disconnect: jest.fn(),
  } as unknown as Socket;

  const mockServer = {
    to: jest.fn().mockReturnThis(),
    emit: jest.fn(),
    in: jest.fn().mockReturnThis(),
    fetchSockets: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ChatGateway,
        {
          provide: ChatService,
          useValue: mockChatService,
        },
      ],
    }).compile();

    gateway = module.get<ChatGateway>(ChatGateway);
    chatService = module.get<ChatService>(ChatService);

    // Mock the server
    gateway['server'] = mockServer;
    server = mockServer;
    client = mockSocket;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('afterInit', () => {
    it('should log gateway initialization', () => {
      const loggerSpy = jest.spyOn(gateway['logger'], 'log');
      gateway.afterInit(server);
      expect(loggerSpy).toHaveBeenCalledWith('ChatGateway initialized');
    });
  });

  describe('handleConnection', () => {
    it('should handle successful connection', () => {
      const loggerSpy = jest.spyOn(gateway['logger'], 'log');

      gateway.handleConnection(client);

      expect(client.join).toHaveBeenCalledWith('ticket-123');
      expect(loggerSpy).toHaveBeenCalledWith(`Client connected: ${client.id} to ticket: ticket-123`);
    });

    it('should handle connection with missing ticketId', () => {
      const clientWithoutTicket = {
        ...mockSocket,
        handshake: {
          query: {},
          headers: {},
        },
      } as unknown as Socket;

      const loggerSpy = jest.spyOn(gateway['logger'], 'warn');

      gateway.handleConnection(clientWithoutTicket);

      expect(loggerSpy).toHaveBeenCalledWith(`Client connected without ticketId: ${clientWithoutTicket.id}`);
    });
  });

  describe('handleDisconnect', () => {
    it('should handle disconnection', () => {
      const loggerSpy = jest.spyOn(gateway['logger'], 'log');

      gateway.handleDisconnect(client);

      expect(loggerSpy).toHaveBeenCalledWith(`Client disconnected: ${client.id}`);
    });
  });

  describe('joinTicketRoom', () => {
    it('should join ticket room successfully', () => {
      const ticketId = 'ticket-123';
      const userId = 'user-456';

      gateway.joinTicketRoom(client, { ticketId, userId });

      expect(client.join).toHaveBeenCalledWith(`ticket:${ticketId}`);
      expect(client.emit).toHaveBeenCalledWith('joinedRoom', { ticketId, userId });
    });

    it('should throw WsException for missing ticketId', () => {
      const userId = 'user-456';

      expect(() => {
        gateway.joinTicketRoom(client, { ticketId: '', userId });
      }).toThrow(WsException);
    });

    it('should throw WsException for missing userId', () => {
      const ticketId = 'ticket-123';

      expect(() => {
        gateway.joinTicketRoom(client, { ticketId, userId: '' });
      }).toThrow(WsException);
    });
  });

  describe('leaveTicketRoom', () => {
    it('should leave ticket room successfully', () => {
      const ticketId = 'ticket-123';

      gateway.leaveTicketRoom(client, { ticketId });

      expect(client.leave).toHaveBeenCalledWith(`ticket:${ticketId}`);
      expect(client.emit).toHaveBeenCalledWith('leftRoom', { ticketId });
    });

    it('should throw WsException for missing ticketId', () => {
      expect(() => {
        gateway.leaveTicketRoom(client, { ticketId: '' });
      }).toThrow(WsException);
    });
  });

  describe('handleTyping', () => {
    it('should broadcast typing event', () => {
      const ticketId = 'ticket-123';
      const userId = 'user-456';
      const isTyping = true;

      gateway.handleTyping(client, { ticketId, userId, isTyping });

      expect(server.to).toHaveBeenCalledWith(`ticket:${ticketId}`);
      expect(server.emit).toHaveBeenCalledWith('userTyping', { userId, isTyping });
    });

    it('should throw WsException for missing parameters', () => {
      expect(() => {
        gateway.handleTyping(client, { ticketId: '', userId: 'user-456', isTyping: true });
      }).toThrow(WsException);
    });
  });

  describe('handleMessageRead', () => {
    it('should mark messages as read and broadcast event', async () => {
      const ticketId = 'ticket-123';
      const userId = 'user-456';

      mockChatService.markTicketMessagesAsRead.mockResolvedValue(true);

      await gateway.handleMessageRead(client, { ticketId, userId });

      expect(mockChatService.markTicketMessagesAsRead).toHaveBeenCalledWith(ticketId, userId);
      expect(server.to).toHaveBeenCalledWith(`ticket:${ticketId}`);
      expect(server.emit).toHaveBeenCalledWith('messagesRead', { ticketId, userId });
    });

    it('should handle errors when marking messages as read', async () => {
      const ticketId = 'ticket-123';
      const userId = 'user-456';

      mockChatService.markTicketMessagesAsRead.mockRejectedValue(new Error('Database error'));

      await expect(
        gateway.handleMessageRead(client, { ticketId, userId })
      ).rejects.toThrow('Failed to mark messages as read');
    });
  });

  describe('handleUnreadCountRequest', () => {
    it('should return unread count for ticket', async () => {
      const ticketId = 'ticket-123';
      const userId = 'user-456';
      const unreadCount = 5;

      mockChatService.getUnreadCount.mockResolvedValue(unreadCount);

      await gateway.handleUnreadCountRequest(client, { ticketId, userId });

      expect(mockChatService.getUnreadCount).toHaveBeenCalledWith(ticketId, userId);
      expect(client.emit).toHaveBeenCalledWith('unreadCount', { ticketId, count: unreadCount });
    });

    it('should handle errors when getting unread count', async () => {
      const ticketId = 'ticket-123';
      const userId = 'user-456';

      mockChatService.getUnreadCount.mockRejectedValue(new Error('Database error'));

      await expect(
        gateway.handleUnreadCountRequest(client, { ticketId, userId })
      ).rejects.toThrow('Failed to get unread count');
    });
  });

  describe('broadcastMessage', () => {
    it('should broadcast message to ticket room', () => {
      const ticketId = 'ticket-123';
      const message = {
        id: 'msg-123',
        ticketId,
        senderId: 'user-456',
        content: 'Hello world',
        messageType: 'TEXT',
      };

      gateway.broadcastMessage(ticketId, message);

      expect(server.to).toHaveBeenCalledWith(`ticket:${ticketId}`);
      expect(server.emit).toHaveBeenCalledWith('newMessage', message);
    });
  });

  describe('broadcastUserConnected', () => {
    it('should broadcast user connected event', () => {
      const ticketId = 'ticket-123';
      const user = {
        id: 'user-456',
        firstName: 'John',
        lastName: 'Doe',
        role: 'TENANT',
      };

      gateway.broadcastUserConnected(ticketId, user);

      expect(server.to).toHaveBeenCalledWith(`ticket:${ticketId}`);
      expect(server.emit).toHaveBeenCalledWith('userConnected', user);
    });
  });

  describe('broadcastUserDisconnected', () => {
    it('should broadcast user disconnected event', () => {
      const ticketId = 'ticket-123';
      const userId = 'user-456';

      gateway.broadcastUserDisconnected(ticketId, userId);

      expect(server.to).toHaveBeenCalledWith(`ticket:${ticketId}`);
      expect(server.emit).toHaveBeenCalledWith('userDisconnected', { userId });
    });
  });
});