import { z } from 'zod';
export const phoneSchema = z.string().regex(/^\+[1-9]\d{7,14}$/, 'Phone must be E.164 format, e.g. +919876543210');
export const coordinateSchema = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
export function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    const error = new Error('Validation failed'); error.status = 400; error.details = result.error.flatten(); throw error;
  }
  return result.data;
}
