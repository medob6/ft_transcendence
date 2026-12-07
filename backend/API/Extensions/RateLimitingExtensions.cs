using System.Globalization;
using System.Threading.RateLimiting;
using API.Errors;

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

        var hubConnectionsPerIp =
    configuration.GetValue(
        "RateLimiting:HubConnectionsPerIp", 20);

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

                // Normalize IPv4 and IPv4-mapped IPv6 so they share one allowance.
                var clientIp = context.Connection.RemoteIpAddress?.MapToIPv6().ToString() ?? "unknown";

                return RateLimitPartition.Get(
                    clientIp,
                    _ => new AccurateFixedWindowRateLimiter(
                        permitLimit,
                        TimeSpan.FromSeconds(windowSeconds)));
            });
            options.AddPolicy(HubPolicy, context =>
            {
                var clientIp =
                    context.Connection.RemoteIpAddress?
                        .MapToIPv6().ToString() ?? "unknown";

                return RateLimitPartition.GetConcurrencyLimiter(
                    clientIp,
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
}

internal sealed class AccurateFixedWindowRateLimiter : RateLimiter
{
    private readonly int _permitLimit;
    private readonly long _windowMs;
    private readonly object _lock = new();
    private long _windowStartMs;
    private int _usedPermits;

    public AccurateFixedWindowRateLimiter(int permitLimit, TimeSpan window)
    {
        _permitLimit = permitLimit;
        _windowMs = (long)window.TotalMilliseconds;
    }

    public override TimeSpan? IdleDuration
    {
        get
        {
            lock (_lock)
            {
                if (_windowStartMs == 0)
                {
                    return null;
                }

                var elapsed = Environment.TickCount64 - _windowStartMs;

                if (elapsed < _windowMs)
                {
                    return null;
                }

                return TimeSpan.FromMilliseconds(elapsed - _windowMs);
            }
        }
    }

    public override RateLimiterStatistics? GetStatistics()
    {
        return null;
    }

    protected override RateLimitLease AttemptAcquireCore(int permitCount)
    {
        if (permitCount <= 0)
        {
            return AcquiredLease.Instance;
        }

        lock (_lock)
        {
            var now = Environment.TickCount64;

            if (_windowStartMs == 0 || now - _windowStartMs >= _windowMs)
            {
                _windowStartMs = now;
                _usedPermits = 0;
            }

            if ((long)_usedPermits + permitCount <= _permitLimit)
            {
                _usedPermits += permitCount;
                return AcquiredLease.Instance;
            }

            var remainingMs = Math.Max(1, _windowMs - (now - _windowStartMs));
            return new RejectedLease(TimeSpan.FromMilliseconds(remainingMs));
        }
    }

    protected override ValueTask<RateLimitLease> AcquireAsyncCore(
        int permitCount,
        CancellationToken cancellationToken)
    {
        return new ValueTask<RateLimitLease>(AttemptAcquireCore(permitCount));
    }
}

file sealed class AcquiredLease : RateLimitLease
{
    public static readonly AcquiredLease Instance = new();

    public override bool IsAcquired => true;

    public override IEnumerable<string> MetadataNames => [];

    public override bool TryGetMetadata(string metadataName, out object? metadata)
    {
        metadata = null;
        return false;
    }
}

file sealed class RejectedLease : RateLimitLease
{
    private static readonly string[] MetadataNameList = [MetadataName.RetryAfter.Name];
    private readonly TimeSpan _retryAfter;

    public RejectedLease(TimeSpan retryAfter)
    {
        _retryAfter = retryAfter;
    }

    public override bool IsAcquired => false;

    public override IEnumerable<string> MetadataNames => MetadataNameList;

    public override bool TryGetMetadata(string metadataName, out object? metadata)
    {
        if (metadataName == MetadataName.RetryAfter.Name)
        {
            metadata = _retryAfter;
            return true;
        }

        metadata = null;
        return false;
    }
}
