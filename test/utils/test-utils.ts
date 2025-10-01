import * as request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';

export class TestUtils {
  constructor(
    private app: INestApplication,
    private redisClient: Redis,
  ) {}

  static async create(app: INestApplication, redisClient: Redis): Promise<TestUtils> {
    return new TestUtils(app, redisClient);
  }

  // User utilities
  createTestUser(overrides = {}) {
    return {
      id: `user-${Date.now()}`,
      firstName: 'Test',
      lastName: 'User',
      role: 'TENANT',
      email: `test-${Date.now()}@example.com`,
      avatar: null,
      ...overrides,
    };
  }

  // Ticket utilities
  createTestTicket(overrides = {}) {
    return {
      id: `ticket-${Date.now()}`,
      title: 'Test Ticket',
      description: 'Test ticket description',
      status: 'OPEN',
      priority: 'MEDIUM',
      tenantId: `user-${Date.now()}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...overrides,
    };
  }

  // Message utilities
  createTestMessage(ticketId: string, userId: string, overrides = {}) {
    return {
      content: `Test message ${Date.now()}`,
      messageType: 'TEXT',
      ticketId,
      senderId: userId,
      attachments: [],
      ...overrides,
    };
  }

  // Authentication utilities
  async authenticateUser(userData: any) {
    // In a real application, this would call your auth service
    // For testing, we'll return a mock JWT token
    return `mock-jwt-token-${userData.id}`;
  }

  // API request utilities
  async sendMessage(ticketId: string, messageData: any, authToken: string) {
    return request(this.app.getHttpServer())
      .post(`/tickets/${ticketId}/chat`)
      .set('Authorization', `Bearer ${authToken}`)
      .send(messageData);
  }

  async getMessages(ticketId: string, authToken: string, query = {}) {
    return request(this.app.getHttpServer())
      .get(`/tickets/${ticketId}/chat`)
      .set('Authorization', `Bearer ${authToken}`)
      .query(query);
  }

  async getUnreadCount(ticketId: string, authToken: string) {
    return request(this.app.getHttpServer())
      .get(`/tickets/${ticketId}/chat/unread-count`)
      .set('Authorization', `Bearer ${authToken}`);
  }

  async markMessageAsRead(ticketId: string, messageId: string, authToken: string) {
    return request(this.app.getHttpServer())
      .put(`/tickets/${ticketId}/chat/${messageId}/read`)
      .set('Authorization', `Bearer ${authToken}`);
  }

  // Redis utilities
  async getRedisKeys(pattern: string): Promise<string[]> {
    return this.redisClient.keys(pattern);
  }

  async getRedisValue(key: string): Promise<string | null> {
    return this.redisClient.get(key);
  }

  async setRedisValue(key: string, value: string, ttl?: number): Promise<void> {
    if (ttl) {
      await this.redisClient.setex(key, ttl, value);
    } else {
      await this.redisClient.set(key, value);
    }
  }

  async deleteRedisKey(key: string): Promise<void> {
    await this.redisClient.del(key);
  }

  async flushRedis(): Promise<void> {
    await this.redisClient.flushdb();
  }

  async getRedisList(key: string, start = 0, end = -1): Promise<string[]> {
    return this.redisClient.lrange(key, start, end);
  }

  // Wait utilities
  async waitForCondition(
    condition: () => boolean,
    timeout = 5000,
    interval = 100
  ): Promise<void> {
    const startTime = Date.now();

    while (Date.now() - startTime < timeout) {
      if (condition()) {
        return;
      }
      await this.sleep(interval);
    }

    throw new Error('Condition not met within timeout');
  }

  async sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // WebSocket utilities (for testing)
  async createWebSocketConnection(url: string, token: string): Promise<WebSocket> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${url}?token=${token}`);

      ws.onopen = () => resolve(ws);
      ws.onerror = (error) => reject(error);

      // Add timeout
      setTimeout(() => reject(new Error('WebSocket connection timeout')), 5000);
    });
  }

  async waitForWebSocketMessage(ws: WebSocket, timeout = 5000): Promise<any> {
    return new Promise((resolve, reject) => {
      const handler = (event: MessageEvent) => {
        ws.removeEventListener('message', handler);
        resolve(JSON.parse(event.data));
      };

      ws.addEventListener('message', handler);

      // Add timeout
      setTimeout(() => {
        ws.removeEventListener('message', handler);
        reject(new Error('WebSocket message timeout'));
      }, timeout);
    });
  }

  sendWebSocketMessage(ws: WebSocket, message: any): void {
    ws.send(JSON.stringify(message));
  }

  // Test data cleanup
  async cleanupTestData(): Promise<void> {
    // Clean up Redis
    await this.flushRedis();

    // Additional cleanup logic can be added here
    // For example, cleaning up database tables
  }

  // Rate limiting utilities
  async simulateRateLimiting(userId: string, count: number): Promise<void> {
    const key = `chat_rate_limit:${userId}`;
    for (let i = 0; i < count; i++) {
      await this.redisClient.incr(key);
    }
    await this.redisClient.expire(key, 60);
  }

  async getRateLimitCount(userId: string): Promise<number> {
    const key = `chat_rate_limit:${userId}`;
    const count = await this.redisClient.get(key);
    return count ? parseInt(count) : 0;
  }

  // Security testing utilities
  async createMaliciousMessage(): Promise<any> {
    return {
      content: 'Download this virus.exe and get free money!',
      messageType: 'TEXT',
      attachments: [],
    };
  }

  async createSpamMessage(): Promise<any> {
    return {
      content: 'CLICK HERE FOR FREE MONEY!!! http://spam.com',
      messageType: 'TEXT',
      attachments: [],
    };
  }

  async createMessageWithPersonalInfo(): Promise<any> {
    return {
      content: 'My SSN is 123-45-6789 and email is test@example.com',
      messageType: 'TEXT',
      attachments: [],
    };
  }

  async getSecurityEvents(date?: string): Promise<any[]> {
    const key = `security_events:${date || new Date().toISOString().split('T')[0]}`;
    const events = await this.redisClient.lrange(key, 0, -1);
    return events.map(event => JSON.parse(event));
  }

  // Performance testing utilities
  async measureApiCall(
    apiCall: () => Promise<any>,
    iterations = 1
  ): Promise<{ totalTime: number; averageTime: number; minTime: number; maxTime: number }> {
    const times: number[] = [];

    for (let i = 0; i < iterations; i++) {
      const start = Date.now();
      await apiCall();
      const end = Date.now();
      times.push(end - start);
    }

    return {
      totalTime: times.reduce((sum, time) => sum + time, 0),
      averageTime: times.reduce((sum, time) => sum + time, 0) / times.length,
      minTime: Math.min(...times),
      maxTime: Math.max(...times),
    };
  }

  // Batch operations
  async sendBatchMessages(
    ticketId: string,
    userId: string,
    count: number,
    authToken: string
  ): Promise<any[]> {
    const messages = [];
    const promises = [];

    for (let i = 0; i < count; i++) {
      const messageData = this.createTestMessage(ticketId, userId, {
        content: `Batch message ${i + 1}`,
      });

      promises.push(
        this.sendMessage(ticketId, messageData, authToken)
          .then(response => messages.push(response.body))
      );
    }

    await Promise.all(promises);
    return messages;
  }

  // Error handling utilities
  async expectError(
    apiCall: () => Promise<any>,
    expectedStatus: number,
    expectedMessage?: string
  ): Promise<void> {
    try {
      await apiCall();
      fail('Expected error but got success');
    } catch (error) {
      expect(error.response.status).toBe(expectedStatus);
      if (expectedMessage) {
        expect(error.response.body.message).toContain(expectedMessage);
      }
    }
  }
}