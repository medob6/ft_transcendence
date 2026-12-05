using System.Security.Claims;
using API.Authentication;
using API.DTOs;
using API.Extensions;
using API.RequestHelpers;
using API.Services;
using Core.Entities;
using Core.Specifications;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace API.Controllers;

[ApiController]
[Route("api/integrations/products")]
[Authorize(AuthenticationSchemes = ApiKeyAuthenticationHandler.SchemeName)]
public class IntegrationProductsController(
    IProductService productService,
    IProductImportExportService importExportService) : ControllerBase
{
    private string? GetUserId()
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return string.IsNullOrWhiteSpace(userId) ? null : userId;
    }

    [HttpGet]
    public async Task<ActionResult<Pagination<Product>>> GetProducts(
        [FromQuery] ProductSpecParams productParams, CancellationToken cancellationToken) =>
        Ok(await productService.GetProductsAsync(productParams, cancellationToken));

    [HttpGet("{id:int}")]
    public async Task<ActionResult<Product>> GetProduct(int id, CancellationToken cancellationToken) =>
        Ok(await productService.GetProductAsync(id, cancellationToken));

    [HttpPost]
    [Consumes("multipart/form-data")]
    public async Task<ActionResult<Product>> CreateProduct(
        [FromForm] CreateProductDto request, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        if (userId is null)
            return Unauthorized();

        var product = await productService.CreateAsync(
            request.ToInput(), userId, cancellationToken);
        return CreatedAtAction(nameof(GetProduct), new { id = product.Id }, product);
    }

    [HttpPut("{id:int}")]
    [Consumes("multipart/form-data")]
    public async Task<ActionResult<Product>> UpdateProduct(
        int id, [FromForm] UpdateProductDto request, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        if (userId is null)
            return Unauthorized();

        var product = await productService.UpdateAsync(
            id, request.ToInput(), userId, cancellationToken);
        return Ok(product);
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteProduct(int id, CancellationToken cancellationToken)
    {
        var userId = GetUserId();
        if (userId is null)
            return Unauthorized();

        await productService.DeleteAsync(id, userId, cancellationToken);
        return NoContent();
    }

    [HttpGet("export")]
    public async Task<IActionResult> ExportProducts(
        [FromQuery] string format = "csv",
        CancellationToken cancellationToken = default)
    {
        var userId = GetUserId();
        if (userId is null)
            return Unauthorized();

        var zipStream = await importExportService.ExportAsync(
            userId,
            format,
            cancellationToken);

        return File(
            zipStream,
            "application/zip",
            "products-export.zip");
    }

    [HttpPost("import")]
    [Consumes("multipart/form-data")]
    // Allow multipart headers in addition to the 100 MiB ZIP file.
    [RequestSizeLimit(101 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 100 * 1024 * 1024)]
    public async Task<IActionResult> ImportProducts(
        [FromForm] ProductImportFileDto request,
        CancellationToken cancellationToken)
    {
        if (request.File == null || request.File.Length == 0)
            return BadRequest("A ZIP file is required.");

        if (!request.File.FileName.EndsWith(".zip", StringComparison.OrdinalIgnoreCase))
            return BadRequest("Only ZIP files are accepted.");

        var userId = GetUserId();
        if (userId is null)
            return Unauthorized();

        await using var stream = request.File.OpenReadStream();
        var importedCount = await importExportService.ImportAsync(
            stream,
            userId,
            cancellationToken);

        return Ok(new
        {
            message = "Products imported successfully.",
            importedCount
        });
    }

    [HttpGet("brands")]
    public async Task<ActionResult<IReadOnlyList<string>>> GetBrands(CancellationToken cancellationToken) =>
        Ok(await productService.GetBrandsAsync(cancellationToken));

    [HttpGet("types")]
    public async Task<ActionResult<IReadOnlyList<string>>> GetTypes(CancellationToken cancellationToken) =>
        Ok(await productService.GetTypesAsync(cancellationToken));
}
