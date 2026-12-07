import { inject } from "@angular/core";
import { CanActivateChildFn, Router } from "@angular/router";
import { RateLimitService } from "../services/rate-limit.service";

export const rateLimitGuard: CanActivateChildFn = (_route, state) => {
  const rateLimitService = inject(RateLimitService);
  const router = inject(Router);

  if (!rateLimitService.isActive()) {
    return true;
  }

  rateLimitService.saveReturnUrl(state.url);

  return router.createUrlTree(["/too-many-requests"]);
};
