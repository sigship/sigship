import { describe, it, expect } from 'vitest';
import { formatPrice } from '../lib/price';

describe('example', () => {
  it('should pass', () => {
    expect(true).toBe(true);
  });
  it('formats cents as dollars', () => {
    expect(formatPrice(1999)).toBe('$19.99');
  });
});
