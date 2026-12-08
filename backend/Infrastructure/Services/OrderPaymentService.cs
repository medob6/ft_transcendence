using System.Data;
using Core.Entities;
using Core.Enums;
using Core.Interfaces;
using Infrastructure.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Infrastructure.Services;

// No payment state is changed by browser redirects. Stripe events and reconciliation
// are the source of truth, and transitions never downgrade a paid/refunded order.
public sealed class OrderPaymentService(
    StoreContext context,
    IStripePaymentGateway stripe,
    IUnitOfWork unitOfWork,
    ICacheService cache,
    IRealtimeEventSender events,
    INotificationService notifications,
    ILogger<OrderPaymentService> logger) : IOrderPaymentService
{
    // Stripe may prune request-idempotency results after 24 hours. Never
    // auto-repeat unresolved provider creations past this conservative window.
    private static readonly TimeSpan SafeRetryWindow = TimeSpan.FromHours(23);

    public async Task<PaymentStartResult?> StartAsync(
        string buyerId, int orderId, CancellationToken cancellationToken = default)
    {
        var order = await context.Orders
            .Include(o => o.SellerOrders)
            .SingleOrDefaultAsync(o => o.Id == orderId && o.BuyerId == buyerId,
                cancellationToken);
        if (order is null) return null;
        if (order.Status is OrderStatus.Cancelled or OrderStatus.Refunded or OrderStatus.Paid)
            throw new InvalidOperationException("This order cannot be paid.");

        var amountMinor = ValidateAmount(order);

        if (string.IsNullOrWhiteSpace(order.PaymentIntentId))
        {
            // Pre-migration orders may already have an orphaned v1 intent at
            // Stripe. A new v2 key could create a second intent for that order.
            if (order.PaymentKeyVersion != 2)
                throw new InvalidOperationException(
                    "Legacy checkout has an uncertain payment attempt. Reconcile it before paying again, or create a new checkout.");

            if (order.PaymentAttemptStartedAtUtc is DateTime started)
            {
                if (DateTime.UtcNow - started >= SafeRetryWindow)
                    throw new InvalidOperationException(
                        "Unresolved Stripe payment attempt is too old to retry safely. Manual reconciliation is required.");
            }
            else
            {
                // Commit BEFORE the external API request; a crash after Stripe
                // creates an intent must not erase the retry-start timestamp.
                order.PaymentAttemptStartedAtUtc = DateTime.UtcNow;
                await context.SaveChangesAsync(cancellationToken);
            }
        }

        var intent = string.IsNullOrWhiteSpace(order.PaymentIntentId)
            ? await stripe.CreateForOrderAsync(
                order.Id, order.CheckoutId, buyerId, amountMinor, order.Currency, cancellationToken)
            : await stripe.RetrieveAsync(order.PaymentIntentId, cancellationToken);

        VerifyOwnershipAndAmount(order, intent);

        // The webhook may arrive before this write. It can attach using the Stripe
        // metadata order_id; both paths converge on the same PaymentIntentId.
        if (order.PaymentIntentId is not null &&
            !string.Equals(order.PaymentIntentId, intent.Id, StringComparison.Ordinal))
            throw new InvalidOperationException("An order cannot have two PaymentIntents.");

        var statusChanged = false;
        await using (var transaction = await context.Database.BeginTransactionAsync(
            IsolationLevel.Serializable, cancellationToken))
        {
            context.ChangeTracker.Clear();
            var freshOrder = await context.Orders
                .Include(o => o.SellerOrders)
                .SingleOrDefaultAsync(o => o.Id == orderId && o.BuyerId == buyerId,
                    cancellationToken);
            if (freshOrder is null)
            {
                await transaction.CommitAsync(cancellationToken);
                return null;
            }
            order = freshOrder;
            if (order.PaymentIntentId is not null &&
                !string.Equals(order.PaymentIntentId, intent.Id, StringComparison.Ordinal))
            {
                throw new InvalidOperationException("An order cannot have two PaymentIntents.");
            }

            var previousStatus = order.Status;
            order.PaymentIntentId = intent.Id;
            ApplyState(order, intent, eventType: null);
            var released = await ReleaseIfEndedAsync(order, previousStatus);
            statusChanged = order.Status != previousStatus;
            await context.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            if (released.Count != 0)
            {
                await InvalidateProductCacheAsync();
                await PublishRestockedAsync(released);
            }
        }
        if (statusChanged)
        {
            await PublishOrderChangedAsync(order, sendNotifications: true);
        }
        if (order.Status == OrderStatus.Cancelled)
            throw new InvalidOperationException("This order cannot be paid.");

        if (string.IsNullOrWhiteSpace(intent.ClientSecret))
            throw new InvalidOperationException("Stripe did not return a client secret.");

        return new PaymentStartResult(intent.Id, intent.ClientSecret);
    }

    public async Task HandleVerifiedEventAsync(
        string eventId, string eventType, string paymentIntentId,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(eventId) || eventId.Length > 255)
            throw new InvalidOperationException("Invalid Stripe event ID.");

        // Fast path for genuine signed retries: do not depend on Stripe API
        // availability when this event has already been committed.
        if (await context.StripeProcessedEvents.AsNoTracking()
            .AnyAsync(e => e.Id == eventId, cancellationToken))
            return;

        var intent = await stripe.RetrieveAsync(paymentIntentId, cancellationToken);

        await using var transaction = await context.Database.BeginTransactionAsync(
            IsolationLevel.Serializable, cancellationToken);

        if (await context.StripeProcessedEvents
            .AsNoTracking()
            .AnyAsync(e => e.Id == eventId, cancellationToken))
            return;

        var order = await context.Orders
            .Include(o => o.SellerOrders)
            .SingleOrDefaultAsync(o => o.PaymentIntentId == intent.Id,
                cancellationToken);

        if (order is null && intent.OrderId is int metadataOrderId &&
            Guid.TryParseExact(intent.CheckoutId, "N", out var checkoutId))
        {
            // The old fallback used only a database-local order ID, which
            // can identify an unrelated order after a database reset. Never
            // attach unlinked legacy events without a checkout identity.
            order = await context.Orders
                .Include(o => o.SellerOrders)
                .SingleOrDefaultAsync(o => o.Id == metadataOrderId &&
                    o.CheckoutId == checkoutId, cancellationToken);
        }

        List<(int ProductId, string SellerId)> stockReleased = [];
        Order? changedOrder = null;
        // Foreign/mismatched provider events cannot succeed on retry. Record
        // their verified IDs and acknowledge, avoiding days of useless retries.
        if (order is null)
        {
            logger.LogError(
                "Ignoring verified Stripe event {EventId}: order {OrderId} was not found.",
                eventId, intent.OrderId);
        }
        else
        {
            string? rejection = null;
            try
            {
                VerifyOwnershipAndAmount(order, intent);
                if (order.PaymentIntentId is not null &&
                    !string.Equals(order.PaymentIntentId, intent.Id, StringComparison.Ordinal))
                    rejection = "Order already references a different PaymentIntent.";
            }
            catch (InvalidOperationException ex)
            {
                rejection = ex.Message;
            }

            if (rejection is not null)
            {
                logger.LogError(
                    "Ignoring verified Stripe event {EventId} for order {OrderId}: {Reason}",
                    eventId, order.Id, rejection);
            }
            else
            {
                order.PaymentIntentId ??= intent.Id;
                var previousStatus = order.Status;
                ApplyState(order, intent, eventType);
                stockReleased = await ReleaseIfEndedAsync(order, previousStatus);
                if (order.Status != previousStatus)
                {
                    changedOrder = order;
                }
            }
        }

        context.StripeProcessedEvents.Add(
            new StripeProcessedEvent { Id = eventId });

        try
        {
            await context.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateException ex) when (IsUniqueViolation(ex))
        {
            await transaction.RollbackAsync(cancellationToken);
            // Only acknowledge a collision if this exact Stripe event is stored.
            if (await context.StripeProcessedEvents.AsNoTracking()
                .AnyAsync(e => e.Id == eventId, cancellationToken))
                return;
            throw;
        }

        if (stockReleased.Count != 0)
        {
            await InvalidateProductCacheAsync();
            await PublishRestockedAsync(stockReleased);
        }
        if (changedOrder is not null)
        {
            await PublishOrderChangedAsync(changedOrder, sendNotifications: true);
        }
    }

    public async Task<PaymentRefundResult?> RefundAsync(
        int orderId, CancellationToken cancellationToken = default)
    {
        var order = await context.Orders.Include(o => o.SellerOrders)
            .SingleOrDefaultAsync(o => o.Id == orderId, cancellationToken);
        if (order is null) return null;

        if (order.Status == OrderStatus.Refunded)
            return new PaymentRefundResult("succeeded");

        if (order.Status != OrderStatus.Paid ||
            string.IsNullOrWhiteSpace(order.PaymentIntentId))
            throw new InvalidOperationException("Only paid orders may be refunded.");

        var intentBefore = await stripe.RetrieveAsync(
            order.PaymentIntentId, cancellationToken);
        VerifyOwnershipAndAmount(order, intentBefore);
        if (intentBefore.Status != "succeeded")
            throw new InvalidOperationException("Stripe has not confirmed this payment.");

        if (intentBefore.FullyRefunded)
        {
            await PersistFullRefundAsync(order.Id, cancellationToken);
            return new PaymentRefundResult("succeeded");
        }

        if (order.FullRefundAttemptStartedAtUtc is DateTime refundStarted)
        {
            if (DateTime.UtcNow - refundStarted >= SafeRetryWindow)
                throw new InvalidOperationException(
                    "Unresolved full refund is too old to retry safely. Reconcile it with Stripe first.");
        }
        else
        {
            // Save the attempt before the provider call, not inside the later
            // settlement transaction (which could roll back after Stripe wins).
            order.FullRefundAttemptStartedAtUtc = DateTime.UtcNow;
            await context.SaveChangesAsync(cancellationToken);
        }

        var refund = await stripe.RefundFullAsync(
            order.Id, order.PaymentIntentId,
            useLegacyKey: intentBefore.CheckoutId is null,
            cancellationToken: cancellationToken);
        if (refund.Status == "succeeded")
        {
            var verified = await stripe.RetrieveAsync(
                order.PaymentIntentId, cancellationToken);
            VerifyOwnershipAndAmount(order, verified);
            if (verified.FullyRefunded)
                await PersistFullRefundAsync(order.Id, cancellationToken);
        }
        return new PaymentRefundResult(refund.Status);
    }

    private async Task PersistFullRefundAsync(int orderId, CancellationToken cancellationToken)
    {
        // One serializable transaction makes stock restoration repeat-safe even
        // when a webhook and an admin refund race each other.
        await using var transaction = await context.Database.BeginTransactionAsync(
            IsolationLevel.Serializable, cancellationToken);
        context.ChangeTracker.Clear();
        var order = await context.Orders.Include(o => o.SellerOrders)
            .SingleAsync(o => o.Id == orderId, cancellationToken);
        var previousStatus = order.Status;
        if (previousStatus == OrderStatus.Refunded)
        {
            await transaction.CommitAsync(cancellationToken);
            return;
        }
        if (previousStatus != OrderStatus.Paid)
            throw new InvalidOperationException("Only paid orders may be refunded.");

        MarkRefunded(order);
        var released = await ReleaseIfEndedAsync(order, previousStatus);
        var statusChanged = order.Status != previousStatus;
        await context.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        if (released.Count != 0)
        {
            await InvalidateProductCacheAsync();
            await PublishRestockedAsync(released);
        }
        if (statusChanged)
        {
            await PublishOrderChangedAsync(order, sendNotifications: true);
        }
    }

    public async Task<ReconciliationResult> ReconcileAsync(
        int afterOrderId, CancellationToken cancellationToken = default)
    {
        // Rotate through all recent orders using the worker's cursor, rather
        // than repeatedly inspecting only the oldest 100 every interval.
        // Include Paid to reconcile refunds whose webhook was missed.
        var cutoff = DateTime.UtcNow.AddDays(-90);
        var ids = await context.Orders.AsNoTracking()
            .Where(o => o.PaymentIntentId != null &&
                o.Id > afterOrderId &&
                o.OrderDate >= cutoff &&
                (o.Status == OrderStatus.PendingPayment ||
                 o.Status == OrderStatus.PaymentFailed ||
                 o.Status == OrderStatus.Paid))
            .OrderBy(o => o.Id)
            .Select(o => o.Id)
            .Take(100)
            .ToListAsync(cancellationToken);

        if (ids.Count == 0)
            return new ReconciliationResult(0, 0); // Restart scan next pass.

        var reconciled = 0;
        foreach (var id in ids)
        {
            cancellationToken.ThrowIfCancellationRequested();
            try
            {
                var paymentIntentId = await context.Orders.AsNoTracking()
                    .Where(o => o.Id == id)
                    .Select(o => o.PaymentIntentId)
                    .SingleOrDefaultAsync(cancellationToken);
                if (string.IsNullOrWhiteSpace(paymentIntentId))
                    continue;

                // Perform the remote request outside the SQL transaction.
                var intent = await stripe.RetrieveAsync(
                    paymentIntentId, cancellationToken);

                // Reload state under a serializable transaction so a late
                // reconciliation cannot overwrite a concurrent webhook refund.
                await using var transaction = await context.Database.BeginTransactionAsync(
                    IsolationLevel.Serializable, cancellationToken);
                var order = await context.Orders
                    .Include(o => o.SellerOrders)
                    .SingleOrDefaultAsync(o => o.Id == id, cancellationToken);
                if (order is null || order.PaymentIntentId != intent.Id)
                    continue;

                VerifyOwnershipAndAmount(order, intent);
                var previousStatus = order.Status;
                var hadPendingFulfillment = order.SellerOrders.Any(
                    so => so.FulfillmentStatus == FulfillmentStatus.Pending);
                ApplyState(order, intent, eventType: null);
                var released = await ReleaseIfEndedAsync(order, previousStatus);
                var statusChanged = order.Status != previousStatus;
                var saleChanged = hadPendingFulfillment && order.SellerOrders.Any(
                    so => so.FulfillmentStatus == FulfillmentStatus.Processing);
                var changed = statusChanged || saleChanged;
                if (changed)
                {
                    await context.SaveChangesAsync(cancellationToken);
                    reconciled++;
                }
                await transaction.CommitAsync(cancellationToken);
                if (released.Count != 0)
                {
                    await InvalidateProductCacheAsync();
                    await PublishRestockedAsync(released);
                }
                if (changed)
                {
                    await PublishOrderChangedAsync(order, sendNotifications: statusChanged);
                }
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Stripe reconciliation failed for order {OrderId}", id);
                context.ChangeTracker.Clear();
            }
        }

        return new ReconciliationResult(reconciled, ids.Count < 100 ? 0 : ids[^1]);
    }


    private static readonly TimeSpan PaymentTimeLimit = TimeSpan.FromHours(1);

    private static bool HoldsStock(OrderStatus status) =>
        status is not (OrderStatus.Cancelled or OrderStatus.Refunded);

    private static void MarkRefunded(Order order)
    {
        order.Status = OrderStatus.Refunded;
        foreach (var seller in order.SellerOrders)
            if (seller.FulfillmentStatus is FulfillmentStatus.Pending or FulfillmentStatus.Processing)
                seller.FulfillmentStatus = FulfillmentStatus.Cancelled;
            else if (seller.FulfillmentStatus is FulfillmentStatus.Shipped or FulfillmentStatus.Delivered)
                seller.FulfillmentStatus = FulfillmentStatus.Refunded;
    }

    private async Task<List<(int ProductId, string SellerId)>> ReleaseIfEndedAsync(
        Order order, OrderStatus before)
    {
        if (!HoldsStock(before) || HoldsStock(order.Status)) return [];

        var items = await context.OrderItems.AsNoTracking()
            // Cancelled seller shares already had their stock returned by the seller refund.
            // Check persisted status (before SaveChanges) to avoid double-restocking them.
            .Where(i => i.SellerOrder.OrderId == order.Id && i.ProductId != null &&
                i.SellerOrder.FulfillmentStatus != FulfillmentStatus.Cancelled)
            .Select(i => new { i.ProductId, i.Quantity, i.SellerOrder.SellerId })
            .ToListAsync();

        foreach (var item in items)
            await unitOfWork.ReleaseStockAsync(item.ProductId!.Value, item.Quantity);
        return items.Select(i => (i.ProductId!.Value, i.SellerId)).Distinct().ToList();
    }

    // Realtime broadcasts are best effort after commits. A disconnected hub
    // must not make a verified Stripe webhook retry a committed transaction.
    private async Task PublishRestockedAsync(List<(int ProductId, string SellerId)> products)
    {
        foreach (var (productId, sellerId) in products)
        {
            try { await events.SendToAllAsync("ProductUpdated", new { id = productId, ownerId = sellerId }); }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Could not publish restocked product {ProductId}", productId);
            }
        }
    }

    private async Task PublishOrderChangedAsync(Order order, bool sendNotifications)
    {
        if (sendNotifications)
        {
            await SendOrderNotificationsAsync(order);
        }

        try
        {
            await events.SendToUserAsync(
                order.BuyerId,
                "OrderUpdated",
                new { id = order.Id });
        }
        catch (Exception error)
        {
            logger.LogWarning(
                error,
                "Could not publish updated order {OrderId}",
                order.Id);
        }

        if (order.Status is OrderStatus.Paid or OrderStatus.Refunded)
        {
            foreach (var sellerOrder in order.SellerOrders)
            {
                try
                {
                    await events.SendToUserAsync(
                        sellerOrder.SellerId,
                        "SaleUpdated",
                        new { id = sellerOrder.Id });
                }
                catch (Exception error)
                {
                    logger.LogWarning(
                        error,
                        "Could not publish updated sale {SellerOrderId} for order {OrderId}",
                        sellerOrder.Id,
                        order.Id);
                }
            }
        }

        try
        {
            await events.SendToGroupAsync(
                "Admins",
                "OrdersChanged",
                new { id = order.Id });
        }
        catch (Exception error)
        {
            logger.LogWarning(
                error,
                "Could not publish admin order change for order {OrderId}",
                order.Id);
        }
    }

    private async Task SendOrderNotificationsAsync(Order order)
    {
        var orderReference = $"#{order.Id}";
        NotificationType? buyerNotificationType = order.Status switch
        {
            OrderStatus.Paid => NotificationType.OrderPaid,
            OrderStatus.PaymentFailed => NotificationType.PaymentFailed,
            OrderStatus.Cancelled => NotificationType.OrderCancelled,
            OrderStatus.Refunded => NotificationType.OrderRefunded,
            _ => null
        };

        if (buyerNotificationType.HasValue)
        {
            try
            {
                await notifications.CreateNotificationAsync(
                    order.BuyerId,
                    buyerNotificationType.Value,
                    order.Id,
                    orderReference);
            }
            catch (Exception error)
            {
                logger.LogWarning(
                    error,
                    "Could not create {NotificationType} notification for order {OrderId}",
                    buyerNotificationType.Value,
                    order.Id);
            }
        }

        if (order.Status == OrderStatus.Paid)
        {
            foreach (var sellerOrder in order.SellerOrders)
            {
                try
                {
                    await notifications.CreateNotificationAsync(
                        sellerOrder.SellerId,
                        NotificationType.OrderReceived,
                        sellerOrder.Id,
                        orderReference);
                }
                catch (Exception error)
                {
                    logger.LogWarning(
                        error,
                        "Could not create OrderReceived notification for sale {SellerOrderId} of order {OrderId}",
                        sellerOrder.Id,
                        order.Id);
                }
            }
        }
    }

    private async Task InvalidateProductCacheAsync()
    {
        try { await cache.IncrementAsync("products:cache-version"); }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Could not invalidate stock cache after order settlement");
        }
    }

    public async Task<int> ExpireUnpaidAsync(CancellationToken cancellationToken = default)
    {
        var cutoff = DateTime.UtcNow - PaymentTimeLimit;
        var ids = await context.Orders.AsNoTracking()
            .Where(o => o.OrderDate < cutoff &&
                (o.Status == OrderStatus.PendingPayment ||
                 o.Status == OrderStatus.PaymentFailed))
            .OrderBy(o => o.Id)
            .Select(o => o.Id)
            .Take(100)
            .ToListAsync(cancellationToken);

        var expired = 0;
        foreach (var id in ids)
        {
            cancellationToken.ThrowIfCancellationRequested();
            try
            {
                // Provider calls are outside the database transaction.
                var pending = await context.Orders.AsNoTracking()
                    .Where(o => o.Id == id)
                    .Select(o => new { o.PaymentIntentId, o.Status })
                    .SingleOrDefaultAsync(cancellationToken);
                if (pending is null ||
                    pending.Status is not (OrderStatus.PendingPayment or OrderStatus.PaymentFailed))
                    continue;

                IntentState? intent = null;
                if (!string.IsNullOrWhiteSpace(pending.PaymentIntentId))
                {
                    intent = await stripe.RetrieveAsync(pending.PaymentIntentId, cancellationToken);
                    if (intent.Status is "succeeded" or "processing") continue;
                    if (intent.Status != "canceled")
                        intent = await stripe.CancelAsync(pending.PaymentIntentId, cancellationToken);
                }

                await using var transaction = await context.Database.BeginTransactionAsync(
                    IsolationLevel.Serializable, cancellationToken);
                var order = await context.Orders.Include(o => o.SellerOrders)
                    .SingleOrDefaultAsync(o => o.Id == id, cancellationToken);
                if (order is null || order.OrderDate >= cutoff ||
                    order.Status is not (OrderStatus.PendingPayment or OrderStatus.PaymentFailed) ||
                    order.PaymentIntentId != pending.PaymentIntentId)
                {
                    await transaction.CommitAsync(cancellationToken);
                    continue;
                }

                var previousStatus = order.Status;
                if (intent is null)
                    order.Status = OrderStatus.Cancelled;
                else
                {
                    VerifyOwnershipAndAmount(order, intent);
                    ApplyState(order, intent, null);
                }

                var released = await ReleaseIfEndedAsync(order, previousStatus);
                var statusChanged = order.Status != previousStatus;
                if (statusChanged)
                {
                    await context.SaveChangesAsync(cancellationToken);
                    expired++;
                }
                await transaction.CommitAsync(cancellationToken);
                if (released.Count != 0)
                {
                    await InvalidateProductCacheAsync();
                    await PublishRestockedAsync(released);
                }
                if (statusChanged)
                {
                    await PublishOrderChangedAsync(order, sendNotifications: true);
                }
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Failed to expire unpaid order {OrderId}", id);
                context.ChangeTracker.Clear();
            }
        }
        return expired;
    }

    private static long ValidateAmount(Order order)
    {
        if (!string.Equals(order.Currency, "USD", StringComparison.OrdinalIgnoreCase) ||
            order.Total <= 0m || order.Total > 99999999m ||
            order.DeliveryFee < 0m ||
            order.Total != order.Subtotal + order.DeliveryFee ||
            order.SellerOrders.Count == 0 ||
            order.SellerOrders.Any(so => string.IsNullOrWhiteSpace(so.SellerId) ||
                                         so.Subtotal < 0m) ||
            order.SellerOrders.Sum(so => so.Subtotal) != order.Subtotal)
            throw new InvalidOperationException("Order totals or seller split are invalid.");

        var minor = order.Total * 100m;
        if (minor != decimal.Truncate(minor))
            throw new InvalidOperationException("Order total has too many decimals.");
        return checked((long)minor);
    }

    private static void VerifyOwnershipAndAmount(Order order, IntentState intent)
    {
        // New Stripe requests contain checkout_id. Legacy intents may omit it,
        // but are trusted only when this exact intent ID was already stored in
        // our database before the migration.
        bool checkoutMatches = intent.CheckoutId is not null
            ? Guid.TryParseExact(intent.CheckoutId, "N", out var stripeCheckoutId) &&
              stripeCheckoutId == order.CheckoutId
            : string.Equals(order.PaymentIntentId, intent.Id, StringComparison.Ordinal);

        if (!checkoutMatches || intent.OrderId != order.Id ||
            intent.BuyerId != order.BuyerId ||
            !string.Equals(intent.Currency, order.Currency, StringComparison.OrdinalIgnoreCase) ||
            intent.AmountMinor != checked((long)(order.Total * 100m)))
            throw new InvalidOperationException("Stripe intent does not match this checkout and order.");
    }

    private static void ApplyState(Order order, IntentState intent, string? eventType)
    {
        // Full refund has precedence over any later/out-of-order payment event.
        if (intent.FullyRefunded && intent.Status == "succeeded")
        {
            // Even if the "succeeded" event was missed and the DB still says
            // PendingPayment, a verified full refund is the terminal state.
            MarkRefunded(order);
            return;
        }

        if (order.Status == OrderStatus.Refunded)
            return;

        if (intent.Status == "succeeded")
        {
            order.Status = OrderStatus.Paid;
            // Seller fulfillment begins only once the buyer's payment is confirmed.
            foreach (var sellerOrder in order.SellerOrders)
                if (sellerOrder.FulfillmentStatus == FulfillmentStatus.Pending)
                    sellerOrder.FulfillmentStatus = FulfillmentStatus.Processing;
            return;
        }

        // Do not downgrade a paid order on a delayed failure/cancellation event.
        if (order.Status == OrderStatus.Paid)
            return;

        if (intent.Status == "canceled")
            order.Status = OrderStatus.Cancelled;
        else if ((eventType == "payment_intent.payment_failed" ||
                  (eventType is null && intent.PaymentFailed)) &&
                 order.Status == OrderStatus.PendingPayment)
            order.Status = OrderStatus.PaymentFailed;
    }

    private static bool IsUniqueViolation(DbUpdateException ex) =>
        ex.InnerException is SqlException sql &&
        (sql.Number == 2601 || sql.Number == 2627);
}
