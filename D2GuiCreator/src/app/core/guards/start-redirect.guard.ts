import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

/**
 * Dawne `redirectTo: 'projects'` trasy startowej zapisane jako guard (nie ma go we wzorcu — tam
 * trasa startowa ma własny komponent). Trasa z `redirectTo` nie uruchamia `canActivate`, więc
 * przekierowanie musi być guardem. Ma stać jako OSTATNI w `canActivate`, po `authGuard`
 * i `homeRedirectGuard`: router bierze wynik pierwszego (w kolejności tablicy) guarda, który nie
 * zwrócił `true`, więc to przekierowanie zadziała dopiero wtedy, gdy poprzednie przepuściły.
 */
export const startRedirectGuard: CanActivateFn = () => inject(Router).createUrlTree(['/projects']);
