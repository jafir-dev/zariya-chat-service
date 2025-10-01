import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn } from 'typeorm';

export enum MediaCategory {
  ISSUE_PHOTO = 'ISSUE_PHOTO',
  ISSUE_VIDEO = 'ISSUE_VIDEO',
  BEFORE_PHOTO = 'BEFORE_PHOTO',
  AFTER_PHOTO = 'AFTER_PHOTO',
  BEFORE_VIDEO = 'BEFORE_VIDEO',
  AFTER_VIDEO = 'AFTER_VIDEO',
  DOCUMENT = 'DOCUMENT',
}

@Entity('media_files')
export class MediaFile {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  filename: string;

  @Column({ name: 'original_filename' })
  originalFilename: string;

  @Column({ name: 'storage_path' })
  storagePath: string;

  @Column({ name: 'mime_type' })
  mimeType: string;

  @Column({ name: 'file_size', type: 'bigint' })
  fileSize: number;

  @Column({
    type: 'enum',
    enum: MediaCategory,
  })
  category: MediaCategory;

  @Column({ name: 'uploaded_by' })
  uploadedBy: string;

  @Column({ name: 'ticket_id', nullable: true })
  ticketId?: string;

  @Column({ type: 'json', nullable: true })
  metadata?: any;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}