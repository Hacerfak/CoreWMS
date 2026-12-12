using CoreWMS.Api.Features.Identity.Constants;
using CoreWMS.Api.Features.Inventory.Enums;
using CoreWMS.Api.Features.Quality.Entities;
using CoreWMS.Api.Infrastructure.Data;
using CoreWMS.Api.Infrastructure.Security;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace CoreWMS.Api.Features.Quality.Queries;

public record QualityEventImageDetailDto(
    Guid Id,
    string FileName,
    string FilePath,
    long FileSizeBytes,
    DateTime CreatedAt
);

public record QualityEventDetailDto(
    Guid Id,
    Guid HandlingUnitId,
    string Lpn,
    string HuStatus,
    string QualityStatus,
    decimal CurrentQuantity,
    string Unit,
    string ProductSku,
    string ProductDescription,
    Guid CustomerId,
    string CustomerName,
    string? Batch,
    DateTime? ExpirationDate,
    Guid? OriginalLocationId,
    string? OriginalLocationPath,
    Guid? CurrentLocationId,
    string? CurrentLocationPath,
    Guid HoldReasonId,
    string HoldReasonCode,
    string HoldReasonDescription,
    string HoldNotes,
    Guid? HeldByUserId,
    string? HeldByUserName,
    Guid? ReleaseReasonId,
    string? ReleaseReasonCode,
    string? ReleaseReasonDescription,
    string? ReleaseNotes,
    Guid? ReleasedByUserId,
    string? ReleasedByUserName,
    bool IsResolved,
    DateTime CreatedAt,
    DateTime? ResolvedAt,
    List<QualityEventImageDetailDto> Images
);

public record QualityEventsPagedResponse(
    List<QualityEventDetailDto> Items,
    int TotalCount,
    int OpenEventsCount,
    int ResolvedEventsCount,
    int QuarantineHusCount,
    int DamagedHusCount,
    int AvailableHusCount
);

public record QualityStockHuDto(
    Guid Id,
    string Lpn,
    string Status,
    string QualityStatus,
    decimal CurrentQuantity,
    string Unit,
    string ProductSku,
    string ProductDescription,
    Guid CustomerId,
    string CustomerName,
    string? Batch,
    string? LocationPath,
    Guid? ActiveHoldReasonId,
    string? ActiveHoldReasonCode,
    string? ActiveHoldReasonDescription,
    string? ActiveHeldByUserName
);

public record QualityStockPagedResponse(
    List<QualityStockHuDto> Items,
    int TotalCount
);

public record ListQualityEventsQuery(
    Guid? CustomerId,
    Guid? HandlingUnitId,
    Guid? ReasonId,
    bool? IsResolved,
    string? Search,
    DateTime? StartDate,
    DateTime? EndDate,
    int Page = 1,
    int PageSize = 20
) : IRequest<IResult>;

public record ListQualityStockQuery(
    string? Search,
    Guid? CustomerId,
    string? StatusFilter,
    Guid? ReasonId,
    int Page = 1,
    int PageSize = 20
) : IRequest<IResult>;

public record GetHandlingUnitQualityHistoryQuery(Guid HandlingUnitId) : IRequest<IResult>;

public class ListQualityEventsHandler :
    IRequestHandler<ListQualityEventsQuery, IResult>,
    IRequestHandler<ListQualityStockQuery, IResult>,
    IRequestHandler<GetHandlingUnitQualityHistoryQuery, IResult>
{
    private sealed record ActiveHoldReasonInfo(
        Guid ReasonId,
        string Code,
        string Description,
        string? HeldByUserName);

    private static readonly TimeZoneInfo BrasiliaTimeZone = GetBrasiliaTimeZone();

    private readonly ApplicationDbContext _db;
    private readonly ITenantProvider _tenant;

    public ListQualityEventsHandler(ApplicationDbContext db, ITenantProvider tenant)
    {
        _db = db;
        _tenant = tenant;
    }

    public async Task<IResult> Handle(ListQualityStockQuery request, CancellationToken ct)
    {
        var companyId = _tenant.GetCompanyId();
        var page = Math.Max(1, request.Page);
        var pageSize = Math.Clamp(request.PageSize, 1, 200);

        var huQuery = _db.HandlingUnits
            .AsNoTracking()
            .Include(h => h.Product)
            .Include(h => h.Customer)
            .Include(h => h.CurrentLocation)
            .Where(h => h.CompanyId == companyId && h.CurrentQuantity > 0);

        if (_tenant.IsPartnerUser())
        {
            var allowedIds = _tenant.GetAllowedCustomerIds();
            huQuery = huQuery.Where(h => allowedIds.Contains(h.CustomerId));
        }

        if (request.CustomerId.HasValue)
        {
            huQuery = huQuery.Where(h => h.CustomerId == request.CustomerId.Value);
        }

        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim().ToUpper();
            huQuery = huQuery.Where(h =>
                h.Lpn.ToUpper().Contains(term) ||
                h.Product.Sku.ToUpper().Contains(term) ||
                h.Product.Description.ToUpper().Contains(term) ||
                (h.Batch != null && h.Batch.ToUpper().Contains(term))
            );
        }

        var statusFilter = (request.StatusFilter ?? "ALL").Trim();
        if (string.Equals(statusFilter, "BLOCKED_ONLY", StringComparison.OrdinalIgnoreCase))
        {
            huQuery = huQuery.Where(h => h.QualityStatus != QualityStatus.Available);
        }
        else if (!string.Equals(statusFilter, "ALL", StringComparison.OrdinalIgnoreCase) &&
                 Enum.TryParse<QualityStatus>(statusFilter, ignoreCase: true, out var parsedQualityStatus))
        {
            huQuery = huQuery.Where(h => h.QualityStatus == parsedQualityStatus);
        }

        if (request.ReasonId.HasValue)
        {
            var targetReasonId = request.ReasonId.Value;
            huQuery = huQuery.Where(h =>
                h.QualityStatus != QualityStatus.Available &&
                _db.QualityEvents.Any(q =>
                    q.CompanyId == companyId &&
                    q.HandlingUnitId == h.Id &&
                    !q.IsResolved &&
                    q.HoldReasonId == targetReasonId));
        }

        var totalCount = await huQuery.CountAsync(ct);

        var pagedHus = await huQuery
            .OrderByDescending(h => h.QualityStatus != QualityStatus.Available)
            .ThenByDescending(h => h.CreatedAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);

        var pageHuIds = pagedHus.Select(h => h.Id).ToList();

        var activeEventsByHu = new Dictionary<Guid, ActiveHoldReasonInfo>();
        if (pageHuIds.Count > 0)
        {
            var rawActiveEvents = await _db.QualityEvents
                .AsNoTracking()
                .Include(q => q.HoldReason)
                .Include(q => q.HeldByUser)
                .Where(q => q.CompanyId == companyId && !q.IsResolved && pageHuIds.Contains(q.HandlingUnitId))
                .OrderByDescending(q => q.CreatedAt)
                .Select(q => new
                {
                    q.HandlingUnitId,
                    q.HoldReasonId,
                    q.HoldReason.Code,
                    q.HoldReason.Description,
                    HeldByName = q.HeldByUserName ?? (q.HeldByUser != null ? q.HeldByUser.Name : null)
                })
                .ToListAsync(ct);

            activeEventsByHu = rawActiveEvents
                .GroupBy(x => x.HandlingUnitId)
                .ToDictionary(
                    g => g.Key,
                    g =>
                    {
                        var first = g.First();
                        return new ActiveHoldReasonInfo(
                            first.HoldReasonId,
                            first.Code,
                            first.Description,
                            first.HeldByName);
                    });
        }

        var items = pagedHus.Select(h =>
        {
            ActiveHoldReasonInfo? activeReason = null;
            if (h.QualityStatus != QualityStatus.Available &&
                activeEventsByHu.TryGetValue(h.Id, out var foundReason))
            {
                activeReason = foundReason;
            }

            return new QualityStockHuDto(
                h.Id,
                h.Lpn,
                h.Status.ToString(),
                h.QualityStatus.ToString(),
                h.CurrentQuantity,
                h.Product.BaseUnit ?? "UN",
                h.Product.Sku,
                h.Product.Description,
                h.CustomerId,
                h.Customer.CorporateName,
                h.Batch,
                h.CurrentLocation?.FullPath,
                activeReason?.ReasonId,
                activeReason?.Code,
                activeReason?.Description,
                activeReason?.HeldByUserName
            );
        }).ToList();

        return Results.Ok(new QualityStockPagedResponse(items, totalCount));
    }

    public async Task<IResult> Handle(ListQualityEventsQuery request, CancellationToken ct)
    {
        var companyId = _tenant.GetCompanyId();
        var page = Math.Max(1, request.Page);
        var pageSize = Math.Clamp(request.PageSize, 1, 200);

        var baseQuery = _db.QualityEvents
            .AsNoTracking()
            .Include(q => q.HandlingUnit)
                .ThenInclude(h => h.Product)
            .Include(q => q.HandlingUnit)
                .ThenInclude(h => h.Customer)
            .Include(q => q.HandlingUnit)
                .ThenInclude(h => h.CurrentLocation)
            .Include(q => q.OriginalLocation)
            .Include(q => q.HoldReason)
            .Include(q => q.ReleaseReason)
            .Include(q => q.HeldByUser)
            .Include(q => q.ReleasedByUser)
            .Include(q => q.Images)
            .Where(q => q.CompanyId == companyId);

        if (_tenant.IsPartnerUser())
        {
            var allowedIds = _tenant.GetAllowedCustomerIds();
            baseQuery = baseQuery.Where(q => allowedIds.Contains(q.HandlingUnit.CustomerId));
        }

        if (request.CustomerId.HasValue)
            baseQuery = baseQuery.Where(q => q.HandlingUnit.CustomerId == request.CustomerId.Value);

        if (request.HandlingUnitId.HasValue)
            baseQuery = baseQuery.Where(q => q.HandlingUnitId == request.HandlingUnitId.Value);

        if (request.ReasonId.HasValue)
            baseQuery = baseQuery.Where(q => q.HoldReasonId == request.ReasonId.Value);

        if (request.IsResolved.HasValue)
            baseQuery = baseQuery.Where(q => q.IsResolved == request.IsResolved.Value);

        if (request.StartDate.HasValue)
        {
            var d = request.StartDate.Value;
            var startLocal = new DateTime(d.Year, d.Month, d.Day, 0, 0, 0, DateTimeKind.Unspecified);
            var startUtc = TimeZoneInfo.ConvertTimeToUtc(startLocal, BrasiliaTimeZone);
            baseQuery = baseQuery.Where(q => q.CreatedAt >= startUtc);
        }

        if (request.EndDate.HasValue)
        {
            var d = request.EndDate.Value;
            var nextDayLocal = new DateTime(d.Year, d.Month, d.Day, 0, 0, 0, DateTimeKind.Unspecified).AddDays(1);
            var endUtc = TimeZoneInfo.ConvertTimeToUtc(nextDayLocal, BrasiliaTimeZone).AddTicks(-1);
            baseQuery = baseQuery.Where(q => q.CreatedAt <= endUtc);
        }

        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim().ToUpper();
            baseQuery = baseQuery.Where(q =>
                q.HandlingUnit.Lpn.ToUpper().Contains(term) ||
                q.HandlingUnit.Product.Sku.ToUpper().Contains(term) ||
                q.HandlingUnit.Product.Description.ToUpper().Contains(term) ||
                q.HoldReason.Code.ToUpper().Contains(term) ||
                q.HoldNotes.ToUpper().Contains(term) ||
                (q.HeldByUserName != null && q.HeldByUserName.ToUpper().Contains(term)) ||
                (q.ReleasedByUserName != null && q.ReleasedByUserName.ToUpper().Contains(term))
            );
        }

        var totalCount = await baseQuery.CountAsync(ct);

        var metricsQuery = _db.QualityEvents.AsNoTracking().Where(q => q.CompanyId == companyId);
        var huMetricsQuery = _db.HandlingUnits.AsNoTracking().Where(h => h.CompanyId == companyId && h.CurrentQuantity > 0);

        if (_tenant.IsPartnerUser())
        {
            var allowedIds = _tenant.GetAllowedCustomerIds();
            metricsQuery = metricsQuery.Where(q => allowedIds.Contains(q.HandlingUnit.CustomerId));
            huMetricsQuery = huMetricsQuery.Where(h => allowedIds.Contains(h.CustomerId));
        }

        var openEventsCount = await metricsQuery.CountAsync(q => !q.IsResolved, ct);
        var resolvedEventsCount = await metricsQuery.CountAsync(q => q.IsResolved, ct);
        var quarantineHusCount = await huMetricsQuery.CountAsync(h => h.QualityStatus == QualityStatus.Quarantine, ct);
        var damagedHusCount = await huMetricsQuery.CountAsync(h => h.QualityStatus == QualityStatus.Damaged, ct);
        var availableHusCount = await huMetricsQuery.CountAsync(h => h.QualityStatus == QualityStatus.Available, ct);

        var events = await baseQuery
            .OrderBy(q => q.IsResolved)
            .ThenByDescending(q => q.CreatedAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);

        return Results.Ok(new QualityEventsPagedResponse(
            events.Select(MapToDto).ToList(),
            totalCount,
            openEventsCount,
            resolvedEventsCount,
            quarantineHusCount,
            damagedHusCount,
            availableHusCount
        ));
    }

    public async Task<IResult> Handle(GetHandlingUnitQualityHistoryQuery request, CancellationToken ct)
    {
        var companyId = _tenant.GetCompanyId();

        var events = await _db.QualityEvents
            .AsNoTracking()
            .Include(q => q.HandlingUnit)
                .ThenInclude(h => h.Product)
            .Include(q => q.HandlingUnit)
                .ThenInclude(h => h.Customer)
            .Include(q => q.HandlingUnit)
                .ThenInclude(h => h.CurrentLocation)
            .Include(q => q.OriginalLocation)
            .Include(q => q.HoldReason)
            .Include(q => q.ReleaseReason)
            .Include(q => q.HeldByUser)
            .Include(q => q.ReleasedByUser)
            .Include(q => q.Images)
            .Where(q => q.CompanyId == companyId && q.HandlingUnitId == request.HandlingUnitId)
            .OrderByDescending(q => q.CreatedAt)
            .ToListAsync(ct);

        return Results.Ok(events.Select(MapToDto).ToList());
    }

    private static QualityEventDetailDto MapToDto(QualityEvent q)
    {
        var hu = q.HandlingUnit;
        var heldByName = !string.IsNullOrWhiteSpace(q.HeldByUserName)
            ? q.HeldByUserName
            : q.HeldByUser?.Name;

        var releasedByName = !string.IsNullOrWhiteSpace(q.ReleasedByUserName)
            ? q.ReleasedByUserName
            : q.ReleasedByUser?.Name;

        return new QualityEventDetailDto(
            q.Id,
            q.HandlingUnitId,
            hu.Lpn,
            hu.Status.ToString(),
            hu.QualityStatus.ToString(),
            hu.CurrentQuantity,
            hu.Product.BaseUnit ?? "UN",
            hu.Product.Sku,
            hu.Product.Description,
            hu.CustomerId,
            hu.Customer.CorporateName,
            hu.Batch,
            hu.ExpirationDate,
            q.OriginalLocationId,
            q.OriginalLocation?.FullPath,
            hu.CurrentLocationId,
            hu.CurrentLocation?.FullPath,
            q.HoldReasonId,
            q.HoldReason.Code,
            q.HoldReason.Description,
            q.HoldNotes,
            q.HeldByUserId,
            heldByName,
            q.ReleaseReasonId,
            q.ReleaseReason?.Code,
            q.ReleaseReason?.Description,
            q.ReleaseNotes,
            q.ReleasedByUserId,
            releasedByName,
            q.IsResolved,
            q.CreatedAt,
            q.IsResolved ? q.UpdatedAt : null,
            q.Images
                .OrderBy(i => i.CreatedAt)
                .Select(i => new QualityEventImageDetailDto(
                    i.Id,
                    i.FileName,
                    $"/api/quality/images/{i.Id}",
                    i.FileSizeBytes,
                    i.CreatedAt))
                .ToList()
        );
    }

    private static TimeZoneInfo GetBrasiliaTimeZone()
    {
        string[] tzIds = ["America/Sao_Paulo", "E. South America Standard Time", "Central Brazilian Standard Time"];
        foreach (var id in tzIds)
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById(id); }
            catch { }
        }
        return TimeZoneInfo.CreateCustomTimeZone("Brasilia", TimeSpan.FromHours(-3), "Brasilia", "Brasilia");
    }
}

public static class ListQualityEventsEndpoints
{
    public static void MapListQualityEventsEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/quality/stock", async (
            string? search,
            Guid? customerId,
            string? statusFilter,
            Guid? reasonId,
            int? page,
            int? pageSize,
            IMediator mediator) =>
            await mediator.Send(new ListQualityStockQuery(
                search,
                customerId,
                statusFilter,
                reasonId,
                page ?? 1,
                pageSize ?? 20)))
           .WithTags("Quality")
           .RequireAuthorization()
           .RequirePermission(Permissions.Quality.View);

        app.MapGet("/api/quality/events", async (
            Guid? customerId,
            Guid? handlingUnitId,
            Guid? reasonId,
            bool? isResolved,
            string? search,
            DateTime? startDate,
            DateTime? endDate,
            int? page,
            int? pageSize,
            IMediator mediator) =>
            await mediator.Send(new ListQualityEventsQuery(
                customerId,
                handlingUnitId,
                reasonId,
                isResolved,
                search,
                startDate,
                endDate,
                page ?? 1,
                pageSize ?? 20)))
           .WithTags("Quality")
           .RequireAuthorization()
           .RequirePermission(Permissions.Quality.View);

        app.MapGet("/api/quality/handling-units/{handlingUnitId:guid}/events", async (
            Guid handlingUnitId,
            IMediator mediator) =>
            await mediator.Send(new GetHandlingUnitQualityHistoryQuery(handlingUnitId)))
           .WithTags("Quality")
           .RequireAuthorization()
           .RequirePermission(Permissions.Quality.View);
    }
}