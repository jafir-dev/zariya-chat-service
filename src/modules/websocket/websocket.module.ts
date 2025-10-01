import { Module } from '@nestjs/common';
import { ChatGateway } from './chat.gateway';
import { RedisModule } from '../redis/redis.module';
import { ChatModule } from '../chat/chat.module';

@Module({
  imports: [RedisModule, ChatModule],
  providers: [ChatGateway],
})
export class WebsocketModule {}