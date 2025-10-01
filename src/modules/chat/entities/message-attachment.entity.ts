import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { ChatMessage } from './chat-message.entity';
import { MediaFile } from '../../../common/entities/media-file.entity';

@Entity('message_attachments')
@Index(['messageId'])
@Index(['mediaFileId'])
export class MessageAttachment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'message_id' })
  messageId: string;

  @Column({ name: 'media_file_id' })
  mediaFileId: string;

  @ManyToOne(() => ChatMessage, (message) => message.attachments, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'message_id' })
  message: ChatMessage;

  @ManyToOne(() => MediaFile)
  @JoinColumn({ name: 'media_file_id' })
  mediaFile: MediaFile;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}