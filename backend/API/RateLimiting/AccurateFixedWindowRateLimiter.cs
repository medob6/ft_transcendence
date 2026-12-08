using System.Threading.RateLimiting;

namespace API.RateLimiting;

// A per-IP request counter that reports the actual time until its window ends.
internal sealed class AccurateFixedWindowRateLimiter : RateLimiter
{
    private static readonly RateLimitLease Allowed = new Lease(true);
    private readonly object _lock = new();
    private readonly int _permitLimit;
    private readonly long _windowMs;
    private long _windowEndsAt;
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
                var idleMs = Environment.TickCount64 - _windowEndsAt;
                return _windowEndsAt != 0 && idleMs >= 0
                    ? TimeSpan.FromMilliseconds(idleMs)
                    : null;
            }
        }
    }

    public override RateLimiterStatistics? GetStatistics() => null;

    protected override RateLimitLease AttemptAcquireCore(int permitCount)
    {
        if (permitCount == 0)
            return Allowed;

        lock (_lock)
        {
            var now = Environment.TickCount64;

            // Start a new window on the first request or after the previous one ends.
            if (_windowEndsAt == 0 || now >= _windowEndsAt)
            {
                _windowEndsAt = now + _windowMs;
                _usedPermits = 0;
            }

            if ((long)_usedPermits + permitCount <= _permitLimit)
            {
                _usedPermits += permitCount;
                return Allowed;
            }

            return new Lease(false, TimeSpan.FromMilliseconds(_windowEndsAt - now));
        }
    }

    // No waiting queue: asynchronous calls use the same immediate decision.
    protected override ValueTask<RateLimitLease> AcquireAsyncCore(
        int permitCount, CancellationToken cancellationToken) =>
        new(AttemptAcquireCore(permitCount));

    private sealed class Lease(bool acquired, TimeSpan? retryAfter = null) : RateLimitLease
    {
        private static readonly string[] RetryAfterNames = [MetadataName.RetryAfter.Name];

        public override bool IsAcquired => acquired;

        public override IEnumerable<string> MetadataNames =>
            retryAfter.HasValue ? RetryAfterNames : [];

        public override bool TryGetMetadata(string metadataName, out object? metadata)
        {
            if (metadataName == MetadataName.RetryAfter.Name && retryAfter.HasValue)
            {
                metadata = retryAfter.Value;
                return true;
            }

            metadata = null;
            return false;
        }
    }
}
