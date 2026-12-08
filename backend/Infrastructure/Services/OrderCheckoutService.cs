using Core.Entities;
using Core.Enums;
using Core.Interfaces;
using Core.Models;
using Infrastructure.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Infrastructure.Services;

// One checkout -> one Order -> one SellerOrder per distinct product owner.
// Product/price/seller details are loaded from SQL, never trusted from Redis/client.
public sealed class OrderCheckoutService(
    StoreContext context,
    ICartService carts,
    IUnitOfWork unitOfWork,
    ICacheService cache,
    IRealtimeEventSender events,
    INotificationService notifications,
    ILogger<OrderCheckoutService> logger) : IOrderCheckoutService
{
    public async Task<CheckoutResult> CreateAsync(
        string buyerId, Guid checkoutId, OrderAddress shippingAddress,
        CancellationToken cancellationToken = default)
    {
        if (checkoutId == Guid.Empty)
            return new CheckoutResult(null, "Invalid checkout ID.", CheckoutFailure.InvalidRequest);

        var existing = await FindAsync(buyerId, checkoutId, cancellationToken);
        if (existing is not null) return new CheckoutResult(existing, null);

        var cart = await carts.GetCartAsync(buyerId);
        if (cart is null || cart.Items is null || cart.Items.Count == 0)
            return new CheckoutResult(null, "Cart is empty.", CheckoutFailure.InvalidRequest);

        if (cart.Items.Count > 50 ||
            cart.Items.Any(x => x is null || x.ProductId <= 0 || x.Quantity < 1 || x.Quantity > 99) ||
            cart.Items.Select(x => x.ProductId).Distinct().Count() != cart.Items.Count)
            return new CheckoutResult(null, "Invalid cart items.", CheckoutFailure.InvalidRequest);

        var delivery = cart.DeliveryMethodId is int deliveryId
            ? await context.DeliveryMethods.AsNoTracking()
                .SingleOrDefaultAsync(x => x.Id == deliveryId, cancellationToken)
            : null;
        if (delivery is null || delivery.Price < 0)
            return new CheckoutResult(null, "Invalid delivery method.", CheckoutFailure.InvalidRequest);

        var productIds = cart.Items.Select(x => x.ProductId).ToList();
        var products = await context.Products.AsNoTracking()
            .Where(x => productIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, cancellationToken);

        var sellerIds = new HashSet<string>();
        foreach (var cartItem in cart.Items)
        {
            if (!products.TryGetValue(cartItem.ProductId, out var product) ||
                product.QuantityInStock < cartItem.Quantity ||
                product.Price < 0 ||
                string.IsNullOrWhiteSpace(product.OwnerId))
                return new CheckoutResult(null, "A product is unavailable, out of stock or missing a seller.", CheckoutFailure.Conflict);
            sellerIds.Add(product.OwnerId);
        }

        var sellers = await context.Users.AsNoTracking()
            .Where(u => sellerIds.Contains(u.Id) && !u.IsDeleted)
            .ToDictionaryAsync(u => u.Id, cancellationToken);

        if (sellers.Count != sellerIds.Count)
            return new CheckoutResult(null, "A product seller is unavailable.", CheckoutFailure.Conflict);

        var groups = cart.Items.GroupBy(item => products[item.ProductId].OwnerId!);
        var sellerOrders = new List<SellerOrder>();
        decimal subtotal = 0m;

        foreach (var group in groups)
        {
            var seller = sellers[group.Key];
            var items = new List<OrderItem>();
            decimal sellerSubtotal = 0m;
            foreach (var cartItem in group)
            {
                var product = products[cartItem.ProductId];
                items.Add(new OrderItem
                {
                    ProductId = product.Id,
                    ProductName = product.Name,
                    PictureUrl = product.Images.OrderBy(image => image.SortOrder)
                        .ThenBy(image => image.Id).FirstOrDefault()?.Url ?? string.Empty,
                    UnitPrice = product.Price,
                    Quantity = cartItem.Quantity
                });
                sellerSubtotal = checked(sellerSubtotal + product.Price * cartItem.Quantity);
            }

            var sellerName = string.Join(" ", new[] { seller.FirstName, seller.LastName }
                .Where(x => !string.IsNullOrWhiteSpace(x))).Trim();
            if (sellerName.Length == 0)
                sellerName = seller.UserName ?? seller.Id;
            if (sellerName.Length > 200)
                sellerName = sellerName[..200];

            sellerOrders.Add(new SellerOrder
            {
                SellerId = group.Key,
                SellerName = sellerName,
                Subtotal = sellerSubtotal,
                OrderItems = items
            });
            subtotal = checked(subtotal + sellerSubtotal);
        }

        // Stripe cannot create a payment for a zero/negative amount. Keep
        // checkout validation aligned with PaymentIntent creation constraints.
        var total = checked(subtotal + delivery.Price);
        if (total <= 0m || total > 99999999m ||
            total * 100m != decimal.Truncate(total * 100m))
            return new CheckoutResult(null, "Cart total is not payable.", CheckoutFailure.InvalidRequest);

        var order = new Order
        {
            BuyerId = buyerId,
            CheckoutId = checkoutId,
            PaymentKeyVersion = 2,
            ShippingAddress = shippingAddress,
            DeliveryMethodId = delivery.Id,
            Currency = "USD",
            Subtotal = subtotal,
            DeliveryFee = delivery.Price,
            Total = total,
            SellerOrders = sellerOrders
        };

        // Reserve stock atomically in the same SQL transaction as the order.
        // A unique (BuyerId, CheckoutId) constraint protects repeated checkout requests.
        await using (var transaction = await unitOfWork.BeginTransactionAsync(cancellationToken))
        {
            foreach (var cartItem in cart.Items.OrderBy(item => item.ProductId))
            {
                if (!await unitOfWork.ReserveStockAsync(cartItem.ProductId, cartItem.Quantity))
                {
                    await transaction.RollbackAsync(cancellationToken);
                    var winner = await FindAsync(buyerId, checkoutId, cancellationToken);
                    if (winner is not null) return new CheckoutResult(winner, null);
                    return new CheckoutResult(null, "A product is unavailable or out of stock.", CheckoutFailure.Conflict);
                }
            }

            context.Orders.Add(order);
            try
            {
                await context.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
            }
            catch (DbUpdateException e) when (IsUniqueViolation(e))
            {
                await transaction.RollbackAsync(cancellationToken);
                context.ChangeTracker.Clear();
                var winner = await FindAsync(buyerId, checkoutId, cancellationToken);
                if (winner is not null) return new CheckoutResult(winner, null);
                throw;
            }
        }

        // Product queries are cached. Best-effort invalidation follows the
        // committed stock reservation, not the other way around.
        try { await cache.IncrementAsync("products:cache-version"); }
        catch (Exception ex) { logger.LogWarning(ex, "Could not invalidate product stock cache"); }

        // Inventory is committed and cache invalidated. Notify all connected
        // clients to refresh only the product ids present in this checkout.
        foreach (var product in products.Values.OrderBy(p => p.Id))
            await events.SendToAllAsync("ProductUpdated",
                new { id = product.Id, ownerId = product.OwnerId }, CancellationToken.None);

        try
        {
            var orderedItems = cart.Items.Select(item => (item.ProductId, item.Quantity));
            var clearResult = await carts.RemoveOrderedItemsAsync(buyerId, orderedItems);
            if (clearResult.Status == CartStatus.Unavailable)
            {
                logger.LogWarning(
                    "Order {OrderId} saved but cart storage was unavailable during cleanup",
                    order.Id);
            }
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Order {OrderId} saved but cart cleanup failed", order.Id);
        }

        try
        {
            await notifications.CreateNotificationAsync(
                order.BuyerId,
                NotificationType.OrderPlaced,
                order.Id,
                $"#{order.Id}");
        }
        catch (Exception error)
        {
            logger.LogWarning(
                error,
                "Order {OrderId} saved but buyer notification failed",
                order.Id);
        }

        try
        {
            await events.SendToGroupAsync(
                "Admins",
                "OrdersChanged",
                new { id = order.Id },
                CancellationToken.None);
        }
        catch (Exception error)
        {
            logger.LogWarning(
                error,
                "Order {OrderId} saved but admin realtime event failed",
                order.Id);
        }

        return new CheckoutResult(order, null, Created: true);
    }

    private Task<Order?> FindAsync(
        string buyerId, Guid checkoutId, CancellationToken cancellationToken) =>
        context.Orders.AsNoTracking()
            .Where(o => o.BuyerId == buyerId && o.CheckoutId == checkoutId)
            .Include(o => o.SellerOrders)
                .ThenInclude(s => s.OrderItems)
            .AsSplitQuery()
            .SingleOrDefaultAsync(cancellationToken);

    private static bool IsUniqueViolation(DbUpdateException e) =>
        e.InnerException is SqlException sql && (sql.Number == 2601 || sql.Number == 2627);
}
