import { TestBed } from '@angular/core/testing';
import { HttpRequest, HttpErrorResponse, HttpHandlerFn } from '@angular/common/http';
import { Router } from '@angular/router';
import { lastValueFrom, throwError } from 'rxjs';
import { MsalService } from '@azure/msal-angular';
import { authErrorInterceptor } from './auth-error.interceptor';
import { MSAL_CUSTOM_CONFIG, DEFAULT_AUTH_CONFIG } from '../config/runtime-config';
import { resetInteractiveReauthForTests } from '../auth/interactive-reauth';
import { environment } from '../../../environments/environment';

/**
 * 401 z chronionego API = wygasła sesja → interceptor inicjuje redirect
 * logowania. 403 nawiguje na /brak-uprawnien. Błąd jest zawsze propagowany dalej.
 */
describe('authErrorInterceptor — 401 jako wygasła sesja, 403 jako brak uprawnień', () => {
  const apiUrl = new URL(`${environment.apiUrl}/v1/identity/resources`, window.location.origin).toString();
  const healthUrl = new URL(`${environment.apiUrl}/v1/health`, window.location.origin).toString();

  let redirectCalls: number;
  let redirectScopes: string[][];
  let navigations: string[];

  function setup(authEnabled: boolean, apiScopes: string[] = ['User.Read']): void {
    resetInteractiveReauthForTests();
    redirectCalls = 0;
    redirectScopes = [];
    navigations = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { navigateByUrl: (u: string) => (navigations.push(u), Promise.resolve(true)) } },
        {
          provide: MSAL_CUSTOM_CONFIG,
          useValue: { ...DEFAULT_AUTH_CONFIG, enabled: authEnabled, apiScopes },
        },
        {
          provide: MsalService,
          useValue: {
            instance: {
              getActiveAccount: () => ({ homeAccountId: 'acc' }),
              getAllAccounts: () => [{ homeAccountId: 'acc' }],
              acquireTokenRedirect: (req: { scopes: string[] }) => (
                redirectCalls++, redirectScopes.push(req.scopes), Promise.resolve()
              ),
            },
          },
        },
      ],
    });
  }

  afterEach(() => resetInteractiveReauthForTests());

  function runWithStatus(status: number, url = apiUrl): Promise<unknown> {
    const next: HttpHandlerFn = () =>
      throwError(() => new HttpErrorResponse({ status, url }));
    return lastValueFrom(
      TestBed.runInInjectionContext(() => authErrorInterceptor(new HttpRequest('GET', url), next)),
    );
  }

  it('401 z chronionego API → redirect logowania, błąd propagowany', async () => {
    setup(true);

    await expectAsync(runWithStatus(401)).toBeRejectedWith(jasmine.any(HttpErrorResponse));

    expect(redirectCalls).toBe(1);
    expect(redirectScopes).toEqual([['User.Read']]);
    expect(navigations).toEqual([]);
  });

  it('401 przy pustych apiScopes → redirect z fallbackiem openid/profile', async () => {
    setup(true, []);

    await expectAsync(runWithStatus(401)).toBeRejectedWith(jasmine.any(HttpErrorResponse));

    expect(redirectScopes).toEqual([['openid', 'profile']]);
  });

  it('401 przy wyłączonym auth (dev bypass) → bez redirectu, błąd propagowany', async () => {
    setup(false);

    await expectAsync(runWithStatus(401)).toBeRejectedWith(jasmine.any(HttpErrorResponse));

    expect(redirectCalls).toBe(0);
    expect(navigations).toEqual([]);
  });

  it('401 z anonimowego health → bez redirectu', async () => {
    setup(true);

    await expectAsync(runWithStatus(401, healthUrl)).toBeRejectedWith(jasmine.any(HttpErrorResponse));

    expect(redirectCalls).toBe(0);
  });

  it('401 spoza API → bez redirectu', async () => {
    setup(true);

    await expectAsync(runWithStatus(401, 'https://other.example.com/x')).toBeRejectedWith(
      jasmine.any(HttpErrorResponse),
    );

    expect(redirectCalls).toBe(0);
  });

  it('403 nawiguje na /brak-uprawnien, bez redirectu logowania', async () => {
    setup(true);

    await expectAsync(runWithStatus(403)).toBeRejectedWith(jasmine.any(HttpErrorResponse));

    expect(redirectCalls).toBe(0);
    expect(navigations).toEqual(['/brak-uprawnien']);
  });

  it('403 przy wyłączonym auth też nawiguje na /brak-uprawnien', async () => {
    setup(false);

    await expectAsync(runWithStatus(403)).toBeRejectedWith(jasmine.any(HttpErrorResponse));

    expect(navigations).toEqual(['/brak-uprawnien']);
  });

  it('inne błędy (500) → tylko propagacja', async () => {
    setup(true);

    await expectAsync(runWithStatus(500)).toBeRejectedWith(jasmine.any(HttpErrorResponse));

    expect(redirectCalls).toBe(0);
    expect(navigations).toEqual([]);
  });
});
