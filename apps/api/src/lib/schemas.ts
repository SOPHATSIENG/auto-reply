import { z } from 'zod';

export const skuSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9._-]*$/,
    'SKU must start with a letter or number and contain only letters, numbers, dots, underscores, or hyphens.'
  );

export const resourceIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9._-]*$/,
    'ID must start with a letter or number and contain only letters, numbers, dots, underscores, or hyphens.'
  );
