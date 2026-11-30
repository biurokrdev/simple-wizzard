import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { of } from 'rxjs';
import { ResourceAccessService } from './resource-access.service';
import { MSAL_CUSTOM_CONFIG, DEFAULT_AUTH_CONFIG, AppAuthConfig } from '../config/runtime-config';
import { environment } from '../../../environments/environment';

function setup(resources: string[], configOverride: Partial<AppAuthConfig> = {}) {
  const get = jasmine.createSpy('get').and.returnValue(of(resources));
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: HttpClient, useValue: { get } },
      { provide: MSAL_CUSTOM_CONFIG, useValue: { ...DEFAULT_AUTH_CONFIG, ...configOverride } },
    ],
  });
  return { svc: TestBed.inject(ResourceAccessService), get };
}

describe('ResourceAccessService', () => {
  it('hasAccessToResource: true when the resource is in the backend list', async () => {
    const { svc } = setup(['projects', 'teams']);
    expect(await firstValue(svc.hasAccessToResource('projects'))).toBe(true);
    expect(await firstValue(svc.hasAccessToResource('admin'))).toBe(false);
  });

  it('caches the resource list (one HTTP call across multiple checks)', async () => {
    const { svc, get } = setup(['projects']);
    await firstValue(svc.hasAccessToResource('projects'));
    await firstValue(svc.hasAccessToResource('teams'));
    await firstValue(svc.getResources());
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('dev bypass (auth disabled): always allows without calling the backend', async () => {
    const { svc, get } = setup([], { enabled: false });
    expect(await firstValue(svc.hasAccessToResource('admin'))).toBe(true);
    expect(get).not.toHaveBeenCalled();
  });

  // Dostosowanie celu: trasy API są wersjonowane (`/v1/`).
  it('reads the list from GET {apiUrl}/v1/identity/resources', async () => {
    const { svc, get } = setup(['projects']);
    await firstValue(svc.getResources());
    expect(get).toHaveBeenCalledWith(`${environment.apiUrl}/v1/identity/resources`);
  });

  // Dodatek celu (D2): synchroniczny podgląd cache dla AuthService.isAdmin().
  it('lastResources: undefined before the first successful fetch, then the fetched list', async () => {
    const { svc, get } = setup(['admin']);
    expect(svc.lastResources()).toBeUndefined();
    expect(get).not.toHaveBeenCalled();

    await firstValue(svc.getResources());

    expect(svc.lastResources()).toEqual(['admin']);
    expect(get).toHaveBeenCalledTimes(1);
  });
});

function firstValue<T>(obs: { subscribe: (o: { next: (v: T) => void }) => void }): Promise<T> {
  return new Promise((resolve) => obs.subscribe({ next: resolve }));
}
