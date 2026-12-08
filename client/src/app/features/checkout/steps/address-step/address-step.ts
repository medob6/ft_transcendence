import { Component, inject, output, signal } from "@angular/core";
import { Separator } from "../../../../shared/directives/separator";
import { Icon } from "../../../../shared/components/icon/icon";
import { Button } from "../../../../shared/components/button/button";
import { InputField } from "../../../../shared/directives/input";
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from "@angular/forms";
import { RouterLink } from "@angular/router";
import { Alert } from "../../../../shared/components/alert/alert";
import { TranslocoPipe, TranslocoService } from "@jsverse/transloco";
import { Menu } from "../../../../shared/components/menu/menu";
import { SingleList } from "../../../../shared/components/lists/single-list/single-list";
import { SingleOption } from "../../../../shared/components/lists/single-list/single-option";
import { Address } from "../../../../shared/models/user";
import { AccountService } from "../../../../core/services/account.service";
import { ToastService, toastTypes } from "../../../../core/services/toast.service";
import { getApiErrorMessage } from "../../../../shared/utils/api-error-message";

@Component({
  imports: [
    Separator,
    Icon,
    Button,
    InputField,
    ReactiveFormsModule,
    RouterLink,
    Alert,
    TranslocoPipe,
    Menu,
    SingleList,
    SingleOption,
  ],
  selector: "app-address-step",
  styleUrls: ["../style.css", "./address-step.css"],
  templateUrl: "./address-step.html",
})
export class AddressStep {
  next = output<number>();
  alert = signal<boolean>(false);
  checkbox = signal<boolean>(false);
  accountServ = inject(AccountService);
  toastServ = inject(ToastService);
  transloco = inject(TranslocoService);
  address = output<Address>();

  constructor() {
    this.addressForm.valueChanges.subscribe(() => {
      this.alert.set(false);
    });

    const saved = this.accountServ.currentUser()?.address;
    if (saved) this.addressForm.patchValue(saved);
  }

  addressForm = new FormGroup({
    fullName: new FormControl("", {
      validators: [
        Validators.required,
        Validators.minLength(2),
        Validators.maxLength(200),
      ],
    }),
    line1: new FormControl("", {
      validators: [
        Validators.required,
        Validators.minLength(2),
        Validators.maxLength(200),
      ],
    }),
    line2: new FormControl("", Validators.maxLength(200)),
    city: new FormControl("", {
      validators: [
        Validators.required,
        Validators.maxLength(100),
      ],
    }),
    state: new FormControl("", {
      validators: [
        Validators.required,
        Validators.maxLength(100),
      ],
    }),
    country: new FormControl("", {
      validators: [Validators.required, Validators.maxLength(25)],
    }),
    postalCode: new FormControl("", {
      validators: [
        Validators.required,
        Validators.minLength(2),
        Validators.maxLength(30),
      ],
    }),
  });

  isInvalid(name: string) {
    const field = this.addressForm.get(name);
    return field?.touched && field?.invalid;
  }

  onSubmit() {
    this.addressForm.markAllAsTouched();
    if (this.addressForm.invalid) {
      this.alert.set(true);
      return;
    }

    const address = this.addressForm.value as Address;
    if (this.checkbox()) {
      this.accountServ.updateUserAddress(address).subscribe({
        next: () => {
          const user = this.accountServ.currentUser();
          if (user) {
            this.accountServ.currentUser.set({ ...user, address });
          }
        },
        error: (error) => {
          const fallback = this.transloco.translate("checkout.address.saveFailed");
          const message = getApiErrorMessage(error, fallback);
          this.toastServ.exposeToastEvent(message, toastTypes.Warning);
        },
      });
    }
    this.address.emit(address);
    this.next.emit(2);
  }
}
