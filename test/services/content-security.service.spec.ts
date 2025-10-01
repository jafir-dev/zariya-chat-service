import { Test, TestingModule } from '@nestjs/testing';
import { ContentSecurityService, ContentViolation, ContentValidationResult } from '../../src/modules/chat/services/content-security.service';
import { BadRequestException } from '@nestjs/common';

describe('ContentSecurityService', () => {
  let service: ContentSecurityService;
  let redisClient: any;

  const mockRedisClient = {
    incr: jest.fn(),
    expire: jest.fn(),
    lpush: jest.fn(),
    lrange: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ContentSecurityService,
        {
          provide: 'REDIS_CLIENT',
          useValue: mockRedisClient,
        },
      ],
    }).compile();

    service = module.get<ContentSecurityService>(ContentSecurityService);
    redisClient = module.get('REDIS_CLIENT');
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('validateMessageContent', () => {
    const userId = 'user-123';

    it('should validate clean content successfully', async () => {
      const content = 'Hello, how are you today?';

      mockRedisClient.incr.mockReturnValue(1);

      const result = await service.validateMessageContent(content, userId);

      expect(result).toEqual({
        isValid: true,
        sanitizedContent: content,
        violations: [],
        riskScore: 0,
      });
    });

    it('should detect and filter profanity', async () => {
      const content = 'This is fucking stupid!';

      mockRedisClient.incr.mockReturnValue(1);

      const result = await service.validateMessageContent(content, userId);

      expect(result.isValid).toBe(true);
      expect(result.violations).toHaveLength(2);
      expect(result.violations[0].type).toBe('profanity');
      expect(result.violations[1].type).toBe('profanity');
      expect(result.sanitizedContent).toBe('This is ******* *****!');
    });

    it('should detect spam patterns', async () => {
      const content = 'Click here for free money! Limited time offer.';

      mockRedisClient.incr.mockReturnValue(1);

      const result = await service.validateMessageContent(content, userId);

      expect(result.violations).toHaveLength(1);
      expect(result.violations[0].type).toBe('spam');
      expect(result.riskScore).toBeGreaterThan(0);
    });

    it('should detect personal information', async () => {
      const content = 'My SSN is 123-45-6789 and email is test@example.com';

      mockRedisClient.incr.mockReturnValue(1);

      const result = await service.validateMessageContent(content, userId);

      expect(result.violations).toHaveLength(2);
      expect(result.violations[0].type).toBe('personal_info');
      expect(result.violations[1].type).toBe('personal_info');
      expect(result.sanitizedContent).toContain('[REDACTED]');
    });

    it('should detect malicious links', async () => {
      const content = 'Download this file.exe for free';

      mockRedisClient.incr.mockReturnValue(1);

      const result = await service.validateMessageContent(content, userId);

      expect(result.isValid).toBe(false);
      expect(result.violations).toHaveLength(1);
      expect(result.violations[0].type).toBe('malicious_link');
      expect(result.violations[0].severity).toBe('critical');
    });

    it('should enforce rate limiting', async () => {
      const content = 'This is a normal message';

      mockRedisClient.incr.mockReturnValue(31);

      await expect(
        service.validateMessageContent(content, userId)
      ).rejects.toThrow(BadRequestException);
    });

    it('should handle Redis errors gracefully', async () => {
      const content = 'Hello world';

      mockRedisClient.incr.mockRejectedValue(new Error('Redis error'));

      const result = await service.validateMessageContent(content, userId);

      expect(result.isValid).toBe(true);
      expect(result.violations).toHaveLength(0);
      expect(result.riskScore).toBe(0);
    });

    it('should log security events when violations are detected', async () => {
      const content = 'This is fucking stupid!';

      mockRedisClient.incr.mockReturnValue(1);
      mockRedisClient.lpush.mockResolvedValue(1);

      await service.validateMessageContent(content, userId);

      expect(mockRedisClient.lpush).toHaveBeenCalledWith(
        expect.stringContaining('security_events:'),
        expect.stringContaining('"userId":"user-123"')
      );
    });
  });

  describe('checkForSpam', () => {
    it('should detect spam keywords', () => {
      const content = 'Click here for free money and win prizes!';

      // Access private method for testing
      const violations = (service as any).checkForSpam(content);

      expect(violations).toHaveLength(1);
      expect(violations[0].type).toBe('spam');
      expect(violations[0].matchedText).toContain('free money');
    });

    it('should detect URLs in content', () => {
      const content = 'Visit https://example.com for more info';

      const violations = (service as any).checkForSpam(content);

      expect(violations).toHaveLength(1);
      expect(violations[0].type).toBe('spam');
      expect(violations[0].matchedText).toContain('https://example.com');
    });

    it('should not detect spam in clean content', () => {
      const content = 'Hello, how are you today?';

      const violations = (service as any).checkForSpam(content);

      expect(violations).toHaveLength(0);
    });
  });

  describe('checkForProfanity', () => {
    it('should detect profanity', () => {
      const content = 'This is fucking stupid!';

      const violations = (service as any).checkForProfanity(content);

      expect(violations).toHaveLength(2);
      expect(violations[0].type).toBe('profanity');
      expect(violations[1].type).toBe('profanity');
    });

    it('should not detect profanity in clean content', () => {
      const content = 'Hello, how are you today?';

      const violations = (service as any).checkForProfanity(content);

      expect(violations).toHaveLength(0);
    });
  });

  describe('checkForPersonalInfo', () => {
    it('should detect SSN', () => {
      const content = 'My SSN is 123-45-6789';

      const violations = (service as any).checkForPersonalInfo(content);

      expect(violations).toHaveLength(1);
      expect(violations[0].type).toBe('personal_info');
    });

    it('should detect email addresses', () => {
      const content = 'Email me at test@example.com';

      const violations = (service as any).checkForPersonalInfo(content);

      expect(violations).toHaveLength(1);
      expect(violations[0].type).toBe('personal_info');
    });

    it('should detect phone numbers', () => {
      const content = 'Call me at 123-456-7890';

      const violations = (service as any).checkForPersonalInfo(content);

      expect(violations).toHaveLength(1);
      expect(violations[0].type).toBe('personal_info');
    });

    it('should not detect personal info in clean content', () => {
      const content = 'Hello, how are you today?';

      const violations = (service as any).checkForPersonalInfo(content);

      expect(violations).toHaveLength(0);
    });
  });

  describe('checkForMaliciousLinks', () => {
    it('should detect executable files', () => {
      const content = 'Download file.exe';

      const violations = (service as any).checkForMaliciousLinks(content);

      expect(violations).toHaveLength(1);
      expect(violations[0].type).toBe('malicious_link');
      expect(violations[0].severity).toBe('critical');
    });

    it('should detect URL shorteners', () => {
      const content = 'Check this bit.ly link';

      const violations = (service as any).checkForMaliciousLinks(content);

      expect(violations).toHaveLength(1);
      expect(violations[0].type).toBe('malicious_link');
    });

    it('should not detect malicious links in clean content', () => {
      const content = 'Hello, how are you today?';

      const violations = (service as any).checkForMaliciousLinks(content);

      expect(violations).toHaveLength(0);
    });
  });

  describe('sanitizeContent', () => {
    it('should redact personal information', () => {
      const content = 'My SSN is 123-45-6789 and email is test@example.com';
      const violations: ContentViolation[] = [
        {
          type: 'personal_info',
          severity: 'high',
          description: 'Personal information detected',
          matchedText: '123-45-6789',
        },
        {
          type: 'personal_info',
          severity: 'high',
          description: 'Personal information detected',
          matchedText: 'test@example.com',
        },
      ];

      const result = (service as any).sanitizeContent(content, violations);

      expect(result).toBe('My SSN is [REDACTED] and email is [REDACTED]');
    });

    it('should remove malicious links', () => {
      const content = 'Download this file.exe now';
      const violations: ContentViolation[] = [
        {
          type: 'malicious_link',
          severity: 'critical',
          description: 'Potentially malicious link detected',
          matchedText: 'file.exe',
        },
      ];

      const result = (service as any).sanitizeContent(content, violations);

      expect(result).toBe('Download this [MALICIOUS LINK REMOVED] now');
    });

    it('should filter profanity', () => {
      const content = 'This is fucking stupid!';
      const violations: ContentViolation[] = [
        {
          type: 'profanity',
          severity: 'low',
          description: 'Inappropriate language detected',
          matchedText: 'fucking',
        },
        {
          type: 'profanity',
          severity: 'low',
          description: 'Inappropriate language detected',
          matchedText: 'stupid',
        },
      ];

      const result = (service as any).sanitizeContent(content, violations);

      expect(result).toBe('This is ******* *****!');
    });

    it('should return original content if no violations', () => {
      const content = 'Hello, how are you today?';
      const violations: ContentViolation[] = [];

      const result = (service as any).sanitizeContent(content, violations);

      expect(result).toBe(content);
    });
  });

  describe('getSeverityWeight', () => {
    it('should return correct weights for severity levels', () => {
      const privateMethod = (service as any).getSeverityWeight.bind(service);

      expect(privateMethod('low')).toBe(10);
      expect(privateMethod('medium')).toBe(25);
      expect(privateMethod('high')).toBe(50);
      expect(privateMethod('critical')).toBe(100);
      expect(privateMethod('unknown')).toBe(0);
    });
  });

  describe('checkContentRateLimit', () => {
    it('should allow content within rate limit', async () => {
      const userId = 'user-123';

      mockRedisClient.incr.mockReturnValue(10);
      mockRedisClient.expire.mockResolvedValue(1);

      await expect(
        (service as any).checkContentRateLimit(userId)
      ).resolves.not.toThrow();

      expect(mockRedisClient.expire).toHaveBeenCalledWith(
        expect.stringContaining('content_rate_limit:user-123:'),
        60
      );
    });

    it('should throw exception when rate limit exceeded', async () => {
      const userId = 'user-123';

      mockRedisClient.incr.mockReturnValue(31);

      await expect(
        (service as any).checkContentRateLimit(userId)
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getSecurityStats', () => {
    it('should return security statistics', async () => {
      const userId = 'user-123';
      const mockEvents = [
        JSON.stringify({
          userId,
          timestamp: new Date().toISOString(),
          content: 'test content',
          violations: [{ type: 'profanity', severity: 'low' }],
          riskScore: 10,
        }),
        JSON.stringify({
          userId: 'other-user',
          timestamp: new Date().toISOString(),
          content: 'other content',
          violations: [{ type: 'spam', severity: 'medium' }],
          riskScore: 25,
        }),
      ];

      mockRedisClient.lrange.mockResolvedValue(mockEvents);

      const result = await service.getSecurityStats(userId);

      expect(result.totalEvents).toBe(2);
      expect(result.highRiskEvents).toBe(0);
      expect(result.userStats).toBeDefined();
      expect(result.userStats.userId).toBe(userId);
      expect(result.userStats.eventCount).toBe(1);
      expect(result.userStats.averageRiskScore).toBe(10);
    });

    it('should return general statistics without userId', async () => {
      const mockEvents = [
        JSON.stringify({
          userId: 'user-1',
          timestamp: new Date().toISOString(),
          content: 'test content',
          violations: [{ type: 'profanity', severity: 'low' }],
          riskScore: 10,
        }),
        JSON.stringify({
          userId: 'user-2',
          timestamp: new Date().toISOString(),
          content: 'other content',
          violations: [{ type: 'spam', severity: 'high' }],
          riskScore: 50,
        }),
      ];

      mockRedisClient.lrange.mockResolvedValue(mockEvents);

      const result = await service.getSecurityStats();

      expect(result.totalEvents).toBe(2);
      expect(result.highRiskEvents).toBe(1);
      expect(result.userStats).toBeUndefined();
    });
  });
});