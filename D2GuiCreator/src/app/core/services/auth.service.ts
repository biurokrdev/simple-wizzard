import { Injectable, inject } from '@angular/core';
import { MsalService } from '@azure/msal-angular';
import { AccountInfo } from '@azure/msal-browser';
import { MSAL_CUSTOM_CONFIG, isAuthDisabled } from '../config/runtime-config';
import { ResourceAccessService } from './resource-access.service';

export interface AppUser {
  /** Identyfikator techniczny (GUID) — do pól `createdBy`/`addedBy` w API. */
  id: string;
  /** Login korporacyjny (corporate key) — klucz członkostwa w zespołach i właściciel projektów prywatnych. */
  corporateKey: string;
  /** Nazwa wyświetlana — podpis zgłoszeń i decyzji w przeglądzie. */
  name: string;
  roles: string[];
}

/** Nazwa claimu z loginem korporacyjnym w ID tokenie (dopasowanie bez rozróżniania wielkości liter). */
const CORPORATE_KEY_CLAIM = 'corpkey';
/** Zasób z `GET /v1/identity/resources` odpowiadający części administracyjnej. */
const ADMIN_RESOURCE = 'admin';

/**
 * Jedno źródło tożsamości dla całego GUI: lista projektów (filtr członkostwa), zespoły, kreator
 * (właściciel projektu), przegląd (recenzent). API publiczne jest synchroniczne.
 *
 * - Entra ID włączone: dane z konta MSAL (`getActiveAccount() ?? getAllAccounts()[0]`) — konto jest
 *   ustawiane przez app initializer / `MsalGuard` przed utworzeniem komponentów tras. `isAdmin()` =
 *   zasób `admin` na ostatnio pobranej liście `ResourceAccessService` (frontend nie zna nazw ról).
 * - Entra ID wyłączone (`auth.enabled: false` w `assets/configs/config.json`): dotychczasowy
 *   użytkownik lokalny `TEMP_USER` z dostępem administratora.
 */
@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly authConfig = inject(MSAL_CUSTOM_CONFIG);
  private readonly msal = isAuthDisabled(this.authConfig) ? null : inject(MsalService);
  private readonly resourceAccess = inject(ResourceAccessService);

  private readonly localUser: AppUser = {
    id: '00000000-0000-0000-0000-000000000000',
    corporateKey: 'TEMP_USER',
    name: 'User',
    roles: ['User', 'Admin']
  };

  getCurrentUser(): AppUser | null {
    if (!this.msal) {
      return this.localUser;
    }

    const account =
      this.msal.instance.getActiveAccount() ?? this.msal.instance.getAllAccounts()[0] ?? null;
    if (!account) {
      return null;
    }

    return {
      id: stringClaim(account, 'oid') || account.localAccountId || '',
      corporateKey: stringClaim(account, CORPORATE_KEY_CLAIM),
      name: account.name || account.username || '',
      // Nazwy ról nie są znane na froncie — uprawnienia to zasoby z backendu (patrz `isAdmin()`).
      roles: []
    };
  }

  /** Login bieżącego użytkownika — parametr `corporateKey` w API zespołów i projektów. */
  corporateKey(): string {
    return this.getCurrentUser()?.corporateKey ?? '';
  }

  userId(): string {
    return this.getCurrentUser()?.id ?? '';
  }

  isAdmin(): boolean {
    if (!this.msal) {
      return true;
    }
    return this.resourceAccess.lastResources()?.includes(ADMIN_RESOURCE) ?? false;
  }
}

/** Wartość claimu ID tokenu o podanej nazwie (bez rozróżniania wielkości liter); brak / nie-string → ''. */
function stringClaim(account: AccountInfo, claimName: string): string {
  const claims = account.idTokenClaims as Record<string, unknown> | undefined;
  if (!claims) {
    return '';
  }
  const wanted = claimName.toLowerCase();
  const key = Object.keys(claims).find((name) => name.toLowerCase() === wanted);
  const value = key ? claims[key] : undefined;
  return typeof value === 'string' ? value : '';
}
