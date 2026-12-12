namespace CoreWMS.Api.Features.Quality.Entities;

using CoreWMS.Api.Core.Entities;
using CoreWMS.Api.Features.Identity.Entities;
using CoreWMS.Api.Features.Inventory.Entities;
using CoreWMS.Api.Features.Topology.Entities;

public class QualityEvent : AuditableEntity
{
    public Guid CompanyId { get; private set; }
    public Guid HandlingUnitId { get; private set; }
    public HandlingUnit HandlingUnit { get; private set; } = null!;

    // De onde a HU foi movida
    public Guid? OriginalLocationId { get; private set; }
    public Location? OriginalLocation { get; private set; }

    // Dados do Bloqueio
    public Guid HoldReasonId { get; private set; }
    public QualityReason HoldReason { get; private set; } = null!;
    public string HoldNotes { get; private set; } = string.Empty;
    public Guid? HeldByUserId { get; private set; }
    public User? HeldByUser { get; private set; }
    public string? HeldByUserName { get; private set; }

    // Dados da Liberação
    public Guid? ReleaseReasonId { get; private set; }
    public QualityReason? ReleaseReason { get; private set; }
    public string? ReleaseNotes { get; private set; }
    public Guid? ReleasedByUserId { get; private set; }
    public User? ReleasedByUser { get; private set; }
    public string? ReleasedByUserName { get; private set; }

    public bool IsResolved { get; private set; }

    // Coleção de Imagens
    private readonly List<QualityEventImage> _images = new();
    public IReadOnlyCollection<QualityEventImage> Images => _images.AsReadOnly();

    protected QualityEvent() { }

    public QualityEvent(
        Guid companyId,
        Guid handlingUnitId,
        Guid? originalLocationId,
        Guid holdReasonId,
        string holdNotes,
        Guid? heldByUserId = null,
        string? heldByUserName = null)
    {
        CompanyId = companyId;
        HandlingUnitId = handlingUnitId;
        OriginalLocationId = originalLocationId;
        HoldReasonId = holdReasonId;
        HoldNotes = holdNotes;
        HeldByUserId = heldByUserId;
        HeldByUserName = string.IsNullOrWhiteSpace(heldByUserName) ? null : heldByUserName.Trim();
        IsResolved = false;
    }

    public void AddImage(string fileName, string filePath, long fileSizeBytes)
    {
        _images.Add(new QualityEventImage(Id, fileName, filePath, fileSizeBytes));
        UpdatedAt = DateTime.UtcNow;
    }

    public void Resolve(
        Guid releaseReasonId,
        string releaseNotes,
        Guid? releasedByUserId = null,
        string? releasedByUserName = null)
    {
        if (IsResolved) throw new InvalidOperationException("Este evento de qualidade já foi resolvido.");

        ReleaseReasonId = releaseReasonId;
        ReleaseNotes = releaseNotes;
        ReleasedByUserId = releasedByUserId;
        ReleasedByUserName = string.IsNullOrWhiteSpace(releasedByUserName) ? null : releasedByUserName.Trim();
        IsResolved = true;
        UpdatedAt = DateTime.UtcNow;
    }
}