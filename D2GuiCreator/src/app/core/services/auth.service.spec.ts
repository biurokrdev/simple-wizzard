import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { of } from 'rxjs';
import { MsalService } from '@azure/msal-angular';
import { AuthService } from './auth.service';
import { ResourceAccessService } from './resource-access.service';
import { MSAL_CUSTOM_CONFIG, DEFAULT_AUTH_CONFIG } from '../config/runtime-config';

interface Options {
  enabled?: boolean;
  active?: unknown;
  all?: unknown[];
  resources?: string[];
}

function setup({ enabled = true, active = null, all = [], resources = [] }: Options = {}) {
  const get = jasmine.createSpy('get').and.returnValue(of(resources));
  const msalInjected = jasmine.createSpy('msalFactory').and.returnValue({
    instance: { getActiveAccount: () => active, getAllAccounts: () => all },
  });
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: HttpClient, useValue: { get } },
      { provide: MSAL_CUSTOM_CONFIG, useValue: { ...DEFAULT_AUTH_CONFIG, enabled } },
      { provide: MsalService, useFactory: msalInjected },
    ],
  });
  return { svc: TestBed.inject(AuthService), get, msalInjected };
}

const account = (overrides: Record<string, unknown> = {}) => ({
  homeAccountId: 'home',
  localAccountId: 'local-id',
  username: 'jan.kowalski@example.com',
  name: 'Kowalski, J. (Jan)',
  idTokenClaims: { oid: '11111111-2222-3333-4444-555555555555', corpkey: 'AB12CD' },
  ...overrides,
});

describe('AuthService', () => {
  describe('auth wyłączony (config.json auth.enabled=false)', () => {
    it('zwraca dotychczasowego użytkownika lokalnego TEMP_USER', () => {
      const { svc } = setup({ enabled: false });

      expect(svc.getCurrentUser()).toEqual({
        id: '00000000-0000-0000-0000-000000000000',
        corporateKey: 'TEMP_USER',
        name: 'User',
        roles: ['User', 'Admin'],
      });
      expect(svc.corporateKey()).toBe('TEMP_USER');
      expect(svc.userId()).toBe('00000000-0000-0000-0000-000000000000');
    });

    it('isAdmin() = true, bez wywołania API i bez dotykania MSAL', () => {
      const { svc, get, msalInjected } = setup({ enabled: false, active: account() });

      expect(svc.isAdmin()).toBe(true);
      expect(svc.corporateKey()).toBe('TEMP_USER');
      expect(get).not.toHaveBeenCalled();
      expect(msalInjected).not.toHaveBeenCalled();
    });
  });

  describe('auth włączony', () => {
    it('czyta name, corporateKey (claim corpkey) i id (claim oid) z aktywnego konta MSAL', () => {
      const { svc } = setup({ active: account() });

      expect(svc.getCurrentUser()).toEqual({
        id: '11111111-2222-3333-4444-555555555555',
        corporateKey: 'AB12CD',
        name: 'Kowalski, J. (Jan)',
        roles: [],
      });
      expect(svc.corporateKey()).toBe('AB12CD');
      expect(svc.userId()).toBe('11111111-2222-3333-4444-555555555555');
    });

    it('bez aktywnego konta bierze pierwsze konto z cache', () => {
      const { svc } = setup({ active: null, all: [account({ name: 'Pierwsze Konto' })] });

      expect(svc.getCurrentUser()?.name).toBe('Pierwsze Konto');
    });

    it('nazwa claimu corpkey jest dopasowywana bez rozróżniania wielkości liter', () => {
      const { svc } = setup({ active: account({ idTokenClaims: { corpKey: 'XY99ZZ' } }) });

      expect(svc.corporateKey()).toBe('XY99ZZ');
    });

    it('brak claimu corpkey → pusty string (bez fallbacku do TEMP_USER)', () => {
      const { svc } = setup({ active: account({ idTokenClaims: { oid: 'o' } }) });

      expect(svc.corporateKey()).toBe('');
    });

    it('brak claimu oid → fallback do localAccountId', () => {
      const { svc } = setup({ active: account({ idTokenClaims: {} }) });

      expect(svc.userId()).toBe('local-id');
    });

    it('brak idTokenClaims → id z localAccountId, corporateKey pusty', () => {
      const { svc } = setup({ active: account({ idTokenClaims: undefined }) });

      expect(svc.userId()).toBe('local-id');
      expect(svc.corporateKey()).toBe('');
    });

    it('pusty name → username', () => {
      const { svc } = setup({ active: account({ name: '' }) });

      expect(svc.getCurrentUser()?.name).toBe('jan.kowalski@example.com');
    });

    it('brak konta → null i puste wartości', () => {
      const { svc } = setup();

      expect(svc.getCurrentUser()).toBeNull();
      expect(svc.corporateKey()).toBe('');
      expect(svc.userId()).toBe('');
    });

    it('isAdmin() = false, dopóki lista zasobów nie została pobrana (nie woła API)', () => {
      const { svc, get } = setup({ active: account(), resources: ['admin'] });

      expect(svc.isAdmin()).toBe(false);
      expect(get).not.toHaveBeenCalled();
    });

    it('isAdmin() = true, gdy pobrana lista zasobów zawiera "admin"', () => {
      const { svc } = setup({ active: account(), resources: ['projects', 'teams', 'admin'] });
      TestBed.inject(ResourceAccessService).getResources().subscribe();

      expect(svc.isAdmin()).toBe(true);
    });

    it('isAdmin() = false, gdy pobrana lista zasobów nie zawiera "admin"', () => {
      const { svc } = setup({ active: account(), resources: ['projects', 'teams'] });
      TestBed.inject(ResourceAccessService).getResources().subscribe();

      expect(svc.isAdmin()).toBe(false);
    });
  });
});
