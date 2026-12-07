import { Component, inject } from "@angular/core";
import { Router } from "@angular/router";
import { TranslocoPipe } from "@jsverse/transloco";
import { InitService } from "../../../core/services/init.service";
import { RateLimitService } from "../../../core/services/rate-limit.service";
import { Button } from "../../../shared/components/button/button";
import { ErrorPage } from "../../../shared/components/error-page/error-page";
import { Icon } from "../../../shared/components/icon/icon";

@Component({
  selector: "app-too-many-requests",
  imports: [TranslocoPipe, ErrorPage, Button, Icon],
  templateUrl: "./too-many-requests.html",
  styleUrl: "./too-many-requests.css",
})
export class TooManyRequests {
  private initService = inject(InitService);
  private router = inject(Router);
  rateLimitService = inject(RateLimitService);

  async tryAgain() {
    await this.initService.init();
    if (this.rateLimitService.isActive()) {
      return;
    }
    this.router.navigateByUrl(this.rateLimitService.returnUrl() || "/");
  }

  async goHome() {
    await this.initService.init();
    if (this.rateLimitService.isActive()) {
      return;
    }
    this.router.navigateByUrl("/");
  }
}
