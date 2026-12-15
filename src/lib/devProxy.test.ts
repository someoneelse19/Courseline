import { describe, expect, it } from 'vitest';
import { proxyTargetMismatch } from './devProxy';

describe('proxyTargetMismatch', () => {
  it('names the proxy target when the typed Canvas is another one', () => {
    expect(proxyTargetMismatch('https://mock.test', 'https://school.instructure.com', true)).toBe('school.instructure.com');
  });
  it('is null when they are the same Canvas, however typed', () => {
    expect(proxyTargetMismatch('school.instructure.com/', 'https://school.instructure.com', true)).toBeNull();
    expect(proxyTargetMismatch('https://school.instructure.com/api/v1', 'https://school.instructure.com/', true)).toBeNull();
  });
  it('is null with the proxy off, no target, or nothing typed yet', () => {
    expect(proxyTargetMismatch('https://mock.test', 'https://school.instructure.com', false)).toBeNull();
    expect(proxyTargetMismatch('https://mock.test', undefined, true)).toBeNull();
    expect(proxyTargetMismatch('  ', 'https://school.instructure.com', true)).toBeNull();
  });
});
