import { describe, expect, it } from 'vitest';
import { companyAPI, errorMessage } from './api';

describe('errorMessage', () => {
  it('prefers the message sent by the server', () => {
    expect(errorMessage({ response: { data: { message: 'Client not found' } } }, 'Failed')).toBe('Client not found');
  });

  it('falls back when there is no server message', () => {
    expect(errorMessage(new Error('Network Error'), 'Could not load')).toBe('Could not load');
  });
});

describe('companyAPI.logoUrl', () => {
  it('builds a safe public logo address', () => {
    expect(companyAPI.logoUrl('my logo.png')).toBe('/uploads/logos/my%20logo.png');
    expect(companyAPI.logoUrl(null)).toBeNull();
  });
});
