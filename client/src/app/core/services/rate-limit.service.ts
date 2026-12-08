import { computed, Injectable, signal } from "@angular/core";

const DEFAULT_RETRY_SECONDS = 60;
const BLOCKED_UNTIL_KEY = "rateLimit.blockedUntil";
const RETURN_URL_KEY = "rateLimit.returnUrl";
const RATE_LIMIT_PATH = "/too-many-requests";

@Injectable({ providedIn: "root" })
export class RateLimitService {
  private blockedUntil = 0;
  private timer?: ReturnType<typeof setInterval>;

  remainingSeconds = signal(0);
  isBlocked = computed(() => this.remainingSeconds() > 0);
  returnUrl = signal<string | null>(null);

  constructor() {
    this.restoreFromStorage();
  }

  trigger(retryAfter?: string | number | null, returnUrl?: string | null): void {
    const wasActive = this.isActive();
    const seconds = this.parseRetryAfter(retryAfter);
    this.blockedUntil = Date.now() + seconds * 1000;
    sessionStorage.setItem(BLOCKED_UNTIL_KEY, String(this.blockedUntil));

    if (returnUrl) {
      this.returnUrl.set(returnUrl);
      sessionStorage.setItem(RETURN_URL_KEY, returnUrl);
    } else if (!wasActive) {
      this.returnUrl.set(null);
      sessionStorage.removeItem(RETURN_URL_KEY);
    }

    this.remainingSeconds.set(seconds);
    this.startTimer();
  }

  isActive(): boolean {
    if (this.blockedUntil <= Date.now()) {
      if (this.blockedUntil > 0 || this.remainingSeconds() > 0) {
        this.clearBlock();
      }
      return false;
    }

    return true;
  }

  saveReturnUrl(url: string): void {
    if (this.returnUrl() || !url || url.startsWith(RATE_LIMIT_PATH)) {
      return;
    }

    this.returnUrl.set(url);
    sessionStorage.setItem(RETURN_URL_KEY, url);
  }

  private parseRetryAfter(retryAfter?: string | number | null): number {
    const seconds = Number(retryAfter);

    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.ceil(seconds);
    }

    return DEFAULT_RETRY_SECONDS;
  }

  private restoreFromStorage(): void {
    const savedBlockedUntil = sessionStorage.getItem(BLOCKED_UNTIL_KEY);
    const blockedUntil = Number(savedBlockedUntil);

    if (!Number.isFinite(blockedUntil) || blockedUntil <= Date.now()) {
      sessionStorage.removeItem(BLOCKED_UNTIL_KEY);
      sessionStorage.removeItem(RETURN_URL_KEY);
      return;
    }

    this.blockedUntil = blockedUntil;
    const savedReturnUrl = sessionStorage.getItem(RETURN_URL_KEY);
    if (savedReturnUrl) {
      this.returnUrl.set(savedReturnUrl);
    }
    this.updateRemaining();
    if (this.remainingSeconds() > 0) {
      this.startTimer();
    }
  }

  private updateRemaining(): void {
    const remainingMs = this.blockedUntil - Date.now();

    if (remainingMs <= 0) {
      this.clearBlock();
      return;
    }

    this.remainingSeconds.set(Math.ceil(remainingMs / 1000));
  }

  private startTimer(): void {
    this.stopTimer();
    this.timer = setInterval(() => {
      this.updateRemaining();
    }, 1000);
  }

  private stopTimer(): void {
    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private clearBlock(): void {
    this.stopTimer();
    this.blockedUntil = 0;
    this.remainingSeconds.set(0);
    sessionStorage.removeItem(BLOCKED_UNTIL_KEY);
    sessionStorage.removeItem(RETURN_URL_KEY);
  }
}
