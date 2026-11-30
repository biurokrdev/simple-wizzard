import { IPublicClientApplication } from '@azure/msal-browser';
import { primeApiToken } from './api-token-primer';
import { API_ACCESS_TOKEN_KEY } from '../interceptors/api-token.interceptor';
import { DEFAULT_AUTH_CONFIG, AppAuthConfig } from '../config/runtime-config';

function msalMock(overrides: Record<string, unknown> = {}) {
  return {
    getActiveAccount: jasmine.createSpy('getActiveAccount').and.returnValue({ homeAccountId: 'a' }),
    getAllAccounts: jasmine.createSpy('getAllAccounts').and.returnValue([]),
    acquireTokenSilent: jasmine.createSpy('acquireTokenSilent').and.resolveTo({ idToken: 'ID_TOKEN' }),
    ...overrides,
  } as unknown as IPublicClientApplication;
}

const enabled: AppAuthConfig = { ...DEFAULT_AUTH_CONFIG, apiScopes: ['User.Read'], enabled: true };

describe('primeApiToken', () => {
  beforeEach(() => localStorage.removeItem(API_ACCESS_TOKEN_KEY));
  afterEach(() => localStorage.removeItem(API_ACCESS_TOKEN_KEY));

  it('stores the idToken under api_access_token when an account is present', async () => {
    const msal = msalMock();
    await primeApiToken(msal, enabled);
    expect(localStorage.getItem(API_ACCESS_TOKEN_KEY)).toBe('ID_TOKEN');
    expect(msal.acquireTokenSilent).toHaveBeenCalledWith(
      jasmine.objectContaining({ scopes: ['User.Read'] }),
    );
  });

  it('is a no-op when auth is disabled (dev bypass)', async () => {
    const msal = msalMock();
    await primeApiToken(msal, { ...enabled, enabled: false });
    expect(msal.acquireTokenSilent).not.toHaveBeenCalled();
    expect(localStorage.getItem(API_ACCESS_TOKEN_KEY)).toBeNull();
  });

  it('does nothing when there is no account yet (redirect still settling)', async () => {
    const msal = msalMock({
      getActiveAccount: jasmine.createSpy('getActiveAccount').and.returnValue(null),
      getAllAccounts: jasmine.createSpy('getAllAccounts').and.returnValue([]),
    });
    await primeApiToken(msal, enabled);
    expect(msal.acquireTokenSilent).not.toHaveBeenCalled();
    expect(localStorage.getItem(API_ACCESS_TOKEN_KEY)).toBeNull();
  });

  it('swallows silent-acquisition failures without storing anything', async () => {
    const msal = msalMock({
      acquireTokenSilent: jasmine
        .createSpy('acquireTokenSilent')
        .and.rejectWith(new Error('interaction_required')),
    });
    await expectAsync(primeApiToken(msal, enabled)).toBeResolvedTo(undefined);
    expect(localStorage.getItem(API_ACCESS_TOKEN_KEY)).toBeNull();
  });

  it('falls back to the first cached account when none is active', async () => {
    const msal = msalMock({
      getActiveAccount: jasmine.createSpy('getActiveAccount').and.returnValue(null),
      getAllAccounts: jasmine.createSpy('getAllAccounts').and.returnValue([{ homeAccountId: 'b' }]),
    });
    await primeApiToken(msal, enabled);
    expect(localStorage.getItem(API_ACCESS_TOKEN_KEY)).toBe('ID_TOKEN');
  });
});
