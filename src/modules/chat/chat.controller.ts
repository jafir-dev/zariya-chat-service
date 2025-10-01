import {
  Controller,
  Get,
  Post,
  Put,
  Param,
  Body,
  Query,
  UseGuards,
  Request,
  Delete,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { ChatService } from './services/chat.service';
import { SendMessageDto } from './dtos/send-message.dto';
import { GetMessagesQueryDto } from './dtos/get-messages-query.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RoleBasedAccessGuard } from '../auth/guards/role-based-access.guard';
import { TicketAccessGuard } from '../auth/guards/ticket-access.guard';
import { ChatPermission, Permissions } from '../auth/decorators/permissions.decorator';
import { ChatMessageResponseDto } from './dtos/chat-message-response.dto';

@ApiTags('chat')
@Controller('tickets/:ticketId/chat')
@UseGuards(JwtAuthGuard, TicketAccessGuard)
@ApiBearerAuth()
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Get()
  @ApiOperation({ summary: 'Get chat messages for a ticket' })
  @ApiResponse({
    status: 200,
    description: 'Messages retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        messages: {
          type: 'array',
          items: { $ref: '#/components/schemas/ChatMessageResponseDto' }
        },
        total: { type: 'number' },
        page: { type: 'number' },
        limit: { type: 'number' }
      }
    }
  })
  @Permissions(ChatPermission.VIEW_CHAT)
  async getMessages(
    @Param('ticketId') ticketId: string,
    @Query() query: GetMessagesQueryDto,
    @Request() req,
  ): Promise<{
    messages: ChatMessageResponseDto[];
    total: number;
    page: number;
    limit: number;
  }> {
    return await this.chatService.getMessages(ticketId, req.user.id, query);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Get unread message count for a ticket' })
  @ApiResponse({
    status: 200,
    description: 'Unread count retrieved',
    schema: {
      type: 'object',
      properties: {
        count: { type: 'number' }
      }
    }
  })
  @Permissions(ChatPermission.VIEW_CHAT)
  async getUnreadCount(
    @Param('ticketId') ticketId: string,
    @Request() req,
  ): Promise<{ count: number }> {
    const count = await this.chatService.getUnreadCount(ticketId, req.user.id);
    return { count };
  }

  @Post()
  @ApiOperation({ summary: 'Send a chat message' })
  @ApiResponse({
    status: 201,
    description: 'Message sent successfully',
    type: ChatMessageResponseDto
  })
  @Permissions(ChatPermission.SEND_MESSAGE)
  async sendMessage(
    @Param('ticketId') ticketId: string,
    @Body() sendMessageDto: SendMessageDto,
    @Request() req,
  ): Promise<ChatMessageResponseDto> {
    return await this.chatService.sendMessage(ticketId, req.user.id, sendMessageDto);
  }

  @Put(':messageId/read')
  @ApiOperation({ summary: 'Mark a message as read' })
  @ApiResponse({ status: 200, description: 'Message marked as read' })
  @Permissions(ChatPermission.MARK_AS_READ)
  async markMessageAsRead(
    @Param('ticketId') ticketId: string,
    @Param('messageId') messageId: string,
    @Request() req,
  ): Promise<{ success: boolean }> {
    await this.chatService.markMessageAsRead(messageId, req.user.id);
    return { success: true };
  }
}