using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace API.Extensions;

public static class HealthStatusExtensions
{
    public static IApplicationBuilder UseServiceStatus(this IApplicationBuilder app)
    {
        return app.UseHealthChecks("/health/status", new HealthCheckOptions
        {
            Predicate = registration => registration.Tags.Contains("readiness") ||
                registration.Tags.Contains("status"),
            AllowCachingResponses = false,
            ResultStatusCodes =
            {
                [HealthStatus.Healthy] = StatusCodes.Status200OK,
                [HealthStatus.Degraded] = StatusCodes.Status503ServiceUnavailable,
                [HealthStatus.Unhealthy] = StatusCodes.Status503ServiceUnavailable
            },
            ResponseWriter = (context, report) =>
            {
                var services = report.Entries.ToDictionary(
                    entry => entry.Key,
                    entry => entry.Value.Status.ToString().ToLowerInvariant());
                // A response confirms API reachability, not dependency readiness.
                services["api"] = "healthy";
                return context.Response.WriteAsJsonAsync(new
                {
                    status = report.Status.ToString().ToLowerInvariant(),
                    checkedAt = DateTimeOffset.UtcNow,
                    services,
                    backups = report.Entries.TryGetValue("backups", out var backup) ? backup.Data : null
                }, cancellationToken: context.RequestAborted);
            }
        });
    }
}
