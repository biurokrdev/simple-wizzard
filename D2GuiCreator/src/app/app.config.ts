import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  provideZoneChangeDetection
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors, HTTP_INTERCEPTORS, withXhr } from '@angular/common/http';
import {
  MSAL_INSTANCE,
  MSAL_GUARD_CONFIG,
  MsalService,
  MsalGuard,
  MsalBroadcastService,
} from '@azure/msal-angular';
import { provideD2Gui, withBuildInfo, withConnectionStatus } from './shared/ui/config/d2-gui.config';

import { environment } from '../environments/environment';
import { ApiConnectionService } from './core/services/api-connection.service';

import { APP_ROUTES } from './app.routes';
import { HttpErrorInterceptor } from './core/interceptors/http-error.interceptor';
import { apiTokenInterceptor } from './core/interceptors/api-token.interceptor';
import { authErrorInterceptor } from './core/interceptors/auth-error.interceptor';
import { MSAL_CUSTOM_CONFIG } from './core/config/runtime-config';
import {
  msalInstanceFactory,
  msalGuardConfigFactory,
} from './core/auth/msal.config';
import { primeApiToken } from './core/auth/api-token-primer';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(APP_ROUTES),
    // apiToken (functional) attaches the ID token to API calls; authError handles 401/403.
    provideHttpClient(withXhr(), withInterceptors([apiTokenInterceptor, authErrorInterceptor])),
    {
      provide: HTTP_INTERCEPTORS,
      useClass: HttpErrorInterceptor,
      multi: true
    },

    // MSAL (Entra ID) — auth config comes from MSAL_CUSTOM_CONFIG (runtime config.json),
    // provided at bootstrap in main.ts with build-time environment fallback.
    { provide: MSAL_INSTANCE, useFactory: msalInstanceFactory, deps: [MSAL_CUSTOM_CONFIG] },
    { provide: MSAL_GUARD_CONFIG, useFactory: msalGuardConfigFactory, deps: [MSAL_CUSTOM_CONFIG] },
    MsalService,
    MsalGuard,
    MsalBroadcastService,

    // MSAL v3+ must be initialized before use. We also set the active account as early as
    // possible so first API calls can acquire a token immediately.
    provideAppInitializer(async () => {
      const msal = inject(MsalService);
      // Injected before the first await so the injection context is still active.
      const authConfig = inject(MSAL_CUSTOM_CONFIG);
      await msal.instance.initialize();

      if (!msal.instance.getActiveAccount()) {
        const firstAccount = msal.instance.getAllAccounts()[0] ?? null;
        if (firstAccount) {
          msal.instance.setActiveAccount(firstAccount);
        }
      }

      // Prime api_access_token as soon as an account is available, so it exists before the first
      // backend call. Fire-and-forget (not awaited) → never delays bootstrap; best-effort → a
      // fresh redirect that is still settling is handled later by the interceptor.
      void primeApiToken(msal.instance, authConfig);
    }),

    // Wspólny shell GUI (D2GuiShared): nagłówek/stopka 1:1 z D2 ViewerEditor, cienki baner środowiska,
    // baner offline sterowany przez ApiConnectionService (health-check /api/v1/health).
    provideD2Gui(
      {
        appName: 'Doc2',
        logoSrc: 'logo.svg',
        homeLink: '/projects',
        homeLinkTitle: 'Wróć do listy projektów',
        // Motyw (paleta) — patrz D2ThemeService; przełącznik w nagłówku wyłączony (showThemeSwitcher domyślnie false)
        theme: 'orange',
        footerTagline: 'Kreator parametryzacji szablonów',
        environmentName: environment.name,
        offlineMessage: 'Brak połączenia z API — aplikacja nie może nawiązać połączenia z serwerem'
      },
      withConnectionStatus(ApiConnectionService),
      withBuildInfo(ApiConnectionService)
    )
  ]
};
