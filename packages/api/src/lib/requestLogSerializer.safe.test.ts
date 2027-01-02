import { describe, expect, it } from 'vitest';
import { serializeRequestForLog } from './requestLogSerializer.js';

describe('serializeRequestForLog (#357)', () => {
  it('keeps method, url and host, and nothing that holds an address', () => {
    const request = {
      method: 'GET',
      url: '/pilot',
      host: 'convolab.us',
      ip: '203.0.113.7',
      ips: ['203.0.113.7'],
      headers: { 'x-forwarded-for': '203.0.113.7', 'user-agent': 'test' },
      socket: { remoteAddress: '203.0.113.7', remotePort: 51234 },
    };
    const logged = serializeRequestForLog(request);
    expect(logged).toEqual({ method: 'GET', url: '/pilot', host: 'convolab.us' });
    expect(JSON.stringify(logged)).not.toContain('203.0.113.7');
  });
});
