# 07 — Rate limiting, API errors, and API documentation

[Presentation](../ROLE_E_PRESENTATION.md) · Previous: [CI](06-ci-and-collaboration.md) · Next: [Uploads](08-uploads-and-file-management.md)

## Presentation message

“I contributed both gateway-level and application-level traffic limits, configured trusted proxy headers, and exposed development API documentation.”

Main evidence: `6893d17e`, `6642548b`, and `6651bc3c`. The large October commit also contains broad backend/frontend integration; a commit title alone does not isolate all original authorship.

## Two layers of ordinary request limits

| Layer | Current configuration | Scope |
| --- | --- | --- |
| Nginx ordinary API zone | `150r/m`, burst `100`, `nodelay` | Shared bucket keyed on `$server_name`, across ordinary API traffic |
| ASP.NET ordinary API policy | Fixed window; effective appsettings value `100` permits / `60` seconds; no queue | Bucket per normalized client IP |

The API extension fallback is 60 permits per 60 seconds when settings are absent, while checked-in `appsettings.json` sets 100. Present the effective configured value, not just the fallback.

Nginx's shared limit can reject traffic before the backend's per-IP limit. It is a global allowance in this configuration, not an independent 150-request allowance for each visitor. People behind one NAT address also share the backend IP bucket.

## Backend behavior

[RateLimitingExtensions.cs](../../backend/API/Extensions/RateLimitingExtensions.cs) validates positive settings, normalizes IPv4/mapped IPv6 addresses, creates fixed-window partitions, and configures `429 Too Many Requests`. Rejections use `ApiErrorResponse` and include `Retry-After` when lease metadata supplies it.

[Program.cs](../../backend/API/Program.cs) applies the API policy to controllers and Identity endpoints. Forwarded headers run before rate limiting, so the configured known proxy can supply the client address used for partitioning. The limiter is held in the API process; multiple API replicas would not automatically share its counters.

The general API limiter runs before authentication in the current middleware sequence and uses IP addresses, not user IDs. Ownership checks and authentication solve different problems and still belong in protected endpoints/services.

## Special traffic

**Images:** downloads under `/api/images/` bypass nginx's request limiter and the backend's API policy. Upload and edit controller actions still count as ordinary API requests.

**SignalR:** the `hub` policy uses a per-IP concurrency limiter, defaulting to 20. It governs concurrent requests/connections covered by the mapped hub policy, rather than applying the ordinary short-request fixed window to a long-lived connection.

**Stripe:** exact POST `/api/stripewebhooks` bypasses the ordinary ASP.NET bucket. The exact Nginx route has its own `20r/s` zone, burst 100, POST restriction, and 64 KiB limit. Backend signature validation still determines whether an event is authentic. Bypassing one bucket does not make an unsigned event trusted.

## Consistent errors

[ApiErrorResponse.cs](../../backend/API/Errors/ApiErrorResponse.cs) gives errors a stable JSON shape. [ExceptionMiddleware.cs](../../backend/API/Middleware/ExceptionMiddleware.cs) maps validation/authentication/forbidden/not-found errors to HTTP codes, preserves `BadHttpRequestException` codes, and hides stack details for unexpected production failures. These shared files evolved after the original changes.

## OpenAPI and Swagger

`Program.cs` registers a document named `SouqCraft`. In Development it maps the JSON endpoint and Swagger UI:

| URL | Purpose |
| --- | --- |
| `/openapi/SouqCraft.json` | Machine-readable API contract |
| `/swagger` | Browser interface that loads that document |

Nginx forwards both paths. In Production, the application does not map the development documentation endpoints even though proxy rules remain present. Registering documentation services and exposing routes are separate steps.

The API-key handler, import/export service, and full public API are shared/team work. Your documented contributions are the evidenced endpoint/integration changes, traffic policies, forwarding configuration, error infrastructure, and documentation setup.

## Explain a demonstration

On an isolated prepared stack, send repeated API reads from one client, observe a `429`, and compare Nginx versus backend response handling. A full burst demonstration changes limiter state and should be kept separate from other live demos. Inspect headers and explain the shared gateway/per-IP distinction rather than quoting one combined limit.

Sources: [rate-limit guide](../services/RATE_LIMITING.md), [Swagger guide](../services/OPENAPI_SWAGGER.md). Individual file evidence: [Backend](14-files-backend.md), [Infrastructure](13-files-infrastructure.md).
