using CoreWMS.Api.Features.Billing.Entities;
using CoreWMS.Api.Features.Identity.Constants;
using CoreWMS.Api.Infrastructure.Data;
using CoreWMS.Api.Infrastructure.Security;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace CoreWMS.Api.Features.Billing.Cycles;

public record BillingItemDto(
    Guid Id,
    Guid BillingServiceId,
    string ServiceName,
    int ServiceType,
    bool IsDaily,
    DateTime ChargeDate,
    string? DocumentType,
    string? DocumentNumber,
    Guid? DocumentId,
    string Description,
    decimal QuantityTotal,
    decimal ServiceTotal,
    string? StatementDataJson,
    string? ManualNotes
);

public record BillingCycleDetailsDto(
    Guid Id,
    Guid CustomerId,
    string CustomerName,
    string ReferenceMonth,
    DateTime StartDate,
    DateTime EndDate,
    string Status,
    decimal TotalAmount,
    List<BillingItemDto> Items
);

public record GetBillingCycleDetailsQuery(Guid Id) : IRequest<IResult>;

public class GetBillingCycleDetailsHandler : IRequestHandler<GetBillingCycleDetailsQuery, IResult>
{
    private readonly ApplicationDbContext _db;
    private readonly ITenantProvider _tenant;

    public GetBillingCycleDetailsHandler(ApplicationDbContext db, ITenantProvider tenant)
    {
        _db = db;
        _tenant = tenant;
    }

    public async Task<IResult> Handle(GetBillingCycleDetailsQuery request, CancellationToken ct)
    {
        var companyId = _tenant.GetCompanyId();
        var query = _db.BillingCycles.AsNoTracking()
            .Include(c => c.Customer)
            .Include(c => c.Items)
                .ThenInclude(i => i.BillingService)
            .Where(c => c.Id == request.Id && c.CompanyId == companyId);

        if (_tenant.IsPartnerUser())
        {
            var allowedIds = _tenant.GetAllowedCustomerIds();
            query = query.Where(c => allowedIds.Contains(c.CustomerId));
        }

        var cycle = await query.FirstOrDefaultAsync(ct);
        if (cycle == null) return Results.NotFound(new { Message = "Ciclo de faturamento não encontrado." });

        var dto = new BillingCycleDetailsDto(
            cycle.Id,
            cycle.CustomerId,
            cycle.Customer.CorporateName,
            cycle.ReferenceMonth,
            cycle.StartDate,
            cycle.EndDate,
            cycle.Status.ToString(),
            cycle.TotalAmount,
            cycle.Items.OrderByDescending(i => i.ChargeDate).ThenBy(i => i.Description).Select(i =>
            {
                var serviceType = i.BillingService?.Type ?? BillingServiceType.Manual_Entry;
                var isManual = string.Equals(i.DocumentType, "Manual", StringComparison.OrdinalIgnoreCase);
                var isDaily = !isManual && serviceType == BillingServiceType.Automatic_Daily;

                return new BillingItemDto(
                    i.Id,
                    i.BillingServiceId,
                    i.BillingService?.Name ?? i.Description,
                    (int)serviceType,
                    isDaily,
                    i.ChargeDate,
                    i.DocumentType,
                    i.DocumentNumber,
                    i.DocumentId,
                    i.Description,
                    i.QuantityTotal,
                    i.ServiceTotal,
                    i.StatementDataJson,
                    i.ManualNotes
                );
            }).ToList()
        );

        return Results.Ok(dto);
    }
}

public static class GetBillingCycleDetailsEndpoints
{
    public static void MapGetBillingCycleDetailsEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/billing/cycles/{id:guid}", async (Guid id, IMediator mediator) =>
            await mediator.Send(new GetBillingCycleDetailsQuery(id)))
            .WithTags("Billing")
            .RequireAuthorization()
            .RequirePermission(Permissions.Billing.View);
    }
}