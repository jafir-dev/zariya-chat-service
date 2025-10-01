import { SetMetadata } from '@nestjs/common';
import { ChatPermission } from '../guards/role-based-access.guard';

export const Permissions = (...permissions: ChatPermission[]) => SetMetadata('permissions', permissions);
export const Roles = (...roles: string[]) => SetMetadata('roles', roles);