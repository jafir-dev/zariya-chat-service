import { Test, TestingModule } from '@nestjs/testing';
import { RoleBasedAccessGuard } from '../../src/modules/auth/guards/role-based-access.guard';
import { ExecutionContext, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ChatPermission } from '../../src/modules/auth/guards/role-based-access.guard';

describe('RoleBasedAccessGuard', () => {
  let guard: RoleBasedAccessGuard;
  let reflector: Reflector;

  const mockReflector = {
    get: jest.fn(),
  };

  const createMockContext = (user?: any, ticketAccess?: any) => {
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          user,
          ticketAccess,
        }),
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as ExecutionContext;
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RoleBasedAccessGuard,
        {
          provide: Reflector,
          useValue: mockReflector,
        },
      ],
    }).compile();

    guard = module.get<RoleBasedAccessGuard>(RoleBasedAccessGuard);
    reflector = module.get<Reflector>(Reflector);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('canActivate', () => {
    it('should allow access when no permissions are required', () => {
      mockReflector.get.mockReturnValue(null);

      const context = createMockContext({ id: 'user-123', role: 'TENANT' });

      const result = guard.canActivate(context);

      expect(result).toBe(true);
    });

    it('should allow access when user has all required permissions', () => {
      mockReflector.get.mockReturnValue([ChatPermission.VIEW_CHAT, ChatPermission.SEND_MESSAGE]);

      const user = {
        id: 'user-123',
        role: 'TENANT',
        permissions: ['VIEW_CHAT', 'SEND_MESSAGE'],
      };

      const context = createMockContext(user);

      const result = guard.canActivate(context);

      expect(result).toBe(true);
    });

    it('should deny access when user lacks required permissions', () => {
      mockReflector.get.mockReturnValue([ChatPermission.VIEW_CHAT, ChatPermission.SEND_MESSAGE]);

      const user = {
        id: 'user-123',
        role: 'TENANT',
        permissions: ['VIEW_CHAT'], // Missing SEND_MESSAGE
      };

      const context = createMockContext(user);

      expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    });

    it('should deny access when user has no permissions', () => {
      mockReflector.get.mockReturnValue([ChatPermission.VIEW_CHAT]);

      const user = {
        id: 'user-123',
        role: 'TENANT',
        permissions: [],
      };

      const context = createMockContext(user);

      expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    });

    it('should handle missing user information', () => {
      mockReflector.get.mockReturnValue([ChatPermission.VIEW_CHAT]);

      const context = createMockContext();

      expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
    });

    it('should handle users without permissions array', () => {
      mockReflector.get.mockReturnValue([ChatPermission.VIEW_CHAT]);

      const user = {
        id: 'user-123',
        role: 'TENANT',
        // No permissions property
      };

      const context = createMockContext(user);

      expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
    });
  });

  describe('hasRequiredPermissions', () => {
    it('should return true when user has all required permissions', () => {
      const userPermissions = ['VIEW_CHAT', 'SEND_MESSAGE', 'MARK_AS_READ'];
      const requiredPermissions = [ChatPermission.VIEW_CHAT, ChatPermission.SEND_MESSAGE];

      const result = (guard as any).hasRequiredPermissions(userPermissions, requiredPermissions);

      expect(result).toBe(true);
    });

    it('should return false when user lacks some required permissions', () => {
      const userPermissions = ['VIEW_CHAT']; // Missing SEND_MESSAGE
      const requiredPermissions = [ChatPermission.VIEW_CHAT, ChatPermission.SEND_MESSAGE];

      const result = (guard as any).hasRequiredPermissions(userPermissions, requiredPermissions);

      expect(result).toBe(false);
    });

    it('should return false when user has no required permissions', () => {
      const userPermissions = [];
      const requiredPermissions = [ChatPermission.VIEW_CHAT];

      const result = (guard as any).hasRequiredPermissions(userPermissions, requiredPermissions);

      expect(result).toBe(false);
    });

    it('should return true when no permissions are required', () => {
      const userPermissions = ['VIEW_CHAT'];
      const requiredPermissions: ChatPermission[] = [];

      const result = (guard as any).hasRequiredPermissions(userPermissions, requiredPermissions);

      expect(result).toBe(true);
    });
  });

  describe('mapRoleToPermissions', () => {
    it('should map TENANT role correctly', () => {
      const permissions = (guard as any).mapRoleToPermissions('TENANT');

      expect(permissions).toContain(ChatPermission.VIEW_CHAT);
      expect(permissions).toContain(ChatPermission.SEND_MESSAGE);
      expect(permissions).toContain(ChatPermission.MARK_AS_READ);
      expect(permissions).not.toContain(ChatPermission.DELETE_MESSAGES);
    });

    it('should map TECHNICIAN role correctly', () => {
      const permissions = (guard as any).mapRoleToPermissions('TECHNICIAN');

      expect(permissions).toContain(ChatPermission.VIEW_CHAT);
      expect(permissions).toContain(ChatPermission.SEND_MESSAGE);
      expect(permissions).toContain(ChatPermission.MARK_AS_READ);
      expect(permissions).not.toContain(ChatPermission.DELETE_MESSAGES);
    });

    it('should map SUPERVISOR role correctly', () => {
      const permissions = (guard as any).mapRoleToPermissions('SUPERVISOR');

      expect(permissions).toContain(ChatPermission.VIEW_CHAT);
      expect(permissions).toContain(ChatPermission.SEND_MESSAGE);
      expect(permissions).toContain(ChatPermission.MARK_AS_READ);
      expect(permissions).toContain(ChatPermission.DELETE_MESSAGES);
    });

    it('should map ADMIN role correctly', () => {
      const permissions = (guard as any).mapRoleToPermissions('ADMIN');

      expect(permissions).toContain(ChatPermission.VIEW_CHAT);
      expect(permissions).toContain(ChatPermission.SEND_MESSAGE);
      expect(permissions).toContain(ChatPermission.MARK_AS_READ);
      expect(permissions).toContain(ChatPermission.DELETE_MESSAGES);
    });

    it('should return empty array for unknown role', () => {
      const permissions = (guard as any).mapRoleToPermissions('UNKNOWN_ROLE');

      expect(permissions).toEqual([]);
    });
  });

  describe('getUserPermissions', () => {
    it('should return user permissions when available', () => {
      const user = {
        id: 'user-123',
        role: 'TENANT',
        permissions: ['VIEW_CHAT', 'SEND_MESSAGE'],
      };

      const permissions = (guard as any).getUserPermissions(user);

      expect(permissions).toEqual(['VIEW_CHAT', 'SEND_MESSAGE']);
    });

    it('should map role to permissions when user permissions not available', () => {
      const user = {
        id: 'user-123',
        role: 'TENANT',
        // No permissions property
      };

      const permissions = (guard as any).getUserPermissions(user);

      expect(permissions).toContain(ChatPermission.VIEW_CHAT);
      expect(permissions).toContain(ChatPermission.SEND_MESSAGE);
      expect(permissions).toContain(ChatPermission.MARK_AS_READ);
    });

    it('should return empty array for user without role', () => {
      const user = {
        id: 'user-123',
        // No role property
      };

      const permissions = (guard as any).getUserPermissions(user);

      expect(permissions).toEqual([]);
    });
  });

  describe('error handling', () => {
    it('should throw UnauthorizedException for missing user', () => {
      mockReflector.get.mockReturnValue([ChatPermission.VIEW_CHAT]);

      const context = createMockContext();

      expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
    });

    it('should throw ForbiddenException for insufficient permissions', () => {
      mockReflector.get.mockReturnValue([ChatPermission.VIEW_CHAT, ChatPermission.SEND_MESSAGE]);

      const user = {
        id: 'user-123',
        role: 'TENANT',
        permissions: ['VIEW_CHAT'], // Missing SEND_MESSAGE
      };

      const context = createMockContext(user);

      expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    });
  });
});