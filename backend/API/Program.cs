using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.DataProtection;
using System.Security.Cryptography.X509Certificates;
using Infrastructure.Data;
using Core.Interfaces;
using API.Middleware;
using Microsoft.EntityFrameworkCore;
using StackExchange.Redis;
using Infrastructure.Configuration;
using API.Extensions;
using API.HealthChecks;
using Core.Entities;
using Infrastructure.Services;
using API.Hubs;
using API.Services;
using API.Authentication;
using Core.Options;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Server.Kestrel.Core;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Options;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;

var builder = WebApplication.CreateBuilder(args);

builder.Configuration.AddGoogleOAuthSecrets();
builder.Configuration.AddStripeSecrets();

var certificate = X509Certificate2.CreateFromPemFile(
    "/run/secrets/dp_certificate",
    "/run/secrets/dp_private_key");

builder.Services.AddDataProtection()
    .ProtectKeysWithCertificate(certificate);

builder.Services.AddControllers();
builder.Services.AddOptions<ImageUploadOptions>()
    .BindConfiguration(ImageUploadOptions.SectionName)
    .Validate(options => options.MaxImageSizeBytes > 0,
        "ImageUpload:MaxImageSizeBytes must be positive.")
    .Validate(options => options.MaxRequestSizeBytes >= options.MaxImageSizeBytes,
        "ImageUpload:MaxRequestSizeBytes must be at least MaxImageSizeBytes.")
    .ValidateOnStart();
builder.Services.AddOptions<KestrelServerOptions>()
    .Configure<IOptions<ImageUploadOptions>>((server, upload) =>
        server.Limits.MaxRequestBodySize = upload.Value.MaxRequestSizeBytes);
builder.Services.AddOptions<FormOptions>()
    .Configure<IOptions<ImageUploadOptions>>((form, upload) =>
        form.MultipartBodyLengthLimit = upload.Value.MaxRequestSizeBytes);
builder.Services
    .AddAuthentication()
    .AddScheme<ApiKeyOptions, ApiKeyAuthenticationHandler>(
        ApiKeyAuthenticationHandler.SchemeName,
        options => options.HeaderName = "X-Api-Key");
builder.Services.AddApiRateLimiting(builder.Configuration);
builder.Services.AddTrustedProxyForwarding(builder.Configuration);

var databaseConnection = builder.Configuration.GetConnectionString("Default")
    ?? DatabaseConnection.FromSecretFile(
        builder.Configuration["DB_SERVER"],
        builder.Configuration["DB_NAME"],
        builder.Configuration["DB_USER"],
        builder.Configuration["DB_SA_PASSWORD_FILE"]);
var redisConnection = builder.Configuration["REDIS_CONNECTION"] ?? "redis:6379";

builder.Services.AddDbContext<StoreContext>(options => options.UseSqlServer(databaseConnection));

builder.Services.AddAuthorization();
builder.Services.AddIdentityApiEndpoints<AppUser>()
    .AddRoles<IdentityRole>()
    .AddEntityFrameworkStores<StoreContext>();
// Apply soft-deletion restrictions to Identity's built-in password login.
builder.Services.AddScoped<SignInManager<AppUser>, ActiveUserSignInManager>();
builder.Services.Configure<SecurityStampValidatorOptions>(options =>
{
    options.ValidationInterval = TimeSpan.Zero;
});
builder.Services.ConfigureApplicationCookie(options =>
{
    options.Events.OnValidatePrincipal = RoleCookieValidator.ValidatePrincipalAsync;
});

// Keep the API working until Google credentials are configured.
var googleId = builder.Configuration["Authentication:Google:ClientId"];
var googleSecret = builder.Configuration["Authentication:Google:ClientSecret"];
if (!string.IsNullOrWhiteSpace(googleId) &&
    !string.IsNullOrWhiteSpace(googleSecret))
{
    builder.Services.AddAuthentication().AddGoogle(options =>
    {
        options.ClientId = googleId;
        options.ClientSecret = googleSecret;
        options.SignInScheme = IdentityConstants.ExternalScheme;
        options.ClaimActions.MapJsonKey("google:email_verified", "email_verified");
    });
}

builder.Services.AddScoped(typeof(IGenericRepository<>), typeof(GenericRepository<>));
var imageStoragePath = Path.GetFullPath(builder.Configuration["ImageStorage:Path"] ?? "uploads",
    builder.Environment.ContentRootPath);
Directory.CreateDirectory(imageStoragePath);
builder.Services.AddSingleton<IImageService>(services => new ImageService(
    imageStoragePath,
    services.GetRequiredService<IOptions<ImageUploadOptions>>(),
    services.GetRequiredService<ILogger<ImageService>>()));
builder.Services.AddScoped<IProductService, ProductService>();
builder.Services.AddScoped<IProductImportExportService, ProductImportExportService>();
builder.Services.AddScoped<IAvatarService, AvatarService>();
builder.Services.AddScoped<INotificationService, NotificationService>();
builder.Services.AddCors();
builder.Services.AddSingleton<IConnectionMultiplexer>(_ =>
    ConnectionMultiplexer.Connect(redisConnection,  
    options => options.AbortOnConnectFail = false));
builder.Services.AddScoped<ICacheService, RedisCacheService>();
builder.Services.AddSingleton<TimeProvider>(TimeProvider.System);
builder.Services.AddOptions<BackupStatusOptions>()
    .BindConfiguration("BackupStatus")
    .Validate(options => options.MaxAgeHours > 0, "BackupStatus:MaxAgeHours must be positive.")
    .Validate(options => !string.IsNullOrWhiteSpace(options.StatusFilePath),
        "BackupStatus:StatusFilePath is required.")
    .ValidateOnStart();
builder.Services.AddHealthChecks()
    .AddDbContextCheck<StoreContext>("sqlserver", tags: ["readiness"])
    .AddCheck<RedisHealthCheck>("redis", tags: ["readiness"])
    .AddCheck<BackupFreshnessHealthCheck>("backups", tags: ["status"]);
builder.Services.AddSignalR();
builder.Services.AddOpenApi("SouqCraft");
builder.Services.AddScoped<IApiKeyService, ApiKeyService>();

builder.Services.AddScoped<ICartService, CartService>();
builder.Services.AddScoped<IOrderQueryService, OrderQueryService>();
builder.Services.AddScoped<ISellerSalesService, SellerSalesService>();
builder.Services.AddScoped<IOrderCheckoutService, OrderCheckoutService>();
builder.Services.AddScoped<IStripePaymentGateway, StripePaymentGateway>();
builder.Services.AddScoped<IOrderPaymentService, OrderPaymentService>();
builder.Services.AddHostedService<StripeReconciliationWorker>();
builder.Services.AddScoped<IUnitOfWork, UnitOfWork>();

builder.Services.AddScoped<IRealtimeEventSender, SignalRRealtimeEventSender>();

var app = builder.Build();

app.UseMiddleware<ExceptionMiddleware>();
app.UseForwardedHeaders();
// Health probes must run even when cookie validation cannot reach the database.
app.UseHealthChecks("/health", new HealthCheckOptions
{
    Predicate = registration => registration.Tags.Contains("readiness")
});
app.UseServiceStatus();
app.UseRouting();
// Prevent registration through Identity's built-in endpoint.
// All registration must go through AccountController.
app.Use(async (context, next) =>
{
    if (context.GetEndpoint() is RouteEndpoint { RoutePattern.RawText: "/api/register" })
    {
        context.Response.StatusCode = StatusCodes.Status404NotFound;
        return;
    }

    await next(context);
});

app.UseCors(options => options.AllowAnyHeader().AllowAnyMethod()
    .WithOrigins("http://localhost:4200", "https://localhost:4200")
    .WithOrigins("http://127.0.0.1:4200", "https://127.0.0.1:4200")
    .WithExposedHeaders("Retry-After").AllowCredentials());
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
// Reject existing cookies, Identity bearer tokens and API keys for deleted users.
app.UseMiddleware<DeletedUserSessionMiddleware>();
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(imageStoragePath),
    RequestPath = "/api/images",
    OnPrepareResponse = context => context.Context.Response.Headers["X-Content-Type-Options"] = "nosniff"
});

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.UseSwaggerUI(options =>
    {
        options.RoutePrefix = "swagger";
        options.SwaggerEndpoint("/openapi/SouqCraft.json", "SouqCraft API");
    });
}

app.MapControllers().RequireRateLimiting(RateLimitingExtensions.ApiPolicy);
app.MapHub<RealtimeHub>("/api/hubs/realtime")
    .RequireRateLimiting(RateLimitingExtensions.HubPolicy);
var identityGroup = app.MapGroup("/api");
identityGroup.RequireRateLimiting(RateLimitingExtensions.ApiPolicy);
identityGroup.MapIdentityApi<AppUser>();


try
{
    using var scope = app.Services.CreateScope();
    var store = scope.ServiceProvider.GetRequiredService<StoreContext>();
    await StoreContextSeed.SeedAsync(store);

    // Create roles before seeding the owner admin account.
    var roleManager = scope.ServiceProvider
    .GetRequiredService<RoleManager<IdentityRole>>();

    string[] roles = ["Admin", "User"];

    foreach (var roleName in roles)
    {
        if (await roleManager.RoleExistsAsync(roleName))
            continue;

        var result = await roleManager.CreateAsync(
            new IdentityRole(roleName));

        if (!result.Succeeded)
        {
            throw new InvalidOperationException(
                $"Failed to create role '{roleName}': " +
                string.Join(", ", result.Errors.Select(e => e.Description)));
        }
    }

    await AdminAccountSeeder.SeedAsync(scope.ServiceProvider, app.Configuration, app.Logger);

    var userManager = scope.ServiceProvider
        .GetRequiredService<UserManager<AppUser>>();
    var admins = await userManager.GetUsersInRoleAsync("Admin");
    var admin = admins.FirstOrDefault(user => !user.IsDeleted);

    if (admin is not null)
    {
        var updatedProducts = await StoreContextSeed.SetSeedProductsOwnerAsync(
            store,
            admin.Id
        );
        var imageService = scope.ServiceProvider
            .GetRequiredService<IImageService>();
        var updatedImages = await StoreContextSeed.StoreSeedImagesAsync(
            store,
            imageService,
            admin.Id
        );

        if (updatedProducts > 0 || updatedImages > 0)
        {
            var cache = scope.ServiceProvider
                .GetRequiredService<ICacheService>();
            await cache.ClearProductCacheAsync();
        }
    }
}
catch (Exception exception)
{
    app.Logger.LogCritical(exception, "Database and account initialization failed");
    throw;
}

app.Run();
