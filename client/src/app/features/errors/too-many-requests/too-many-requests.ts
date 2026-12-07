import { Component } from "@angular/core";
import { TranslocoPipe } from "@jsverse/transloco";
import { ErrorPage } from "../../../shared/components/error-page/error-page";

@Component({
  selector: "app-too-many-requests",
  imports: [TranslocoPipe, ErrorPage],
  templateUrl: "./too-many-requests.html",
  styleUrl: "./too-many-requests.css",
})
export class TooManyRequests {}
