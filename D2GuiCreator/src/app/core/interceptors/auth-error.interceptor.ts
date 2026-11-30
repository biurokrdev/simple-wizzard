import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { MsalService } from '@azure/msal-angular';
import { MSAL_CUSTOM_CONFIG } from '../config/runtime-config';
import { ensureInteractiveReauth } from '../auth/interactive-reauth';
import { isProtectedApiRequest } from './api-token.interceptor';

/**
 * Interceptor HTTP — wyłącznie gałęzie auth (401 / 403) przeniesione ze wzorcowego
 * `httpErrorInterceptor`. Pozostała obsługa błędów (toasty, status połączenia, migawka ostatniego
 * błędu) nie jest przenoszona — to domena wzorca. Błąd jest zawsze propagowany dalej.
 */
export const authErrorInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const auth = inject(MSAL_CUSTOM_CONFIG);
  const msal = auth.enabled !== false ? inject(MsalService) : null;

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status === 401 && msal && isProtectedApiRequest(req.url)) {
        // 401 z chronionego API = sesja wygasła/token odrzucony. Bez tej gałęzi
        // aplikacja NIGDY nie ponawiała autoryzacji (guardy klasyfikowały 401 jak brak roli →
        // /brak-uprawnien; ratunkiem było czyszczenie ciasteczek). Inicjujemy redirect
        // logowania (raz na życie strony) — strona odpływa do /authorize.
        const scopes = auth.apiScopes?.length ? auth.apiScopes : ['openid', 'profile'];
        ensureInteractiveReauth(msal.instance, scopes);
        return throwError(() => error);
      }

      if (error.status === 403) {
        // 403 → dedicated "Brak uprawnień" view (distinct from 401/404/500).
        // Route guards may also redirect here; navigating to the same target is idempotent.
        void router.navigateByUrl('/brak-uprawnien');
        return throwError(() => error);
      }

      return throwError(() => error);
    })
  );
};
