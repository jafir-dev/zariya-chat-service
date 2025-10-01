import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

export enum ChatPermission {
  VIEW_CHAT = 'view_chat',
  SEND_MESSAGE = 'send_message',
  UPLOAD_ATTACHMENT = 'upload_attachment',
  DELETE_MESSAGE = 'delete_message',
  MENTION_USERS = 'mention_users',
  MARK_AS_READ = 'mark_as_read',
}

export const PERMISSIONS_KEY = 'permissions';
export const ROLES_KEY = 'roles';

export interface UserPayload {
  sub: string;
  email: string;
  role: string;
  tenantId?: string;
  permissions?: string[];
}

@Injectable()
export class RoleBasedAccessGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermissions = this.reflector.getAllAndOverride<ChatPermission[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    const requiredRoles = this.reflector.getAllAndOverride<string[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions && !requiredRoles) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user: UserPayload = request.user;

    if (!user) {
      throw new ForbiddenException('User not authenticated');
    }

    // Check role-based access
    if (requiredRoles && requiredRoles.length > 0) {
      const hasRequiredRole = requiredRoles.some(role =>
        this.userHasRole(user, role)
      );

      if (!hasRequiredRole) {
        throw new ForbiddenException(`Access denied. Required roles: ${requiredRoles.join(', ')}`);
      }
    }

    // Check permission-based access
    if (requiredPermissions && requiredPermissions.length > 0) {
      const hasRequiredPermissions = requiredPermissions.every(permission =>
        this.userHasPermission(user, permission)
      );

      if (!hasRequiredPermissions) {
        throw new ForbiddenException(`Access denied. Required permissions: ${requiredPermissions.join(', ')}`);
      }
    }

    return true;
  }

  private userHasRole(user: UserPayload, role: string): boolean {
    // Role hierarchy: ADMIN > SUPERVISOR > TECHNICIAN > TENANT
    const roleHierarchy = {
      'ADMIN': 4,
      'SUPERVISOR': 3,
      'TECHNICIAN': 2,
      'TENANT': 1,
    };

    const userRoleLevel = roleHierarchy[user.role.toUpperCase()] || 0;
    const requiredRoleLevel = roleHierarchy[role.toUpperCase()] || 0;

    return userRoleLevel >= requiredRoleLevel;
  }

  private userHasPermission(user: UserPayload, permission: ChatPermission): boolean {
    // Get user permissions from payload or role-based defaults
    const userPermissions = user.permissions || this.getDefaultPermissionsForRole(user.role);

    return userPermissions.includes(permission);
  }

  private getDefaultPermissionsForRole(role: string): ChatPermission[] {
    const rolePermissions = {
      'ADMIN': [
        ChatPermission.VIEW_CHAT,
        ChatPermission.SEND_MESSAGE,
        ChatPermission.UPLOAD_ATTACHMENT,
        ChatPermission.DELETE_MESSAGE,
        ChatPermission.MENTION_USERS,
        ChatPermission.MARK_AS_READ,
      ],
      'SUPERVISOR': [
        ChatPermission.VIEW_CHAT,
        ChatPermission.SEND_MESSAGE,
        ChatPermission.UPLOAD_ATTACHMENT,
        ChatPermission.DELETE_MESSAGE,
        ChatPermission.MENTION_USERS,
        ChatPermission.MARK_AS_READ,
      ],
      'TECHNICIAN': [
        ChatPermission.VIEW_CHAT,
        ChatPermission.SEND_MESSAGE,
        ChatPermission.UPLOAD_ATTACHMENT,
        ChatPermission.MENTION_USERS,
        ChatPermission.MARK_AS_READ,
      ],
      'TENANT': [
        ChatPermission.VIEW_CHAT,
        ChatPermission.SEND_MESSAGE,
        ChatPermission.UPLOAD_ATTACHMENT,
        ChatPermission.MENTION_USERS,
        ChatPermission.MARK_AS_READ,
      ],
    };

    return rolePermissions[role.toUpperCase()] || [];
  }
}