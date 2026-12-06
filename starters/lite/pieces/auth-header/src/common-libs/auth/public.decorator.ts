import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Route needs no caller: `@Public()`. Every other route does, because HeaderAuthGuard is global. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
