type ProblemDetailsBody = {
  detail?: unknown;
  title?: unknown;
  errors?: Record<string, unknown>;
};

function readNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const message = value.trim();
  if (!message) {
    return null;
  }
  return message;
}

function readValidationError(errors: unknown): string | null {
  if (!errors || typeof errors !== "object") {
    return null;
  }
  const entries = Object.values(errors as Record<string, unknown>);
  for (const messages of entries) {
    if (!Array.isArray(messages)) {
      continue;
    }
    for (const item of messages) {
      const message = readNonEmptyString(item);
      if (message) {
        return message;
      }
    }
  }
  return null;
}

export function getApiErrorMessage(error: unknown, fallback: string): string {
  const body =
    error && typeof error === "object" && "error" in error
      ? (error as { error: unknown }).error
      : null;

  const textMessage = readNonEmptyString(body);
  if (textMessage) {
    return textMessage;
  }

  if (body && typeof body === "object") {
    const problem = body as ProblemDetailsBody;

    const validationMessage = readValidationError(problem.errors);
    if (validationMessage) {
      return validationMessage;
    }

    const detailMessage = readNonEmptyString(problem.detail);
    if (detailMessage) {
      return detailMessage;
    }

    const titleMessage = readNonEmptyString(problem.title);
    if (titleMessage) {
      return titleMessage;
    }
  }

  return fallback;
}
