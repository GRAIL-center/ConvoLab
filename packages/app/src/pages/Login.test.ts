import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: undefined }),
  useQueryClient: () => ({
    cancelQueries: vi.fn(),
    fetchQuery: vi.fn(),
  }),
}));

vi.mock('../api/trpc', () => ({
  useTRPC: () => ({ auth: { me: { queryOptions: () => ({ queryKey: ['auth.me'] }) } } }),
}));

vi.mock('../lib/firebase', () => ({
  firebaseAuth: null,
  firebaseAuthConfigured: false,
}));

import LoginPage from './Login';

describe('LoginPage when Firebase email auth is not configured', () => {
  it('shows Google sign-in without rendering the email/password form', () => {
    vi.stubGlobal('window', { location: { origin: 'http://localhost:5173' } });
    const markup = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(LoginPage))
    );

    expect(markup).toContain('Continue with Google');
    expect(markup).not.toContain('<form');
    expect(markup).not.toContain('name="email"');
    expect(markup).not.toContain('name="password"');
  });
});
