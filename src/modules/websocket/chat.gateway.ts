import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger, UseGuards } from '@nestjs/common';
import { ChatService } from '../chat/services/chat.service';
import { SendMessageDto } from '../chat/dtos/send-message.dto';
import { JwtService } from '@nestjs/jwt';
import { Inject } from '@nestjs/common';

@WebSocketGateway({
  cors: {
    origin: process.env.FRONTEND_URL || '*',
    credentials: true,
  },
  namespace: '/chat',
})
export class ChatGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(ChatGateway.name);

  constructor(
    private readonly chatService: ChatService,
    private readonly jwtService: JwtService,
    @Inject('REDIS_CLIENT') private readonly redisClient: any,
  ) {}

  afterInit(server: Server) {
    this.logger.log('WebSocket Gateway initialized');

    // Subscribe to Redis channels for message broadcasting
    this.setupRedisSubscriptions();
  }

  async handleConnection(client: Socket, ...args: any[]) {
    try {
      const token = client.handshake.auth.token || client.handshake.headers.authorization;

      if (!token) {
        client.disconnect();
        return;
      }

      const payload = this.jwtService.verify(token.replace('Bearer ', ''));
      const userId = payload.sub;

      // Join ticket-specific rooms
      const ticketId = client.handshake.query.ticketId as string;
      if (ticketId) {
        await client.join(`ticket:${ticketId}`);
        this.logger.log(`User ${userId} connected to ticket ${ticketId}`);
      }

      // Store user connection info
      await this.redisClient.set(`user_socket:${userId}`, client.id);
    } catch (error) {
      this.logger.error('Connection error:', error);
      client.disconnect();
    }
  }

  async handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('sendMessage')
  async handleMessage(
    client: Socket,
    payload: { ticketId: string; message: SendMessageDto },
  ) {
    try {
      const token = client.handshake.auth.token || client.handshake.headers.authorization;
      const payload_token = this.jwtService.verify(token.replace('Bearer ', ''));
      const userId = payload_token.sub;

      const message = await this.chatService.sendMessage(
        payload.ticketId,
        userId,
        payload.message,
      );

      // Broadcast to all clients in the ticket room
      this.server.to(`ticket:${payload.ticketId}`).emit('newMessage', message);

      return { success: true, message };
    } catch (error) {
      this.logger.error('Message send error:', error);
      client.emit('error', { message: 'Failed to send message' });
    }
  }

  @SubscribeMessage('markAsRead')
  async handleMarkAsRead(client: Socket, payload: { messageId: string }) {
    try {
      const token = client.handshake.auth.token || client.handshake.headers.authorization;
      const jwtPayload = this.jwtService.verify(token.replace('Bearer ', ''));
      const userId = jwtPayload.sub;

      await this.chatService.markMessageAsRead(payload.messageId, userId);

      client.emit('messageRead', { messageId: payload.messageId, success: true });
    } catch (error) {
      this.logger.error('Mark as read error:', error);
      client.emit('error', { message: 'Failed to mark message as read' });
    }
  }

  @SubscribeMessage('joinTicket')
  async handleJoinTicket(client: Socket, ticketId: string) {
    try {
      await client.join(`ticket:${ticketId}`);
      this.logger.log(`Client ${client.id} joined ticket ${ticketId}`);

      // Get unread count
      const token = client.handshake.auth.token || client.handshake.headers.authorization;
      const payload = this.jwtService.verify(token.replace('Bearer ', ''));
      const userId = payload.sub;

      const unreadCount = await this.chatService.getUnreadCount(ticketId, userId);
      client.emit('unreadCount', { ticketId, count: unreadCount });
    } catch (error) {
      this.logger.error('Join ticket error:', error);
    }
  }

  @SubscribeMessage('leaveTicket')
  async handleLeaveTicket(client: Socket, ticketId: string) {
    await client.leave(`ticket:${ticketId}`);
    this.logger.log(`Client ${client.id} left ticket ${ticketId}`);
  }

  @SubscribeMessage('typing')
  async handleTyping(client: Socket, payload: { ticketId: string; isTyping: boolean }) {
    client.to(`ticket:${payload.ticketId}`).emit('userTyping', {
      userId: client.id,
      isTyping: payload.isTyping,
    });
  }

  private setupRedisSubscriptions() {
    // Subscribe to ticket chat channels for cross-instance messaging
    this.redisClient.pSubscribe('ticket_chat:*', (message: string, channel: string) => {
      try {
        const ticketId = channel.split(':')[1];
        const data = JSON.parse(message);

        // Broadcast to all connected clients in this ticket room
        this.server.to(`ticket:${ticketId}`).emit(data.event, data.data);
      } catch (error) {
        this.logger.error('Redis message processing error:', error);
      }
    });
  }
}