# Health checks and status page

## What is the difference?

A health check tests whether a service is working. Monitoring tools and Docker
use health endpoints to check the application.

A status page displays the results for people. The backend already provides a
JSON status report. The public frontend page at `/status` displays that report.

| URL | Purpose | Response |
| --- | --- | --- |
| `/health` | Check SQL Server and Redis readiness | Plain text |
| `/health/status` | Check SQL Server, Redis, and backup freshness | JSON |
| `/status` | Public frontend page displaying the JSON | HTML page |

Use `/health` without a trailing slash. There is no separate `/health/live` endpoint.

## `/health`

This endpoint runs the checks tagged `readiness`: SQL Server and Redis.

- If both checks pass: HTTP `200`, with `Healthy` in the response body.
- If either check fails: HTTP `503`, with `Unhealthy` in the response body.

Docker Compose uses this endpoint for the API and Nginx health checks. Backup
freshness does not affect this endpoint: an overdue backup does not mean the
database or API cannot serve requests.

## `/health/status`

This endpoint runs both `readiness` and `status` checks and returns JSON:

```json
{
  "status": "healthy",
  "checkedAt": "2026-12-04T01:37:22.5672879+00:00",
  "services": {
    "sqlserver": "healthy",
    "redis": "healthy",
    "backups": "healthy",
    "api": "healthy"
  },
  "backups": {
    "lastSuccessfulAt": "2026-12-04T01:35:42+00:00",
    "maxAgeHours": 26,
    "state": "recent"
  }
}
```

The timestamps above are examples. Each request returns the actual check time
and recorded backup time.

| Field | Meaning |
| --- | --- |
| `status` | Overall result: `healthy`, `degraded`, or `unhealthy` |
| `checkedAt` | UTC time when the report was generated |
| `services.sqlserver` | Whether the API can connect to SQL Server |
| `services.redis` | Whether Redis responds to a ping |
| `services.backups` | Whether a recent successful backup is recorded |
| `services.api` | `healthy` because the API handled this request; it does not guarantee every API feature works |
| `backups.lastSuccessfulAt` | Recorded successful backup time, or `null` when unavailable |
| `backups.maxAgeHours` | Maximum age of a recent backup; defaults to 26 hours |
| `backups.state` | Explanation of the backup result |

### Overall status and HTTP codes

The current backend uses these mappings:

| Status | HTTP code | Meaning |
| --- | --- | --- |
| `healthy` | `200` | All checks passed |
| `degraded` | `503` | A check needs attention; for example, no recent backup can be confirmed |
| `unhealthy` | `503` | A required dependency check failed |

`degraded` does not necessarily mean the application is unusable. SQL Server,
Redis, and the API can be healthy while backups are degraded. An unhealthy
dependency takes precedence over a degraded backup in the overall result.

Returning `503` for `degraded` is a configuration choice. Returning `200` for
that state was discussed, but that change has not been applied. Frontend code
must currently read valid JSON from `503` responses instead of redirecting to
the generic server-error page.

Responses disable caching and omit exceptions and connection strings. If no
valid report arrives, availability is unknown; do not keep displaying an old
healthy result as current.

### Backup states

| State | Meaning |
| --- | --- |
| `recent` | The recorded backup is within `maxAgeHours`; backup status is `healthy` |
| `missing` | No timestamp file was found |
| `stale` | The recorded backup is older than `maxAgeHours` |
| `invalid` | The timestamp file does not contain a valid date |
| `future_timestamp` | The recorded time is in the future |
| `unreadable` | The API cannot read the timestamp file |

All states except `recent` make the backup check `degraded`.

After a successful backup, `scripts/backup.sh` writes a timestamp to a shared
metadata volume. The API reads it at `/run/backup-status/last-success`. Failed
backups do not update the timestamp. A recent timestamp confirms recorded
completion; it does not prove a backup can be restored.

To run a backup manually:

```bash
make backup
```

After it succeeds, request `/health/status` again to see the updated result.

## Where the backend code lives

| File | Responsibility |
| --- | --- |
| [Program.cs](../backend/API/Program.cs) | Registers checks, reads backup settings, and maps both endpoints |
| [RedisHealthCheck.cs](../backend/API/RedisHealthCheck.cs) | Pings Redis and reports success or failure |
| [BackupFreshnessHealthCheck.cs](../backend/API/HealthChecks/BackupFreshnessHealthCheck.cs) | Reads the backup timestamp and checks its age |
| [HealthStatusExtensions.cs](../backend/API/Extensions/HealthStatusExtensions.cs) | Selects checks for `/health/status`, configures HTTP codes, and formats results as JSON |
| [nginx.conf](../nginx/nginx.conf) | Forwards `/health` and `/health/status` requests to the API |
| [backup.sh](../scripts/backup.sh) | Runs a database backup and records successful completion |

SQL Server connectivity uses the framework's built-in database health check.
The extension formats check results; it does not perform the dependency checks
itself. No standalone test script is required to serve these endpoints.

## Frontend `/status` page

- Allow access without logging in.
- Request `/health/status` once when the page opens.
- Add a Refresh button to request the latest result. No automatic refresh.
- Show overall status, individual services, check time, and backup details.
- Handle a `null` backup time with “No successful backup recorded”.
- Display valid JSON from HTTP `503` responses without redirecting.
- Show “Status unavailable” and unknown component states if the request fails,
  times out, or returns invalid data.
- Use the existing theme, dark mode, and English, French, and Arabic translations.
- Add a “Service status” link in the website footer that opens `/status`.

## Try the backend endpoints

With the local Docker stack running on port 8443:

```bash
curl --cacert secrets/certs/dev.crt https://localhost:8443/health
curl --cacert secrets/certs/dev.crt https://localhost:8443/health/status
```

You can also open these URLs directly in your browser. `/health/status` displays
the JSON report; it is separate from the frontend `/status` page.

## Testing service outages

Both health endpoints run before authentication, so a browser's existing login
cookie cannot turn a database outage into an authentication exception.

- Stop SQL Server with `docker stop mssql`, then request `/health/status`.
  Expect HTTP `503`, overall `unhealthy`, SQL Server `unhealthy`, and API
  `healthy` because the API is still serving the report. Restart with
  `docker start mssql`.
- Stop the API with `docker stop api`, then request `/health/status` through
  Nginx. Expect HTTP `503`, overall `unhealthy`, API `unhealthy`, and SQL Server,
  Redis, and backups `unknown`: Nginx cannot check those dependencies.
  `/health` returns HTTP `503` with `Unhealthy`. Restart with `docker start api`.
- Open `/status` while signed in and repeat the tests, clicking Refresh after
  each change. The page displays valid `503` reports, including unknown service
  states. Background login checks handle their own errors during startup.

Nginx must remain running to serve the page and the API-outage report. If Nginx
or the host is also unavailable, an external monitor is needed to report it.
