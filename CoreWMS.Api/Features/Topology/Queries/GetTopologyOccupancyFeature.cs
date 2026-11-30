using CoreWMS.Api.Features.Identity.Constants;
using CoreWMS.Api.Features.Inventory.Enums;
using CoreWMS.Api.Features.Topology.Enums;
using CoreWMS.Api.Infrastructure.Data;
using CoreWMS.Api.Infrastructure.Security;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace CoreWMS.Api.Features.Topology.Queries;

public record GetTopologyOccupancyQuery(
    Guid? WarehouseId = null,
    Guid? ZoneId = null,
    StorageRole? Role = null,
    decimal? ClearanceHeightMeters = null,
    decimal? PalletHeightMeters = null,
    bool IncludeEstimation = true
) : IRequest<IResult>;

public class GetTopologyOccupancyQueryValidator : AbstractValidator<GetTopologyOccupancyQuery>
{
    public GetTopologyOccupancyQueryValidator()
    {
        RuleFor(x => x.ClearanceHeightMeters)
            .GreaterThan(0)
            .When(x => x.ClearanceHeightMeters.HasValue)
            .WithMessage("A altura livre do galpão deve ser maior que zero.");

        RuleFor(x => x.PalletHeightMeters)
            .GreaterThan(0)
            .When(x => x.PalletHeightMeters.HasValue)
            .WithMessage("A altura do palete deve ser maior que zero.");
    }
}

public class GetTopologyOccupancyHandler : IRequestHandler<GetTopologyOccupancyQuery, IResult>
{
    private readonly ApplicationDbContext _db;
    private readonly ITenantProvider _tenant;

    public GetTopologyOccupancyHandler(ApplicationDbContext db, ITenantProvider tenant)
    {
        _db = db;
        _tenant = tenant;
    }

    public async Task<IResult> Handle(GetTopologyOccupancyQuery request, CancellationToken ct)
    {
        var companyId = _tenant.GetCompanyId();
        var isPartner = _tenant.IsPartnerUser();
        var allowedCustomerIds = isPartner ? _tenant.GetAllowedCustomerIds() : new List<Guid>();

        var locationsQuery = _db.Locations
            .AsNoTracking()
            .Include(l => l.StorageType)
            .Include(l => l.Zone)
                .ThenInclude(z => z.Warehouse)
            .Where(l => l.IsActive && l.Zone.IsActive && l.Zone.Warehouse.IsActive);

        if (request.WarehouseId.HasValue)
            locationsQuery = locationsQuery.Where(l => l.Zone.WarehouseId == request.WarehouseId.Value);

        if (request.ZoneId.HasValue)
            locationsQuery = locationsQuery.Where(l => l.ZoneId == request.ZoneId.Value);

        if (request.Role.HasValue)
            locationsQuery = locationsQuery.Where(l => l.StorageType.Role == request.Role.Value);

        var locations = await locationsQuery
            .OrderBy(l => l.FullPath)
            .ToListAsync(ct);

        var locationIds = locations.Select(l => l.Id).ToList();

        var husQuery = _db.HandlingUnits
            .AsNoTracking()
            .Where(h =>
                h.CompanyId == companyId &&
                h.CurrentLocationId.HasValue &&
                locationIds.Contains(h.CurrentLocationId.Value) &&
                h.Status != HuStatus.Consumed &&
                h.Status != HuStatus.Shipped);

        if (isPartner)
            husQuery = husQuery.Where(h => allowedCustomerIds.Contains(h.CustomerId));

        var activeHus = await husQuery.ToListAsync(ct);

        var husByLocation = activeHus
            .GroupBy(h => h.CurrentLocationId!.Value)
            .ToDictionary(g => g.Key, g => g.ToList());

        var currentItems = new List<CurrentLocationOccupancyItemDto>(locations.Count);

        foreach (var loc in locations)
        {
            husByLocation.TryGetValue(loc.Id, out var locHus);
            var list = locHus ?? new List<Features.Inventory.Entities.HandlingUnit>();
            var huCount = list.Count;
            var qty = list.Sum(h => h.CurrentQuantity);

            currentItems.Add(new CurrentLocationOccupancyItemDto(
                LocationId: loc.Id,
                FullPath: loc.FullPath,
                LocationCode: loc.Code,
                ZoneId: loc.ZoneId,
                ZoneCode: loc.Zone.Code,
                WarehouseId: loc.Zone.WarehouseId,
                WarehouseCode: loc.Zone.Warehouse.Code,
                Role: loc.StorageType.Role,
                CapacityStrategy: loc.StorageType.CapacityStrategy,
                BaseCapacity: loc.BaseCapacity,
                OccupiedHandlingUnits: huCount,
                OccupiedQuantity: qty,
                IsOccupied: huCount > 0 || qty > 0m
            ));
        }

        var availableQty = activeHus
            .Where(h => h.QualityStatus == QualityStatus.Available)
            .Sum(h => h.CurrentQuantity);

        var restrictedQty = activeHus
            .Where(h => h.QualityStatus != QualityStatus.Available)
            .Sum(h => h.CurrentQuantity);

        var currentSummary = new CurrentOccupancySummaryDto(
            TotalActiveLocations: currentItems.Count,
            OccupiedLocations: currentItems.Count(x => x.IsOccupied),
            EmptyLocations: currentItems.Count(x => !x.IsOccupied),
            UnitaryLocations: currentItems.Count(x => x.CapacityStrategy == StorageCapacityStrategy.Unitary),
            DynamicStackingLocations: currentItems.Count(x => x.CapacityStrategy == StorageCapacityStrategy.DynamicStacking),
            OccupiedHandlingUnits: activeHus.Count,
            TotalOccupiedQuantity: activeHus.Sum(h => h.CurrentQuantity),
            AvailableQuantity: availableQty,
            RestrictedQuantity: restrictedQty
        );

        EstimatedOccupancySummaryDto? estimationSummary = null;
        List<EstimatedDynamicLocationItemDto>? estimatedLocations = null;

        if (request.IncludeEstimation && request.ClearanceHeightMeters.HasValue && request.PalletHeightMeters.HasValue)
        {
            var clearanceHeight = request.ClearanceHeightMeters.Value;
            var palletHeight = request.PalletHeightMeters.Value;
            var maxHeightLevels = Math.Max(1, (int)Math.Floor(clearanceHeight / palletHeight));

            var dynamicLocations = locations
                .Where(l => l.StorageType.CapacityStrategy == StorageCapacityStrategy.DynamicStacking)
                .ToList();

            var productIds = activeHus.Select(h => h.ProductId).Distinct().ToList();
            var packagingTypeIds = activeHus.Select(h => h.PackagingTypeId).Distinct().ToList();

            var packagings = await _db.ProductPackagings
                .AsNoTracking()
                .Where(pp => productIds.Contains(pp.ProductId) && packagingTypeIds.Contains(pp.PackagingTypeId))
                .ToListAsync(ct);

            var stackingByProductAndPack = packagings
                .GroupBy(pp => (pp.ProductId, pp.PackagingTypeId))
                .ToDictionary(g => g.Key, g => g.Max(x => x.MaxStacking));

            var stackingByProductOnly = packagings
                .GroupBy(pp => pp.ProductId)
                .ToDictionary(g => g.Key, g => g.Max(x => x.MaxStacking));

            estimatedLocations = new List<EstimatedDynamicLocationItemDto>(dynamicLocations.Count);

            foreach (var loc in dynamicLocations)
            {
                husByLocation.TryGetValue(loc.Id, out var locHus);
                var list = locHus ?? new List<Features.Inventory.Entities.HandlingUnit>();
                var currentHuCount = list.Count;
                var footprint = Math.Max(1, loc.BaseCapacity);
                var isEmpty = currentHuCount == 0;

                int? productMaxStacking = null;
                int effectiveStackingPerFootprint = maxHeightLevels;

                if (!isEmpty)
                {
                    var allocatedStackings = list
                        .Select(h =>
                        {
                            if (stackingByProductAndPack.TryGetValue((h.ProductId, h.PackagingTypeId), out var s1) && s1 > 0)
                                return s1;
                            if (stackingByProductOnly.TryGetValue(h.ProductId, out var s2) && s2 > 0)
                                return s2;
                            return (int?)null;
                        })
                        .Where(s => s.HasValue)
                        .Select(s => s!.Value)
                        .ToList();

                    if (allocatedStackings.Count > 0)
                    {
                        productMaxStacking = allocatedStackings.Min();
                        effectiveStackingPerFootprint = Math.Max(1, Math.Min(maxHeightLevels, productMaxStacking.Value));
                    }
                }

                var estimatedMaxCapacity = footprint * effectiveStackingPerFootprint;
                var estimatedRemainingCapacity = Math.Max(0, estimatedMaxCapacity - currentHuCount);

                estimatedLocations.Add(new EstimatedDynamicLocationItemDto(
                    LocationId: loc.Id,
                    FullPath: loc.FullPath,
                    ZoneId: loc.ZoneId,
                    WarehouseId: loc.Zone.WarehouseId,
                    BaseCapacity: footprint,
                    CurrentHandlingUnits: currentHuCount,
                    ProductMaxStacking: productMaxStacking,
                    EffectiveMaxStackingPerFootprint: effectiveStackingPerFootprint,
                    EstimatedMaxCapacity: estimatedMaxCapacity,
                    EstimatedRemainingCapacity: estimatedRemainingCapacity,
                    IsEmpty: isEmpty
                ));
            }

            var totalEstimatedCap = estimatedLocations.Sum(x => x.EstimatedMaxCapacity);
            var totalEstimatedRem = estimatedLocations.Sum(x => x.EstimatedRemainingCapacity);
            var totalCurrentDynHus = estimatedLocations.Sum(x => x.CurrentHandlingUnits);
            var occupancyPct = totalEstimatedCap > 0
                ? Math.Round((decimal)totalCurrentDynHus / totalEstimatedCap * 100m, 2)
                : 0m;

            estimationSummary = new EstimatedOccupancySummaryDto(
                ClearanceHeightMeters: clearanceHeight,
                PalletHeightMeters: palletHeight,
                MaxHeightLevels: maxHeightLevels,
                EvaluatedDynamicLocations: estimatedLocations.Count,
                EmptyDynamicLocations: estimatedLocations.Count(x => x.IsEmpty),
                OccupiedDynamicLocations: estimatedLocations.Count(x => !x.IsEmpty),
                CurrentDynamicHandlingUnits: totalCurrentDynHus,
                EstimatedMaxDynamicCapacity: totalEstimatedCap,
                EstimatedRemainingDynamicCapacity: totalEstimatedRem,
                EstimatedOccupancyPercent: occupancyPct
            );
        }

        var response = new TopologyOccupancyResponseDto(
            Current: currentSummary,
            CurrentLocations: currentItems,
            Estimation: estimationSummary,
            EstimatedDynamicLocations: estimatedLocations
        );

        return Results.Ok(response);
    }
}

public static class GetTopologyOccupancyEndpoints
{
    public static void MapGetTopologyOccupancyEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/topology/occupancy", async ([AsParameters] GetTopologyOccupancyQuery query, IMediator mediator) =>
            await mediator.Send(query))
           .WithTags("Topology")
           .RequireAuthorization();
    }
}