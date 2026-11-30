import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of, retry, throwError, timer } from 'rxjs';
import { ResourceAccessService } from '../services/resource-access.service';
import { MSAL_CUSTOM_CONFIG, isAuthDisabled } from '../config/runtime-config';
import { isTransient } from './resource.guard';

/**
 * Landing guard for the root route. Access areas are disjoint (backend ResourcesProvider):
 *   - Operator has "projects" → proceed to the project list (the route then redirects to /projects).
 *   - Administrator has "admin" but not "projects" → redirect to the admin module.
 *   - no application role → /brak-uprawnien (the project list is never shown without access).
 *
 * Backend is the source of truth; this only routes the user to the area they may open. Transient
 * auth-not-ready / network errors are retried (mirrors resourceGuard); a definitive failure fails
 * closed to /brak-uprawnien.
 */
export const homeRedirectGuard: CanActivateFn = () => {
  const router = inject(Router);

  if (isAuthDisabled(inject(MSAL_CUSTOM_CONFIG))) {
    return true; // dev bypass → proceed to the project list
  }

  return inject(ResourceAccessService).getResources().pipe(
    map((resources) => {
      if (resources.includes('projects')) {
        return true;
      }
      if (resources.includes('admin')) {
        return router.createUrlTree(['/admin']);
      }
      return router.createUrlTree(['/brak-uprawnien']);
    }),
    retry({
      count: 3,
      delay: (error) => (isTransient(error) ? timer(300) : throwError(() => error)),
    }),
    catchError(() => of(router.createUrlTree(['/brak-uprawnien']))),
  );
};
