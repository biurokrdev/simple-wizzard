import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { Router, provideRouter } from '@angular/router';
import { MsalGuard } from '@azure/msal-angular';
import { of } from 'rxjs';
import { authGuard } from './auth.guard';
import { homeRedirectGuard } from './home-redirect.guard';
import { startRedirectGuard } from './start-redirect.guard';
import { MSAL_CUSTOM_CONFIG, DEFAULT_AUTH_CONFIG } from '../config/runtime-config';

@Component({ standalone: true, template: '' })
class StubPageComponent {}

/**
 * Trasa startowa wykonana realnym routerem, w tym samym kształcie co wpis `''` w `app.routes.ts`
 * (`APP_ROUTES` nie jest tu importowane: ciągnie leniwe moduły funkcji, których style nie kompilują
 * się w targecie testów). Sprawdza, że guardy faktycznie się uruchamiają (trasa z `redirectTo` by
 * ich nie uruchomiła) i że przekierowanie na /projects następuje dopiero po ich przejściu.
 */
describe('trasa startowa: authGuard → homeRedirectGuard → startRedirectGuard', () => {
  let msalCanActivate: jasmine.Spy;
  let get: jasmine.Spy;

  async function navigateToRoot(enabled: boolean, resources: string[], msalAllows = true): Promise<string> {
    msalCanActivate = jasmine.createSpy('MsalGuard.canActivate').and.returnValue(of(msalAllows));
    get = jasmine.createSpy('get').and.returnValue(of(resources));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: '',
            pathMatch: 'full',
            canActivate: [authGuard, homeRedirectGuard, startRedirectGuard],
            children: [],
          },
          { path: 'projects', component: StubPageComponent },
          { path: 'admin', component: StubPageComponent },
          { path: 'brak-uprawnien', component: StubPageComponent },
        ]),
        { provide: HttpClient, useValue: { get } },
        { provide: MSAL_CUSTOM_CONFIG, useValue: { ...DEFAULT_AUTH_CONFIG, enabled } },
        { provide: MsalGuard, useValue: { canActivate: msalCanActivate } },
      ],
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    return router.url;
  }

  it('zasób "projects" → /projects', async () => {
    expect(await navigateToRoot(true, ['projects', 'teams'])).toBe('/projects');
    expect(msalCanActivate).toHaveBeenCalled();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('tylko zasób "admin" → /admin', async () => {
    expect(await navigateToRoot(true, ['admin'])).toBe('/admin');
  });

  it('brak zasobów → /brak-uprawnien', async () => {
    expect(await navigateToRoot(true, [])).toBe('/brak-uprawnien');
  });

  it('auth wyłączony → /projects, bez MSAL i bez wywołania API', async () => {
    expect(await navigateToRoot(false, [])).toBe('/projects');
    expect(msalCanActivate).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  it('MsalGuard odmawia (trwa logowanie) → brak przejścia na /projects', async () => {
    expect(await navigateToRoot(true, ['projects'], false)).not.toBe('/projects');
  });
});
