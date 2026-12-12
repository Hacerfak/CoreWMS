using System.Security.Claims;
using CoreWMS.Api.Infrastructure.Data;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace CoreWMS.Api.Infrastructure.Security;

public interface ITenantProvider
{
    Guid GetCompanyId();
    Guid? TryGetCompanyId();
    Guid? TryGetUserId();
    string GetUserName();
    bool IsPartnerUser();
    List<Guid> GetAllowedCustomerIds();
}

public class TenantProvider : ITenantProvider
{
    private readonly IHttpContextAccessor _httpContextAccessor;
    private readonly ApplicationDbContext _db;
    private readonly IMemoryCache _cache;

    public TenantProvider(IHttpContextAccessor httpContextAccessor, ApplicationDbContext db, IMemoryCache cache)
    {
        _httpContextAccessor = httpContextAccessor;
        _db = db;
        _cache = cache;
    }

    public Guid GetCompanyId()
    {
        var companyId = TryGetCompanyId();
        if (!companyId.HasValue)
        {
            throw new UnauthorizedAccessException("O cabeçalho X-Company-Id é obrigatório e deve ser um GUID válido para acessar este recurso.");
        }

        return companyId.Value;
    }

    public Guid? TryGetCompanyId()
    {
        var context = _httpContextAccessor.HttpContext;
        if (context == null) return null;

        var header = context.Request.Headers["X-Company-Id"].ToString();
        if (string.IsNullOrWhiteSpace(header) || !Guid.TryParse(header, out var companyId))
        {
            return null;
        }

        return companyId;
    }

    public Guid? TryGetUserId()
    {
        var userIdClaim = _httpContextAccessor.HttpContext?.User?.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        return Guid.TryParse(userIdClaim, out var userId) ? userId : null;
    }

    public string GetUserName()
    {
        var nameClaim = _httpContextAccessor.HttpContext?.User?.FindFirst(ClaimTypes.Name)?.Value;
        if (!string.IsNullOrWhiteSpace(nameClaim))
        {
            return nameClaim.Trim();
        }

        var userId = TryGetUserId();
        if (userId.HasValue)
        {
            var dbName = _db.Users
                .AsNoTracking()
                .Where(u => u.Id == userId.Value)
                .Select(u => u.Name)
                .FirstOrDefault();

            if (!string.IsNullOrWhiteSpace(dbName))
            {
                return dbName.Trim();
            }
        }

        return "Sistema";
    }

    public bool IsPartnerUser()
    {
        return GetAllowedCustomerIds().Count > 0;
    }

    public List<Guid> GetAllowedCustomerIds()
    {
        var userId = TryGetUserId();
        if (!userId.HasValue)
        {
            return new List<Guid>();
        }

        var companyId = TryGetCompanyId();
        var cacheKey = $"user_customers:{userId.Value}:{companyId}";

        return _cache.GetOrCreate(cacheKey, entry =>
        {
            entry.SetSlidingExpiration(TimeSpan.FromMinutes(15));

            var query = _db.UserCustomers
                .AsNoTracking()
                .Where(uc => uc.UserId == userId.Value);

            if (companyId.HasValue)
            {
                query = query.Where(uc => uc.Customer.CompanyId == companyId.Value);
            }

            return query.Select(uc => uc.CustomerId).ToList();
        }) ?? new List<Guid>();
    }
}