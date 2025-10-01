import { IsString, IsOptional, IsEnum, IsArray, IsUUID } from 'class-validator';
import { MessageType } from '../entities/chat-message.entity';

export class SendMessageDto {
  @IsString()
  content: string;

  @IsOptional()
  @IsEnum(MessageType)
  messageType?: MessageType = MessageType.TEXT;

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  attachments?: string[];
}