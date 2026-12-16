import { describe, expect, it } from 'vitest';
import { helpTarget } from './helpLinks';

describe('helpTarget', () => {
  it('writes to a teacher in Courseline, and leaves out what only Canvas’s page can do', () => {
    expect(helpTarget('#teacher_feedback', 'https://s.test')).toEqual({ to: '/messages/new' });
    expect(helpTarget('#create_ticket', 'https://s.test')).toBeNull();
  });

  it('opens web addresses as they are and Canvas addresses on the school’s Canvas', () => {
    expect(helpTarget(' https://it.school.test/help ', 'https://s.test')).toEqual({ href: 'https://it.school.test/help' });
    expect(helpTarget('mailto:help@school.test', 'https://s.test')).toEqual({ href: 'mailto:help@school.test' });
    expect(helpTarget('/courses/5', 'https://s.test')).toEqual({ href: 'https://s.test/courses/5' });
  });

  it('refuses what is not a link', () => {
    expect(helpTarget('javascript:alert(1)', 'https://s.test')).toBeNull();
    expect(helpTarget('//evil.test', 'https://s.test')).toBeNull();
    expect(helpTarget('ftp://files.test', 'https://s.test')).toBeNull();
  });
});
