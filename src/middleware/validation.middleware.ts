import { z } from 'zod';
import { ApiError } from '../utils/errors.js';
import type { RequestHandler } from 'express';
export const endpointSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    url: z
      .string()
      .trim()
      .max(2048)
      .url()
      .refine((value) => {
        try {
          const url = new URL(value);
          return (
            ['http:', 'https:'].includes(url.protocol) &&
            !url.username &&
            !url.password &&
            !url.hash
          );
        } catch {
          return false;
        }
      }, 'Use an HTTP(S) URL without embedded credentials or a fragment.'),
    method: z.enum(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']).default('GET'),
    expectedStatus: z.number().int().min(200).max(599).default(200),
    intervalSeconds: z.number().int().min(5).max(86400).default(30),
    timeoutMs: z.number().int().min(100).max(30000).default(5000),
    degradedAfterMs: z.number().int().min(1).max(30000).default(1000),
    enabled: z.boolean().default(true),
  })
  .strict();
export const idSchema = z.string().uuid();
export const historySchema = z
  .object({
    endpointId: idSchema.optional(),
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
    failuresOnly: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
    limit: z.coerce.number().int().min(1).max(500).default(50),
    offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
  })
  .strict()
  .refine(
    (value) => !value.from || !value.to || Date.parse(value.from) <= Date.parse(value.to),
    'The start date must precede the end date.',
  );
export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new ApiError(
      400,
      'Invalid request data.',
      result.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })),
    );
  return result.data;
}
export const validateEndpoint: RequestHandler = (request, _response, next) => {
  try {
    request.body = parse(endpointSchema, request.body);
    next();
  } catch (error) {
    next(error);
  }
};
