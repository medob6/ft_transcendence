import { HttpContextToken, HttpErrorResponse, HttpInterceptorFn } from "@angular/common/http";
import { inject } from "@angular/core";
import { NavigationExtras, Router } from "@angular/router";
import { TranslocoService } from "@jsverse/transloco";
import { catchError, take, throwError } from "rxjs";
import { environment } from "../../../environments/environment";
import { RateLimitService } from "../services/rate-limit.service";
import { ToastService, toastTypes } from "../services/toast.service";

// A request with this flag set to true shows its own errors: the interceptor leaves them alone
export const SKIP_ERROR_HANDLING = new HttpContextToken<boolean>(() => false);

const RATE_LIMIT_PATH = "/too-many-requests";

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const toastService = inject(ToastService);
  const transloco = inject(TranslocoService);
  const rateLimitService = inject(RateLimitService);

  if (req.url.startsWith(environment.ApiUrl) && rateLimitService.isActive()) {
    return throwError(() => new HttpErrorResponse({ status: 429, url: req.url }));
  }

  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 429) {
        const onRateLimitPage = router.url.startsWith(RATE_LIMIT_PATH);
        const returnUrl = onRateLimitPage ? null : router.url;
        rateLimitService.trigger(err.headers.get("Retry-After"), returnUrl);
        if (!onRateLimitPage) {
          router.navigateByUrl(RATE_LIMIT_PATH);
        }
        return throwError(() => err);
      }
      if (req.context.get(SKIP_ERROR_HANDLING)) {
        return throwError(() => err);
      }
      // 400: nothing here. Log in and Register show the errors in the form
      if (err.status === 401) {
        transloco
          .selectTranslate("errors.unauthorized")
          .pipe(take(1))
          .subscribe((text) => toastService.exposeToastEvent(text, toastTypes.Error));
      }
      if (err.status === 403) {
        transloco
          .selectTranslate("errors.forbidden")
          .pipe(take(1))
          .subscribe((text) => toastService.exposeToastEvent(text, toastTypes.Error));
      }
      if (err.status === 404) {
        router.navigateByUrl("/not-found");
      }
      if (err.status >= 500) {
        const navigationExtras: NavigationExtras = { state: { error: err.error } };
        router.navigateByUrl("/server-error", navigationExtras);
      }
      return throwError(() => err);
    }),
  );
};