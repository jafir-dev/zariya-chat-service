import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { Inject } from '@nestjs/common';

export interface ContentValidationResult {
  isValid: boolean;
  sanitizedContent?: string;
  violations: ContentViolation[];
  riskScore: number;
}

export interface ContentViolation {
  type: 'profanity' | 'spam' | 'personal_info' | 'malicious_link' | 'inappropriate_content';
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  matchedText?: string;
}

@Injectable()
export class ContentSecurityService {
  private readonly logger = new Logger(ContentSecurityService.name);

  // Common spam patterns
  private readonly spamPatterns = [
    /\b(click\s+here|free\s+money|win\s+prize|limited\s+time|urgent\s+action)\b/gi,
    /\b(http[s]?:\/\/\S+|www\.\S+\.\S+)\b/gi,
    /\b(viagra|cialis|pharmacy)\b/gi,
    /\b(nigerian|lottery|inheritance)\b/gi,
  ];

  // Profanity filter patterns
  private readonly profanityPatterns = [
    /\b(fuck|shit|asshole|bitch|damn|hell)\b/gi,
    /\b(retard|idiot|stupid|dumb)\b/gi,
  ];

  // Personal information patterns
  private readonly personalInfoPatterns = [
    /\b\d{3}-\d{2}-\d{4}\b/g, // SSN
    /\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/g, // Credit card
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, // Email
    /\b\d{3}[-\s]?\d{3}[-\s]?\d{4}\b/g, // Phone number
  ];

  // Malicious link patterns
  private readonly maliciousLinkPatterns = [
    /\.exe\b/i,
    /\.bat\b/i,
    /\.scr\b/i,
    /\.pif\b/i,
    /bit\.ly|tinyurl|goo\.gl/i,
  ];

  constructor(
    @Inject('REDIS_CLIENT') private readonly redisClient: any,
  ) {}

  async validateMessageContent(content: string, userId: string): Promise<ContentValidationResult> {
    const violations: ContentViolation[] = [];
    let riskScore = 0;
    let sanitizedContent = content;

    try {
      // Check for spam
      const spamViolations = this.checkForSpam(content);
      violations.push(...spamViolations);
      riskScore += spamViolations.reduce((sum, v) => sum + this.getSeverityWeight(v.severity), 0);

      // Check for profanity
      const profanityViolations = this.checkForProfanity(content);
      violations.push(...profanityViolations);
      riskScore += profanityViolations.reduce((sum, v) => sum + this.getSeverityWeight(v.severity), 0);

      // Check for personal information
      const personalInfoViolations = this.checkForPersonalInfo(content);
      violations.push(...personalInfoViolations);
      riskScore += personalInfoViolations.reduce((sum, v) => sum + this.getSeverityWeight(v.severity), 0);

      // Check for malicious links
      const maliciousLinkViolations = this.checkForMaliciousLinks(content);
      violations.push(...maliciousLinkViolations);
      riskScore += maliciousLinkViolations.reduce((sum, v) => sum + this.getSeverityWeight(v.severity), 0);

      // Check rate limiting
      await this.checkContentRateLimit(userId);

      // Sanitize content if needed
      if (violations.length > 0) {
        sanitizedContent = this.sanitizeContent(content, violations);
      }

      // Determine overall validity
      const isValid = riskScore < 100 && !violations.some(v => v.severity === 'critical');

      // Log security events
      if (violations.length > 0) {
        await this.logSecurityEvent(userId, content, violations, riskScore);
      }

      return {
        isValid,
        sanitizedContent: isValid ? content : sanitizedContent,
        violations,
        riskScore,
      };
    } catch (error) {
      this.logger.error('Error validating message content:', error);
      // In case of error, allow the message but log the incident
      return {
        isValid: true,
        sanitizedContent: content,
        violations: [],
        riskScore: 0,
      };
    }
  }

  private checkForSpam(content: string): ContentViolation[] {
    const violations: ContentViolation[] = [];

    for (const pattern of this.spamPatterns) {
      const matches = content.match(pattern);
      if (matches) {
        violations.push({
          type: 'spam',
          severity: 'medium',
          description: 'Potential spam content detected',
          matchedText: matches.join(', '),
        });
      }
    }

    return violations;
  }

  private checkForProfanity(content: string): ContentViolation[] {
    const violations: ContentViolation[] = [];

    for (const pattern of this.profanityPatterns) {
      const matches = content.match(pattern);
      if (matches) {
        violations.push({
          type: 'profanity',
          severity: 'low',
          description: 'Inappropriate language detected',
          matchedText: matches.join(', '),
        });
      }
    }

    return violations;
  }

  private checkForPersonalInfo(content: string): ContentViolation[] {
    const violations: ContentViolation[] = [];

    for (const pattern of this.personalInfoPatterns) {
      const matches = content.match(pattern);
      if (matches) {
        violations.push({
          type: 'personal_info',
          severity: 'high',
          description: 'Personal information detected',
          matchedText: matches.join(', '),
        });
      }
    }

    return violations;
  }

  private checkForMaliciousLinks(content: string): ContentViolation[] {
    const violations: ContentViolation[] = [];

    for (const pattern of this.maliciousLinkPatterns) {
      const matches = content.match(pattern);
      if (matches) {
        violations.push({
          type: 'malicious_link',
          severity: 'critical',
          description: 'Potentially malicious link detected',
          matchedText: matches.join(', '),
        });
      }
    }

    return violations;
  }

  private sanitizeContent(content: string, violations: ContentViolation[]): string {
    let sanitized = content;

    // Remove personal information
    const personalInfoViolations = violations.filter(v => v.type === 'personal_info');
    for (const violation of personalInfoViolations) {
      if (violation.matchedText) {
        sanitized = sanitized.replace(new RegExp(violation.matchedText, 'gi'), '[REDACTED]');
      }
    }

    // Remove malicious links
    const maliciousLinkViolations = violations.filter(v => v.type === 'malicious_link');
    for (const violation of maliciousLinkViolations) {
      if (violation.matchedText) {
        sanitized = sanitized.replace(new RegExp(violation.matchedText, 'gi'), '[MALICIOUS LINK REMOVED]');
      }
    }

    // Filter profanity
    const profanityViolations = violations.filter(v => v.type === 'profanity');
    for (const violation of profanityViolations) {
      if (violation.matchedText) {
        sanitized = sanitized.replace(new RegExp(violation.matchedText, 'gi'), '*'.repeat(violation.matchedText.length));
      }
    }

    return sanitized;
  }

  private getSeverityWeight(severity: string): number {
    const weights = {
      'low': 10,
      'medium': 25,
      'high': 50,
      'critical': 100,
    };
    return weights[severity as keyof typeof weights] || 0;
  }

  private async checkContentRateLimit(userId: string): Promise<void> {
    const key = `content_rate_limit:${userId}`;
    const currentMinute = new Date().getMinutes();
    const redisKey = `${key}:${currentMinute}`;

    const currentCount = await this.redisClient.incr(redisKey);

    if (currentCount === 1) {
      // Set expiration for 1 minute
      await this.redisClient.expire(redisKey, 60);
    }

    if (currentCount > 30) {
      throw new BadRequestException('Content rate limit exceeded: Maximum 30 messages per minute');
    }
  }

  private async logSecurityEvent(
    userId: string,
    content: string,
    violations: ContentViolation[],
    riskScore: number
  ): Promise<void> {
    const securityEvent = {
      userId,
      timestamp: new Date().toISOString(),
      content: content.substring(0, 200), // Truncate for logging
      violations,
      riskScore,
    };

    try {
      await this.redisClient.lpush(
        `security_events:${new Date().toISOString().split('T')[0]}`,
        JSON.stringify(securityEvent)
      );
    } catch (error) {
      this.logger.error('Failed to log security event:', error);
    }
  }

  async getSecurityStats(userId?: string): Promise<{
    totalEvents: number;
    highRiskEvents: number;
    userStats?: { userId: string; eventCount: number; averageRiskScore: number };
  }> {
    // Get today's security events
    const today = new Date().toISOString().split('T')[0];
    const events = await this.redisClient.lrange(`security_events:${today}`, 0, -1);

    const parsedEvents = events.map(e => JSON.parse(e));

    let highRiskEvents = 0;
    let userEvents: any[] = [];

    for (const event of parsedEvents) {
      if (event.riskScore >= 50) {
        highRiskEvents++;
      }

      if (userId && event.userId === userId) {
        userEvents.push(event);
      }
    }

    const result = {
      totalEvents: events.length,
      highRiskEvents,
    };

    if (userId && userEvents.length > 0) {
      const averageRiskScore = userEvents.reduce((sum, e) => sum + e.riskScore, 0) / userEvents.length;
      result['userStats'] = {
        userId,
        eventCount: userEvents.length,
        averageRiskScore,
      };
    }

    return result;
  }
}