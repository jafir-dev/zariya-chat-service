import { Redis } from 'ioredis';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { INestApplication } from '@nestjs/common';

let app: INestApplication;
let redisClient: Redis;

beforeAll(async () => {
  // Setup Redis connection for tests
  redisClient = new Redis({
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379'),
    password: process.env.REDIS_PASSWORD,
  });

  // Clean up Redis before tests
  await redisClient.flushdb();
});

afterAll(async () => {
  // Clean up after tests
  if (redisClient) {
    await redisClient.flushdb();
    await redisClient.quit();
  }

  if (app) {
    await app.close();
  }
});

beforeEach(async () => {
  // Clean up Redis before each test
  await redisClient.flushdb();
});

// Global test utilities
global.testUtils = {
  createTestUser: () => ({
    id: `user-${Date.now()}`,
    firstName: 'Test',
    lastName: 'User',
    role: 'TENANT',
    email: `test-${Date.now()}@example.com`,
  }),

  createTestTicket: () => ({
    id: `ticket-${Date.now()}`,
    title: 'Test Ticket',
    description: 'Test ticket description',
    status: 'OPEN',
    priority: 'MEDIUM',
    tenantId: `user-${Date.now()}`,
  }),

  createTestMessage: (ticketId: string, userId: string) => ({
    content: `Test message ${Date.now()}`,
    messageType: 'TEXT',
    ticketId,
    senderId: userId,
    attachments: [],
  }),

  waitForCondition: (condition: () => boolean, timeout = 5000) => {
    return new Promise((resolve, reject) => {
      const startTime = Date.now();
      const interval = setInterval(() => {
        if (condition()) {
          clearInterval(interval);
          resolve(true);
        } else if (Date.now() - startTime > timeout) {
          clearInterval(interval);
          reject(new Error('Condition not met within timeout'));
        }
      }, 100);
    });
  },

  sleep: (ms: number) => new Promise(resolve => setTimeout(resolve, ms)),
};

// Mock JWT verification
jest.mock('../src/modules/auth/guards/jwt-auth.guard', () => ({
  JwtAuthGuard: jest.fn().mockImplementation(() => ({
    canActivate: (context) => {
      const request = context.switchToHttp().getRequest();
      request.user = testUtils.createTestUser();
      return true;
    },
  })),
}));