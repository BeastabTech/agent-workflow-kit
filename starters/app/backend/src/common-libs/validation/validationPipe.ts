import { ValidationPipe } from '@nestjs/common';

/** One validation setup for every request body, query and param. */
export const ValidationPipeCustom = new ValidationPipe({
  transform: true, // plain JSON becomes a DTO instance
  whitelist: true, // drop properties the DTO does not list...
  forbidNonWhitelisted: true, // ...and answer 400 instead of ignoring them silently
  transformOptions: {
    enableImplicitConversion: true, // "20" in a query string becomes 20
  },
});
