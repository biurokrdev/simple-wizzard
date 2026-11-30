import { Routes } from '@angular/router';
import { D2AppShellComponent } from './shared/ui/shell/app-shell.component';
import { authGuard } from './core/guards/auth.guard';
import { resourceGuard } from './core/guards/resource.guard';
import { homeRedirectGuard } from './core/guards/home-redirect.guard';
import { startRedirectGuard } from './core/guards/start-redirect.guard';

// Cała aplikacja wymaga logowania (authGuard → MsalGuard; bypass gdy auth.enabled=false). Dostęp do
// zasobów (projects/teams/admin) gatinguje resourceGuard po nazwie trasy względem backendowej
// listy (GET /api/v1/identity/resources). Operator → projects/teams, Administrator → admin. Start
// kieruje homeRedirectGuard (Operator→projects, Administrator→/admin, brak roli→/brak-uprawnien).
// Backend = źródło prawdy; guardy frontowe są tylko UX. Guardy są na trasach potomnych, nie na
// korzeniu z shellem — `brak-uprawnien`, `access-denied`, `error/*` i `**` zostają bez guardów.
export const APP_ROUTES: Routes = [
  {
    path: '',
    // Globalny shell (banery + nagłówek + stopka) z biblioteki D2GuiShared; konfiguracja w app.config.ts (provideD2Gui).
    component: D2AppShellComponent,
    children: [
      {
        // Start: zamiast `redirectTo: 'projects'` (trasa z redirectTo nie uruchamia canActivate) —
        // startRedirectGuard przekierowuje na /projects dopiero, gdy authGuard i homeRedirectGuard przepuszczą.
        path: '',
        pathMatch: 'full',
        canActivate: [authGuard, homeRedirectGuard, startRedirectGuard],
        children: []
      },
      {
        path: 'projects',
        canActivate: [authGuard, resourceGuard],
        loadChildren: () =>
          import('./features/projects/projects.routes').then(
            m => m.PROJECTS_ROUTES
          )
      },
      {
        path: 'teams',
        canActivate: [authGuard, resourceGuard],
        loadComponent: () =>
          import('./features/tenants/pages/my-teams-page/my-teams-page.component').then(
            m => m.MyTeamsPageComponent
          )
      },
      {
        // Część administracyjna (profile workerów, BR-016) — tylko zasób `admin` (resourceGuard)
        path: 'admin',
        canActivate: [authGuard, resourceGuard],
        loadChildren: () =>
          import('./features/admin/admin.routes').then(
            m => m.ADMIN_ROUTES
          )
      },
      {
        path: 'brak-uprawnien',
        loadComponent: () =>
          import('./features/error/pages/access-forbidden/access-forbidden.component').then(
            m => m.AccessForbiddenComponent
          )
      },
      // Backward-compatible alias for the previous document-specific route.
      { path: 'access-denied', redirectTo: 'brak-uprawnien', pathMatch: 'full' },
      {
        path: 'error',
        loadChildren: () =>
          import('./features/error/error.routes').then(
            m => m.ERROR_ROUTES
          )
      },
      {
        path: '**',
        redirectTo: 'error/not-found'
      }
    ]
  }
];
