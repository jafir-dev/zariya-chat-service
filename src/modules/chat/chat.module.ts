import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChatController } from './chat.controller';
import { ChatService } from './services/chat.service';
import { ContentSecurityService } from './services/content-security.service';
import { ChatMessageRepository } from './repositories/chat-message.repository';
import { ChatMessage } from './entities/chat-message.entity';
import { MessageAttachment } from './entities/message-attachment.entity';
import { DatabaseModule } from '../database/database.module';
import { RedisModule } from '../redis/redis.module';
import { JwtModule } from '@nestjs/jwt';
import { RoleBasedAccessGuard } from '../auth/guards/role-based-access.guard';
import { TicketAccessGuard } from '../auth/guards/ticket-access.guard';

@Module({
  imports: [
    DatabaseModule,
    RedisModule,
    JwtModule,
    TypeOrmModule.forFeature([ChatMessage, MessageAttachment]),
  ],
  controllers: [ChatController],
  providers: [
    ChatService,
    ChatMessageRepository,
    ContentSecurityService,
    RoleBasedAccessGuard,
    TicketAccessGuard
  ],
  exports: [ChatService, ChatMessageRepository, ContentSecurityService],
})
export class ChatModule {}