import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Route needs no token: `@Public()`. Every other route does, because JwtAuthGuard is global. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
