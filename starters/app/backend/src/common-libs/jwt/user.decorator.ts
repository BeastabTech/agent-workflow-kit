import { ExecutionContext, createParamDecorator } from '@nestjs/common';
import { UserEntity } from './user.entity';

/** The caller as a handler parameter: `@User() user: UserEntity`, or one field: `@User('userId') id: string`. */
export const User = createParamDecorator((data: keyof UserEntity | undefined, ctx: ExecutionContext) => {
  const user = ctx.switchToHttp().getRequest<{ user: UserEntity }>().user;
  return data ? user?.[data] : user;
});
