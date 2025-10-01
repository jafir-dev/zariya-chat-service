import { ApiProperty } from '@nestjs/swagger';
import { MessageType } from '../entities/chat-message.entity';

export class ChatMessageResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  ticketId: string;

  @ApiProperty()
  senderId: string;

  @ApiProperty()
  content: string;

  @ApiProperty({ enum: MessageType })
  messageType: MessageType;

  @ApiProperty({ type: [Object], required: false })
  attachments?: any[];

  @ApiProperty()
  isRead: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  sender: {
    id: string;
    firstName: string;
    lastName: string;
    role: string;
    avatar?: string;
  };
}