using System.Data;
using Core.Entities;
using Core.Enums;
using Core.Interfaces;
using Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace Infrastructure.Services;

// All state transitions are serialized on the parent Order row so shipping,
// cancellation, and other sellers' refunds cannot race with each other.
public sealed class SellerSalesService(
    StoreContext context,
    IStripePaymentGateway stripe,
    IUnitOfWork unitOfWork,
    ICacheService cache,
    IRealtimeEventSender events,
    INotificationService notifications,
    IConfiguration configuration,
    ILogger<SellerSalesService> logger) : ISellerSalesService
{
    private static SellerSaleChangeResult NotFound() =>
        new(SellerSaleChangeStatus.NotFound);

    private static SellerSaleChangeResult Invalid(string message) =>
        new(SellerSaleChangeStatus.InvalidState, message);

    private static SellerSaleChangeResult Updated() =>
        new(SellerSaleChangeStatus.Updated);

    public Task<SellerSaleChangeResult> ShipAsync(
        int sellerOrderId, string sellerId, CancellationToken cancellationToken = default) =>
        MoveAsync(sellerOrderId, sellerId,
            FulfillmentStatus.Processing, FulfillmentStatus.Shipped,
            "Only a sale that is being prepared can be shipped.", cancellationToken);

    public Task<SellerSaleChangeResult> DeliverAsync(
        int sellerOrderId, string sellerId, CancellationToken cancellationToken = default) =>
        MoveAsync(sellerOrderId, sellerId,
            FulfillmentStatus.Shipped, FulfillmentStatus.Delivered,
            "Only a shipped sale can be marked as delivered.", cancellationToken);

    private async Task<SellerSaleChangeResult> MoveAsync(
        int sellerOrderId, string sellerId,
        FulfillmentStatus required, FulfillmentStatus next,
        string failure, CancellationToken cancellationToken)
    {
        var orderId = await FindOwnedOrderIdAsync(sellerOrderId, sellerId, cancellationToken);
        if (orderId is null) return NotFound();

        await using var transaction = await context.Database.BeginTransactionAsync(
            IsolationLevel.Serializable, cancellationToken);
        await LockOrderAsync(orderId.Value, cancellationToken);

        var sale = await context.SellerOrders
            .Include(s => s.Order)
            .SingleOrDefaultAsync(s => s.Id == sellerOrderId && s.SellerId == sellerId,
                cancellationToken);

        if (sale is null) return NotFound();
        if (sale.Order.Status != OrderStatus.Paid)
            return Invalid("Only paid sales can be fulfilled.");
        if (sale.FulfillmentStatus != required)
            return Invalid(failure);

        sale.FulfillmentStatus = next;
        var now = DateTime.UtcNow;
        if (next == FulfillmentStatus.Shipped)
            sale.ShippedAt = now;
        else
            sale.DeliveredAt = now;

        await context.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        NotificationType? notificationType = next switch
        {
            FulfillmentStatus.Shipped => NotificationType.OrderShipped,
            FulfillmentStatus.Delivered => NotificationType.OrderDelivered,
            _ => null
        };
        if (notificationType.HasValue)
        {
            await NotifyBuyerAsync(
                sale.Order.BuyerId,
                notificationType.Value,
                sale.OrderId);
        }

        await NotifyOrderAsync(
            sale.Order.BuyerId,
            sale.OrderId,
            sellerId,
            sellerOrderId);
        return Updated();
    }

    public async Task<SellerSaleChangeResult> CancelAsync(
        int sellerOrderId, string sellerId, CancellationToken cancellationToken = default)
    {
        var orderId = await FindOwnedOrderIdAsync(sellerOrderId, sellerId, cancellationToken);
        if (orderId is null) return NotFound();

        // Commit the start marker BEFORE Stripe can create the refund. It must
        // survive a later SQL rollback. This conditional update is repeat-safe.
        if (!string.IsNullOrWhiteSpace(configuration["Stripe:SecretKey"]))
        {
            var startedAt = DateTime.UtcNow;
            await context.SellerOrders
                .Where(s => s.Id == sellerOrderId && s.SellerId == sellerId &&
                    (s.FulfillmentStatus == FulfillmentStatus.Pending ||
                     s.FulfillmentStatus == FulfillmentStatus.Processing) &&
                    s.Order.Status == OrderStatus.Paid &&
                    s.Order.PaymentIntentId != null &&
                    s.RefundAttemptStartedAtUtc == null)
                .ExecuteUpdateAsync(setters => setters.SetProperty(
                    s => s.RefundAttemptStartedAtUtc, startedAt), cancellationToken);
        }

        var releasedProducts = new List<int>();
        string? changedBuyerId = null;
        var orderRefunded = false;

        await using (var transaction = await context.Database.BeginTransactionAsync(
            IsolationLevel.Serializable, cancellationToken))
        {
            await LockOrderAsync(orderId.Value, cancellationToken);
            var sale = await context.SellerOrders
                .Include(s => s.Order).ThenInclude(o => o.SellerOrders)
                .Include(s => s.OrderItems)
                .AsSplitQuery()
                .SingleOrDefaultAsync(s => s.Id == sellerOrderId && s.SellerId == sellerId,
                    cancellationToken);

            if (sale is null) return NotFound();

            // Idempotent retry: if the Stripe refund succeeded and SQL committed,
            // do not issue another refund or return the stock again.
            if (sale.FulfillmentStatus == FulfillmentStatus.Cancelled)
                return Updated();

            if (sale.FulfillmentStatus is not
                (FulfillmentStatus.Pending or FulfillmentStatus.Processing))
                return Invalid("A shipped or delivered sale cannot be cancelled.");

            var order = sale.Order;
            if (order.Status != OrderStatus.Paid ||
                string.IsNullOrWhiteSpace(order.PaymentIntentId))
                return Invalid("Only confirmed paid sales can be cancelled and refunded.");

            if (!string.Equals(order.Currency, "USD", StringComparison.OrdinalIgnoreCase) ||
                order.Total <= 0 ||
                order.Total * 100m != decimal.Truncate(order.Total * 100m) ||
                sale.Subtotal < 0 ||
                sale.Subtotal * 100m != decimal.Truncate(sale.Subtotal * 100m))
                return Invalid("The sale amount is not valid for a refund.");

            if (string.IsNullOrWhiteSpace(configuration["Stripe:SecretKey"]))
                return new SellerSaleChangeResult(
                    SellerSaleChangeStatus.ProviderUnavailable,
                    "Payments are temporarily unavailable.");

            var intent = await stripe.RetrieveAsync(order.PaymentIntentId, cancellationToken);
            if (intent.Status != "succeeded" || intent.FullyRefunded ||
                intent.OrderId != order.Id || intent.BuyerId != order.BuyerId ||
                !string.Equals(intent.Currency, order.Currency, StringComparison.OrdinalIgnoreCase) ||
                intent.AmountMinor != checked((long)(order.Total * 100m)))
                return Invalid("Stripe has not confirmed a matching, refundable payment.");

            if (sale.RefundAttemptStartedAtUtc is not DateTime refundStarted ||
                DateTime.UtcNow - refundStarted >= TimeSpan.FromHours(23))
                return Invalid("Unresolved seller refund cannot be retried safely. Reconcile it with Stripe first.");

            var amountMinor = checked((long)(sale.Subtotal * 100m));
            if (amountMinor > 0)
            {
                // Stripe's idempotency key is tied to this SellerOrder, not to
                // this HTTP request. Retrying after a failed SQL commit is safe.
                var refund = await stripe.RefundSellerShareAsync(
                    order.Id, sale.Id, order.PaymentIntentId, amountMinor,
                    useLegacyKey: intent.CheckoutId is null,
                    cancellationToken: cancellationToken);
                if (refund.Status != "succeeded")
                    return new SellerSaleChangeResult(
                        SellerSaleChangeStatus.RefundNotConfirmed,
                        "The seller-share refund is not confirmed yet; retry later.");
            }

            sale.FulfillmentStatus = FulfillmentStatus.Cancelled;
            foreach (var item in sale.OrderItems
                .Where(item => item.ProductId.HasValue)
                .OrderBy(item => item.ProductId))
            {
                await unitOfWork.ReleaseStockAsync(item.ProductId!.Value, item.Quantity);
                releasedProducts.Add(item.ProductId.Value);
            }

            // The delivery fee is separate from seller subtotals. A fully
            // cancelled aggregate is terminal even if its fee wasn't refunded.
            if (order.SellerOrders.All(s => s.FulfillmentStatus == FulfillmentStatus.Cancelled))
                order.Status = OrderStatus.Refunded;

            await context.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            changedBuyerId = order.BuyerId;
            orderRefunded = order.Status == OrderStatus.Refunded;
        }

        try { await cache.IncrementAsync("products:cache-version"); }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Could not invalidate product stock cache after sale {SellerOrderId} cancellation",
                sellerOrderId);
        }

        foreach (var productId in releasedProducts.Distinct())
            await NotifyStockAsync(productId, sellerId);
        if (changedBuyerId is not null)
        {
            var cancelNotificationType = orderRefunded
                ? NotificationType.OrderRefunded
                : NotificationType.OrderCancelled;
            await NotifyBuyerAsync(
                changedBuyerId,
                cancelNotificationType,
                orderId.Value);
            await NotifyOrderAsync(
                changedBuyerId,
                orderId.Value,
                sellerId,
                sellerOrderId);
        }

        return Updated();
    }

    private async Task NotifyStockAsync(int productId, string sellerId)
    {
        try { await events.SendToAllAsync("ProductUpdated", new { id = productId, ownerId = sellerId }); }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Could not publish restocked product {ProductId}", productId);
        }
    }

    private async Task NotifyBuyerAsync(
        string buyerId,
        NotificationType notificationType,
        int orderId)
    {
        try
        {
            await notifications.CreateNotificationAsync(
                buyerId,
                notificationType,
                orderId,
                $"#{orderId}");
        }
        catch (Exception error)
        {
            logger.LogWarning(
                error,
                "Could not create {NotificationType} notification for order {OrderId}",
                notificationType,
                orderId);
        }
    }

    private async Task NotifyOrderAsync(
        string buyerId,
        int orderId,
        string sellerId,
        int sellerOrderId)
    {
        try
        {
            await events.SendToUserAsync(
                buyerId,
                "OrderUpdated",
                new { id = orderId });
        }
        catch (Exception error)
        {
            logger.LogWarning(
                error,
                "Could not publish changed order {OrderId}",
                orderId);
        }

        try
        {
            await events.SendToUserAsync(
                sellerId,
                "SaleUpdated",
                new { id = sellerOrderId });
        }
        catch (Exception error)
        {
            logger.LogWarning(
                error,
                "Could not publish changed sale {SellerOrderId} for order {OrderId}",
                sellerOrderId,
                orderId);
        }

        try
        {
            await events.SendToGroupAsync(
                "Admins",
                "OrdersChanged",
                new { id = orderId });
        }
        catch (Exception error)
        {
            logger.LogWarning(
                error,
                "Could not publish admin order change for order {OrderId}",
                orderId);
        }
    }

    private Task<int?> FindOwnedOrderIdAsync(
        int sellerOrderId, string sellerId, CancellationToken cancellationToken) =>
        context.SellerOrders.AsNoTracking()
            .Where(s => s.Id == sellerOrderId && s.SellerId == sellerId)
            .Select(s => (int?)s.OrderId)
            .SingleOrDefaultAsync(cancellationToken);

    private Task<int> LockOrderAsync(int orderId, CancellationToken cancellationToken) =>
        // Acquire an exclusive SQL Server row lock before checking the current
        // state. All seller transitions take this same lock, including refunds.
        context.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE [Orders] SET [Status] = [Status] WHERE [Id] = {orderId};",
            cancellationToken);
}
