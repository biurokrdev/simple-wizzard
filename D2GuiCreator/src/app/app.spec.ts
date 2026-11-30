import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MsalService, MsalBroadcastService } from '@azure/msal-angular';
import { InteractionStatus } from '@azure/msal-browser';
import { of } from 'rxjs';
import { AppComponent } from './app.component';
import { MSAL_CUSTOM_CONFIG, DEFAULT_AUTH_CONFIG } from './core/config/runtime-config';

describe('AppComponent', () => {
  let accounts: unknown[];
  let activeAccount: unknown;
  let enableAccountStorageEvents: jasmine.Spy;
  let setActiveAccount: jasmine.Spy;

  beforeEach(async () => {
    accounts = [];
    activeAccount = null;
    enableAccountStorageEvents = jasmine.createSpy('enableAccountStorageEvents');
    setActiveAccount = jasmine.createSpy('setActiveAccount');

    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideRouter([]),
        // Minimal MSAL stubs: AppComponent.ngOnInit selects an active account once MSAL is idle.
        // Redirect completion lives in MsalRedirectComponent, not AppComponent.
        {
          provide: MsalService,
          useValue: {
            instance: {
              enableAccountStorageEvents,
              getAllAccounts: () => accounts,
              getActiveAccount: () => activeAccount,
              setActiveAccount,
            },
          },
        },
        { provide: MsalBroadcastService, useValue: { inProgress$: of(InteractionStatus.None) } },
        // Dev bypass → primeApiToken is a no-op (no acquireTokenSilent on the stub).
        { provide: MSAL_CUSTOM_CONFIG, useValue: { ...DEFAULT_AUTH_CONFIG, enabled: false } },
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render router outlet', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('router-outlet')).not.toBeNull();
  });

  it('włącza zdarzenia magazynu kont MSAL przy starcie', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    expect(enableAccountStorageEvents).toHaveBeenCalledTimes(1);
  });

  it('gdy MSAL jest bezczynny i nie ma aktywnego konta → ustawia pierwsze konto z cache', () => {
    accounts = [{ homeAccountId: 'a' }, { homeAccountId: 'b' }];
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    expect(setActiveAccount).toHaveBeenCalledOnceWith({ homeAccountId: 'a' });
  });

  it('nie zmienia już wybranego aktywnego konta', () => {
    accounts = [{ homeAccountId: 'a' }];
    activeAccount = { homeAccountId: 'a' };
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    expect(setActiveAccount).not.toHaveBeenCalled();
  });
});
