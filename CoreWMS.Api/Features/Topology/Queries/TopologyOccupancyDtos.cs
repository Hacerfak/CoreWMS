using CoreWMS.Api.Features.Topology.Enums;

namespace CoreWMS.Api.Features.Topology.Queries;

public record CurrentOccupancySummaryDto(
    int TotalActiveLocations,
    int OccupiedLocations,
    int EmptyLocations,
    int UnitaryLocations,
    int DynamicStackingLocations,
    int OccupiedHandlingUnits,
    decimal TotalOccupiedQuantity,
    decimal AvailableQuantity,
    decimal RestrictedQuantity
);

public record CurrentLocationOccupancyItemDto(
    Guid LocationId,
    string FullPath,
    string LocationCode,
    Guid ZoneId,
    string ZoneCode,
    Guid WarehouseId,
    string WarehouseCode,
    StorageRole Role,
    StorageCapacityStrategy CapacityStrategy,
    int BaseCapacity,
    int OccupiedHandlingUnits,
    decimal OccupiedQuantity,
    bool IsOccupied
);

public record EstimatedOccupancySummaryDto(
    decimal ClearanceHeightMeters,
    decimal PalletHeightMeters,
    int MaxHeightLevels,
    int EvaluatedDynamicLocations,
    int EmptyDynamicLocations,
    int OccupiedDynamicLocations,
    int CurrentDynamicHandlingUnits,
    int EstimatedMaxDynamicCapacity,
    int EstimatedRemainingDynamicCapacity,
    decimal EstimatedOccupancyPercent
);

public record EstimatedDynamicLocationItemDto(
    Guid LocationId,
    string FullPath,
    Guid ZoneId,
    Guid WarehouseId,
    int BaseCapacity,
    int CurrentHandlingUnits,
    int? ProductMaxStacking,
    int EffectiveMaxStackingPerFootprint,
    int EstimatedMaxCapacity,
    int EstimatedRemainingCapacity,
    bool IsEmpty
);

public record TopologyOccupancyResponseDto(
    CurrentOccupancySummaryDto Current,
    IReadOnlyList<CurrentLocationOccupancyItemDto> CurrentLocations,
    EstimatedOccupancySummaryDto? Estimation,
    IReadOnlyList<EstimatedDynamicLocationItemDto>? EstimatedDynamicLocations
);