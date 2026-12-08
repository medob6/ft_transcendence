import { effect, inject, Service } from "@angular/core";
import { firstValueFrom } from "rxjs";
import { AccountService } from "./account.service";
import { RateLimitService } from "./rate-limit.service";
import { SignalrService } from "./signalr.service";

@Service()
export class InitService {
  private accountService = inject(AccountService);
  private rateLimitService = inject(RateLimitService);
  // Created here, so it watches the user from the start
  private signalrService = inject(SignalrService);
  private initialized = false;
  private startupAttempted = false;
  private initPromise?: Promise<void>;

  constructor() {
    effect(() => {
      const blocked = this.rateLimitService.isBlocked();
      if (!blocked && this.startupAttempted && !this.initialized) {
        void this.init();
      }
    });
  }

  init(): Promise<void> {
    this.startupAttempted = true;

    if (this.initialized) {
      return Promise.resolve();
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    if (this.rateLimitService.isActive()) {
      return Promise.resolve();
    }

    this.initPromise = this.runInit().finally(() => {
      this.initPromise = undefined;
    });

    return this.initPromise;
  }

  private async runInit(): Promise<void> {
    try {
      const status = await firstValueFrom(this.accountService.getAuthStatus());
      if (status.isAuthenticated && !this.rateLimitService.isActive()) {
        await firstValueFrom(this.accountService.getUserInfo());
      }
    } catch (error) {
      if (this.rateLimitService.isActive()) {
        return;
      }
      console.error("Failed to initialize user session", error);
    }

    if (this.rateLimitService.isActive()) {
      return;
    }

    this.initialized = true;
    // The user is known now, or this is a visitor: open the live connection
    this.signalrService.startAfterInit();
  }
}
