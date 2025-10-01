import { Test, TestingModule } from '@nestjs/testing';
import { TicketAccessGuard } from '../../src/modules/auth/guards/ticket-access.guard';
import { ExecutionContext, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

describe('TicketAccessGuard', () => {
  let guard: TicketAccessGuard;
  let reflector: Reflector;

  const mockReflector = {
    get: jest.fn(),
  };

  const createMockContext = (user?: any, params?: any) => {
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          user,
          params,
        }),
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as ExecutionContext;
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TicketAccessGuard,
        {
          provide: Reflector,
          useValue: mockReflector,
        },
      ],
    }).compile();

    guard = module.get<TicketAccessGuard>(TicketAccessGuard);
    reflector = module.get<Reflector>(Reflector);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('canActivate', () => {
    it('should allow access when ticket access is not required', () => {
      mockReflector.get.mockReturnValue(false);

      const context = createMockContext({ id: 'user-123' }, { ticketId: 'ticket-123' });

      const result = guard.canActivate(context);

      expect(result).toBe(true);
    });

    it('should allow access when user has ticket access', () => {
      mockReflector.get.mockReturnValue(true);

      const user = {
        id: 'user-123',
        role: 'TENANT',
        accessibleTickets: ['ticket-123', 'ticket-456'],
      };

      const context = createMockContext(user, { ticketId: 'ticket-123' });

      const result = guard.canActivate(context);

      expect(result).toBe(true);
    });

    it('should deny access when user lacks ticket access', () => {
      mockReflector.get.mockReturnValue(true);

      const user = {
        id: 'user-123',
        role: 'TENANT',
        accessibleTickets: ['ticket-456'], // Not ticket-123
      };

      const context = createMockContext(user, { ticketId: 'ticket-123' });

      expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    });

    it('should handle missing ticketId parameter', () => {
      mockReflector.get.mockReturnValue(true);

      const user = {
        id: 'user-123',
        role: 'TENANT',
        accessibleTickets: ['ticket-123'],
      };

      const context = createMockContext(user, {}); // No ticketId

      expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
    });

    it('should handle missing user information', () => {
      mockReflector.get.mockReturnValue(true);

      const context = createMockContext(undefined, { ticketId: 'ticket-123' });

      expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
    });

    it('should handle users without accessibleTickets array', () => {
      mockReflector.get.mockReturnValue(true);

      const user = {
        id: 'user-123',
        role: 'TENANT',
        // No accessibleTickets property
      };

      const context = createMockContext(user, { ticketId: 'ticket-123' });

      expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
    });
  });

  describe('hasTicketAccess', () => {
    it('should return true when user has ticket access', () => {
      const accessibleTickets = ['ticket-123', 'ticket-456'];
      const ticketId = 'ticket-123';

      const result = (guard as any).hasTicketAccess(accessibleTickets, ticketId);

      expect(result).toBe(true);
    });

    it('should return false when user lacks ticket access', () => {
      const accessibleTickets = ['ticket-456'];
      const ticketId = 'ticket-123';

      const result = (guard as any).hasTicketAccess(accessibleTickets, ticketId);

      expect(result).toBe(false);
    });

    it('should return false when user has no accessible tickets', () => {
      const accessibleTickets: string[] = [];
      const ticketId = 'ticket-123';

      const result = (guard as any).hasTicketAccess(accessibleTickets, ticketId);

      expect(result).toBe(false);
    });

    it('should handle case sensitivity', () => {
      const accessibleTickets = ['TICKET-123'];
      const ticketId = 'ticket-123';

      const result = (guard as any).hasTicketAccess(accessibleTickets, ticketId);

      expect(result).toBe(true);
    });
  });

  describe('extractTicketId', () => {
    it('should extract ticketId from params', () => {
      const params = { ticketId: 'ticket-123' };

      const result = (guard as any).extractTicketId(params);

      expect(result).toBe('ticket-123');
    });

    it('should return undefined when ticketId is missing', () => {
      const params = {};

      const result = (guard as any).extractTicketId(params);

      expect(result).toBeUndefined();
    });

    it('should handle empty ticketId', () => {
      const params = { ticketId: '' };

      const result = (guard as any).extractTicketId(params);

      expect(result).toBe('');
    });
  });

  describe('getAccessibleTickets', () => {
    it('should return accessible tickets when available', () => {
      const user = {
        id: 'user-123',
        role: 'TENANT',
        accessibleTickets: ['ticket-123', 'ticket-456'],
      };

      const tickets = (guard as any).getAccessibleTickets(user);

      expect(tickets).toEqual(['ticket-123', 'ticket-456']);
    });

    it('should return empty array when accessibleTickets is missing', () => {
      const user = {
        id: 'user-123',
        role: 'TENANT',
        // No accessibleTickets property
      };

      const tickets = (guard as any).getAccessibleTickets(user);

      expect(tickets).toEqual([]);
    });

    it('should return empty array when user is undefined', () => {
      const tickets = (guard as any).getAccessibleTickets(undefined);

      expect(tickets).toEqual([]);
    });
  });

  describe('role-based access', () => {
    it('should allow admins to access any ticket', () => {
      mockReflector.get.mockReturnValue(true);

      const adminUser = {
        id: 'user-123',
        role: 'ADMIN',
        accessibleTickets: [], // Empty for admin test
      };

      const context = createMockContext(adminUser, { ticketId: 'any-ticket' });

      const result = guard.canActivate(context);

      expect(result).toBe(true);
    });

    it('should allow supervisors to access any ticket', () => {
      mockReflector.get.mockReturnValue(true);

      const supervisorUser = {
        id: 'user-123',
        role: 'SUPERVISOR',
        accessibleTickets: [], // Empty for supervisor test
      };

      const context = createMockContext(supervisorUser, { ticketId: 'any-ticket' });

      const result = guard.canActivate(context);

      expect(result).toBe(true);
    });

    it('should require ticket access for technicians', () => {
      mockReflector.get.mockReturnValue(true);

      const technicianUser = {
        id: 'user-123',
        role: 'TECHNICIAN',
        accessibleTickets: ['ticket-123'],
      };

      const context = createMockContext(technicianUser, { ticketId: 'ticket-123' });

      const result = guard.canActivate(context);

      expect(result).toBe(true);
    });

    it('should deny technicians access to non-assigned tickets', () => {
      mockReflector.get.mockReturnValue(true);

      const technicianUser = {
        id: 'user-123',
        role: 'TECHNICIAN',
        accessibleTickets: ['ticket-123'], // Not ticket-456
      };

      const context = createMockContext(technicianUser, { ticketId: 'ticket-456' });

      expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    });

    it('should require ticket access for tenants', () => {
      mockReflector.get.mockReturnValue(true);

      const tenantUser = {
        id: 'user-123',
        role: 'TENANT',
        accessibleTickets: ['ticket-123'],
      };

      const context = createMockContext(tenantUser, { ticketId: 'ticket-123' });

      const result = guard.canActivate(context);

      expect(result).toBe(true);
    });

    it('should deny tenants access to non-assigned tickets', () => {
      mockReflector.get.mockReturnValue(true);

      const tenantUser = {
        id: 'user-123',
        role: 'TENANT',
        accessibleTickets: ['ticket-123'], // Not ticket-456
      };

      const context = createMockContext(tenantUser, { ticketId: 'ticket-456' });

      expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    });
  });

  describe('error handling', () => {
    it('should throw UnauthorizedException for missing user', () => {
      mockReflector.get.mockReturnValue(true);

      const context = createMockContext(undefined, { ticketId: 'ticket-123' });

      expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException for missing ticketId', () => {
      mockReflector.get.mockReturnValue(true);

      const user = {
        id: 'user-123',
        role: 'TENANT',
        accessibleTickets: ['ticket-123'],
      };

      const context = createMockContext(user, {}); // No ticketId

      expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
    });

    it('should throw ForbiddenException for insufficient access', () => {
      mockReflector.get.mockReturnValue(true);

      const user = {
        id: 'user-123',
        role: 'TENANT',
        accessibleTickets: ['ticket-456'], // Not ticket-123
      };

      const context = createMockContext(user, { ticketId: 'ticket-123' });

      expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    });
  });
});