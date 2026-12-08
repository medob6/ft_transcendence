using System.Globalization;
using System.Threading.RateLimiting;
using API.Errors;
using API.RateLimiting;

namespace API.Extensions;

public static class RateLimitingExtensions
{
    public const string ApiPolicy = "api";
    public const string HubPolicy = "hub";

    public static IServiceCollection AddApiRateLimiting(
        this IServiceCollection services, IConfiguration configuration)
    {
        var permitLimit = configuration.GetValue("RateLimiting:PermitLimit", 60);
        var windowSeconds = configuration.GetValue("RateLimiting:WindowSeconds", 60);

        var hubConnectionsPerIp = configuration.GetValue("RateLimiting:HubConnectionsPerIp", 20);

        if (permitLimit <= 0 || windowSeconds <= 0 || hubConnectionsPerIp <= 0)
            throw new InvalidOperationException("Rate limiting permit limit and window seconds must be positive.");

        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy(ApiPolicy, context =>
            {
                // Stripe callbacks have their own bounded allowance in nginx.
                // A burst must not exhaust the ordinary per-client API allowance.
                if (HttpMethods.IsPost(context.Request.Method) &&
                    context.Request.Path.Equals("/api/stripewebhooks", StringComparison.OrdinalIgnoreCase))
                {
                    return RateLimitPartition.GetNoLimiter<string>("stripe-webhooks");
                }

                return RateLimitPartition.Get(
                    GetClientIp(context),
                    _ => new AccurateFixedWindowRateLimiter(
                        permitLimit,
                        TimeSpan.FromSeconds(windowSeconds)));
            });

            options.AddPolicy(HubPolicy, context =>
            {
                return RateLimitPartition.GetConcurrencyLimiter(
                    GetClientIp(context),
                    _ => new ConcurrencyLimiterOptions
                    {
                        PermitLimit = hubConnectionsPerIp,
                        QueueLimit = 0
                    });
            });

            options.OnRejected = async (context, cancellationToken) =>
            {
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
                {
                    context.HttpContext.Response.Headers.RetryAfter =
                        Math.Max(1, (int)Math.Ceiling(retryAfter.TotalSeconds))
                            .ToString(CultureInfo.InvariantCulture);
                }

                await context.HttpContext.Response.WriteAsJsonAsync(
                    new ApiErrorResponse(StatusCodes.Status429TooManyRequests,
                        "Too many requests. Please try again shortly.", null), cancellationToken);
            };
        });

        return services;
    }

    // Normalize IPv4 and IPv4-mapped IPv6 to the same allowance.
    private static string GetClientIp(HttpContext context) =>
        context.Connection.RemoteIpAddress?.MapToIPv6().ToString() ?? "unknown";
}
