namespace CoreWMS.Api.Features.Inbound;

public record PendingReviewItemDto(
    Guid ItemId, Guid InboundOrderId, Guid CustomerId, string AccessKey, string IssuerName,
    int LineNumber, string RawSkuCode, string? RawBarcode, string RawDescription,
    string RawNcm, string? RawCest, string RawUnit, decimal ExpectedQuantity, string? ExpectedBatch
);

public record ReceiveVolumeDto(
    Guid PackagingTypeId,
    int VolumeCount,
    decimal QuantityPerVolume,
    string? Batch,
    DateTime? ManufactureDate,
    DateTime? ExpirationDate,
    string? SerialNumber,
    Guid TargetLocationId,
    Inventory.Enums.QualityStatus QualityStatus,
    Guid? QualityReasonId,
    string? QualityNotes,
    List<Quality.QualityImageDto>? QualityImages,
    Guid? BillingServiceId = null
);

public record InboundOrderDto(
    Guid Id,
    Guid? CustomerId,
    string? CustomerName,
    string IssuerCnpj,
    string IssuerName,
    string AccessKey,
    DateTime IssueDate,
    string Status,
    bool HasPendingReview,
    int? LastSefazManifestType,
    string? SefazManifestProtocol,
    DateTime? SefazManifestDate
);

public record InboundOrderItemDto(
    Guid Id,
    Guid? ProductId,
    int LineNumber,
    string Sku,
    string Description,
    string Unit,
    decimal ExpectedQuantity,
    decimal ReceivedQuantity,
    string Status,
    Guid? LockedByUserId,
    string? LockedByUserName,
    Guid? DockLocationId,
    string? DockLocationPath,
    string? ExpectedBatch,
    DateTime? ExpectedManufactureDate,
    DateTime? ExpectedExpirationDate,
    bool TracksBatch = false,
    bool StrictBatch = false,
    bool TracksManufacture = false,
    bool StrictManufacture = false,
    bool TracksExpiration = false,
    bool StrictExpiration = false,
    bool TracksSerial = false,
    bool StrictSerial = false
);

public record InboundYardAppointmentDetailDto(
    Guid Id,
    string ReservationCode,
    int Status,
    string StatusDescription,
    string? VehiclePlate,
    string? VehiclePlateState,
    string? DriverName,
    string? DriverCpf,
    string? CarrierName,
    DateTime ScheduledDate,
    DateTime? ArrivedAt,
    DateTime? DockedAt,
    DateTime? DepartedAt,
    int? StayMinutes,
    Guid? DockLocationId,
    string? DockName
);

public record InboundOrderDetailsDto(
    Guid Id,
    Guid? CustomerId,
    string? CustomerName,
    string IssuerCnpj,
    string IssuerName,
    string AccessKey,
    string RawXml,
    DateTime IssueDate,
    DateTime CreatedAt,
    string Status,
    int? LastSefazManifestType,
    string? SefazManifestProtocol,
    DateTime? SefazManifestDate,
    string? SefazManifestJustification,
    List<InboundOrderItemDto> Items,
    InboundYardAppointmentDetailDto? YardAppointment = null,
    bool RequiresBlindInbound = false
);