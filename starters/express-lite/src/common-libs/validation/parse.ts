import { ZodIssue, ZodType, z } from 'zod';
import { badRequest } from '../api-response/http-error';

/** One issue as one line. A key a `.strict()` schema does not list reads "<key> should not exist", one line per key. */
function describe(issue: ZodIssue): string[] {
  const at = issue.path.length ? `${issue.path.join('.')}: ` : '';
  if (issue.code === 'unrecognized_keys') return issue.keys.map((key) => `${at}${key} should not exist`);
  return [`${at}${issue.message}`];
}

/**
 * Check input against a schema and return it typed, or throw a 400 that lists every problem.
 * Called at the top of a controller, so you see in one place what a route accepts:
 *   const body = parse(createNoteBody, req.body);
 *   const { limit } = parse(listQuery, req.query);
 * A plain z.object() drops unknown keys; z.object().strict() refuses them with a 400, which is
 * what a body that could carry fields like `role` or `createdBy` should do.
 */
export function parse<S extends ZodType>(schema: S, value: unknown): z.infer<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw badRequest('Validation failed', { errors: result.error.issues.flatMap(describe) });
}
