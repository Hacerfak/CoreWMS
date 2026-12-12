using System.Net;
using System.Security.Claims;
using CoreWMS.Api.Core.Entities;
using CoreWMS.Api.Features.Identity.Entities;
using CoreWMS.Api.Features.Identity.Enums;
using CoreWMS.Api.Features.Customers.Entities;
using CoreWMS.Api.Features.Inventory.Entities;
using CoreWMS.Api.Features.Quality.Entities;
using CoreWMS.Api.Features.Billing.Entities;
using CoreWMS.Api.Features.CycleCount.Entities;
using CoreWMS.Api.Features.Inbound.Entities;
using CoreWMS.Api.Features.Outbound.Entities;
using CoreWMS.Api.Features.Fiscal.Entities;
using CoreWMS.Api.Infrastructure.Audit;
using CoreWMS.Api.Features.Printing.Entities;
using CoreWMS.Api.Features.Topology.Entities;
using CoreWMS.Api.Features.Products.Entities;
using CoreWMS.Api.Features.Yard.Entities;
using Microsoft.EntityFrameworkCore;

namespace CoreWMS.Api.Infrastructure.Data;

public class ApplicationDbContext : DbContext
{
    // Lista de propriedades globais ignoradas na auditoria (Sensíveis ou Efêmeras)
    private static readonly HashSet<string> IgnoredAuditProperties = new(StringComparer.OrdinalIgnoreCase)
    {
        "PasswordHash",
        "RefreshToken",
        "RefreshTokenExpiryTime",
        "CertificateBytes",
        "CertificatePassword"
    };
    private readonly AuditChannel _auditChannel;
    private readonly IHttpContextAccessor _httpContextAccessor;

    public ApplicationDbContext(
        DbContextOptions<ApplicationDbContext> options,
        AuditChannel auditChannel,
        IHttpContextAccessor httpContextAccessor) : base(options)
    {
        _auditChannel = auditChannel;
        _httpContextAccessor = httpContextAccessor;
    }

    public DbSet<User> Users => Set<User>();
    public DbSet<Company> Companies => Set<Company>();
    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<Role> Roles => Set<Role>();
    public DbSet<RolePermission> RolePermissions => Set<RolePermission>();
    public DbSet<UserCompanyRole> UserCompanyRoles => Set<UserCompanyRole>();
    public DbSet<PrintAgent> PrintAgents => Set<PrintAgent>();
    public DbSet<Printer> Printers => Set<Printer>();
    public DbSet<LabelTemplate> LabelTemplates => Set<LabelTemplate>();
    public DbSet<StorageType> StorageTypes => Set<StorageType>();
    public DbSet<Warehouse> Warehouses => Set<Warehouse>();
    public DbSet<Zone> Zones => Set<Zone>();
    public DbSet<Location> Locations => Set<Location>();
    public DbSet<PackagingType> PackagingTypes => Set<PackagingType>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<ProductPackaging> ProductPackagings => Set<ProductPackaging>();
    public DbSet<HandlingUnit> HandlingUnits => Set<HandlingUnit>();
    public DbSet<InventoryTransaction> InventoryTransactions => Set<InventoryTransaction>();
    public DbSet<InventoryBalance> InventoryBalances => Set<InventoryBalance>();
    public DbSet<QualityReason> QualityReasons => Set<QualityReason>();
    public DbSet<QualityEvent> QualityEvents => Set<QualityEvent>();
    public DbSet<QualityEventImage> QualityEventImages => Set<QualityEventImage>();
    public DbSet<BillingService> BillingServices => Set<BillingService>();
    public DbSet<CustomerTariff> CustomerTariffs => Set<CustomerTariff>();
    public DbSet<BillingCycle> BillingCycles => Set<BillingCycle>();
    public DbSet<BillingItem> BillingItems => Set<BillingItem>();
    public DbSet<CycleCountPlan> CycleCountPlans => Set<CycleCountPlan>();
    public DbSet<CycleCountTask> CycleCountTasks => Set<CycleCountTask>();
    public DbSet<InboundOrder> InboundOrders => Set<InboundOrder>();
    public DbSet<InboundOrderItem> InboundOrderItems => Set<InboundOrderItem>();
    public DbSet<UserCustomer> UserCustomers => Set<UserCustomer>();
    public DbSet<OutboundOrder> OutboundOrders => Set<OutboundOrder>();
    public DbSet<OutboundOrderItem> OutboundOrderItems => Set<OutboundOrderItem>();
    public DbSet<OutboundItemPack> OutboundItemPacks => Set<OutboundItemPack>();
    public DbSet<OutboundVolume> OutboundVolumes => Set<OutboundVolume>();
    public DbSet<OutboundAllocation> OutboundAllocations => Set<OutboundAllocation>();
    public DbSet<OutboundCheckLog> OutboundCheckLogs => Set<OutboundCheckLog>();
    public DbSet<FiscalOperationRule> FiscalOperationRules => Set<FiscalOperationRule>();
    public DbSet<FiscalOperationRuleException> FiscalOperationRuleExceptions => Set<FiscalOperationRuleException>();
    public DbSet<CompanyFiscalDocument> CompanyFiscalDocuments => Set<CompanyFiscalDocument>();
    public DbSet<YardAppointment> YardAppointments => Set<YardAppointment>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        // Mapeamentos e Restrições Originais Restauradas
        builder.Entity<User>(b =>
        {
            b.HasKey(u => u.Id);
            b.HasIndex(u => u.Email).IsUnique(); // Email não pode repetir
            b.Property(u => u.Name).IsRequired().HasMaxLength(150);
            b.Property(u => u.Email).IsRequired().HasMaxLength(150);
        });

        builder.Entity<Company>(b =>
        {
            b.HasKey(c => c.Id);
            b.HasIndex(c => c.Cnpj).IsUnique();
            b.Property(c => c.Cnpj).IsRequired().HasMaxLength(14);
            b.Property(c => c.CorporateName).IsRequired().HasMaxLength(150);
            b.Property(c => c.TradeName).HasMaxLength(150);
            b.Property(c => c.StateRegistration).HasMaxLength(20);
            b.Property(c => c.MunicipalRegistration).HasMaxLength(20);
            b.Property(c => c.State).IsRequired().HasMaxLength(2);

            // O EF Core mapeia byte[] como bytea no PostgreSQL por padrão
            b.Property(c => c.CertificateBytes);
            b.Property(c => c.CertificatePassword).HasMaxLength(100);

            b.Property(x => x.EmailProvider)
                .HasConversion<int>()
                .IsRequired()
                .HasDefaultValue(EmailProviderType.Disabled);

            b.Property(x => x.EmailSenderName).HasMaxLength(150);
            b.Property(x => x.EmailSenderAddress).HasMaxLength(150);

            b.Property(x => x.SmtpHost).HasMaxLength(150);
            b.Property(x => x.SmtpPort).HasDefaultValue(587);
            b.Property(x => x.SmtpUser).HasMaxLength(150);
            b.Property(x => x.SmtpPassword).HasColumnType("text");
            b.Property(x => x.SmtpEnableSsl).HasDefaultValue(true);

            b.Property(x => x.GoogleSenderEmail).HasMaxLength(150);
            b.Property(x => x.GoogleRefreshToken).HasColumnType("text");
        });

        builder.Entity<Customer>(b =>
        {
            b.HasKey(c => c.Id);
            b.HasIndex(c => new { c.CompanyId, c.Cnpj }).IsUnique(); // Unicidade por Empresa + CNPJ
            b.Property(c => c.Cnpj).IsRequired().HasMaxLength(14);
            b.Property(c => c.CorporateName).IsRequired().HasMaxLength(150);
            b.Property(c => c.TradeName).HasMaxLength(150);
            b.Property(c => c.StateRegistration).HasMaxLength(20);
            b.Property(c => c.MunicipalRegistration).HasMaxLength(20);
            b.Property(c => c.State).IsRequired().HasMaxLength(2);

            // Chave estrangeira explícita restritiva para a Empresa
            b.HasOne(c => c.Company)
             .WithMany()
             .HasForeignKey(c => c.CompanyId)
             .OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<Role>(b =>
        {
            b.HasKey(r => r.Id);
            b.Property(r => r.Name).IsRequired().HasMaxLength(100);
        });

        builder.Entity<RolePermission>(b =>
        {
            b.HasKey(rp => rp.Id);
            b.Property(rp => rp.Permission).IsRequired().HasMaxLength(100);
            b.HasIndex(rp => new { rp.RoleId, rp.Permission }).IsUnique();

            b.HasOne(rp => rp.Role)
            .WithMany(r => r.Permissions)
            .HasForeignKey(rp => rp.RoleId)
            .OnDelete(DeleteBehavior.Cascade);
        });

        // Configuração do Vínculo N:N (Usuário -> Empresa -> Perfil)
        builder.Entity<UserCompanyRole>(b =>
        {
            b.HasKey(ucr => ucr.Id);
            // Índice composto para buscas instantâneas por Usuário e Empresa
            b.HasIndex(ucr => new { ucr.UserId, ucr.CompanyId });

            // Relacionamentos
            b.HasOne(ucr => ucr.User)
             .WithMany(u => u.UserCompanyRoles)
             .HasForeignKey(ucr => ucr.UserId)
             .OnDelete(DeleteBehavior.Cascade);

            b.HasOne(ucr => ucr.Company)
             .WithMany()
             .HasForeignKey(ucr => ucr.CompanyId)
             .OnDelete(DeleteBehavior.Restrict);

            b.HasOne(ucr => ucr.Role)
             .WithMany()
             .HasForeignKey(ucr => ucr.RoleId)
             .OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<PrintAgent>(b =>
        {
            b.HasKey(a => a.Id);
            b.Property(a => a.Name).IsRequired().HasMaxLength(100);
            b.Property(a => a.ApiKey).IsRequired().HasMaxLength(128);
            b.HasIndex(a => a.ApiKey).IsUnique();
            b.HasIndex(a => a.Name).IsUnique();
        });

        builder.Entity<Printer>(b =>
        {
            b.HasKey(p => p.Id);
            b.Property(p => p.Name).IsRequired().HasMaxLength(100);
            b.Property(p => p.Target).IsRequired().HasMaxLength(150);

            b.HasOne(p => p.PrintAgent)
             .WithMany(a => a.Printers)
             .HasForeignKey(p => p.PrintAgentId)
             .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<LabelTemplate>(b =>
        {
            b.HasKey(t => t.Id);
            b.Property(t => t.Name).IsRequired().HasMaxLength(100);
            b.Property(t => t.ZplContent).IsRequired();
        });

        builder.Entity<StorageType>(b =>
{
    b.HasKey(s => s.Id);
    b.Property(s => s.Name).IsRequired().HasMaxLength(100);
    b.HasIndex(s => s.Name).IsUnique(); // Nomes de Tipos devem ser únicos
});

        builder.Entity<Warehouse>(b =>
        {
            b.HasKey(w => w.Id);
            b.Property(w => w.Code).IsRequired().HasMaxLength(20);
            b.Property(w => w.Name).IsRequired().HasMaxLength(150);
            b.Property(w => w.ClearanceHeight).HasPrecision(10, 2);
            b.HasIndex(w => w.Code).IsUnique(); // Código P1 não pode repetir
        });

        builder.Entity<Zone>(b =>
        {
            b.HasKey(z => z.Id);
            b.Property(z => z.Code).IsRequired().HasMaxLength(20);
            b.Property(z => z.Name).IsRequired().HasMaxLength(150);

            // Protege contra exclusão acidental em cascata do armazém
            b.HasOne(z => z.Warehouse)
             .WithMany(w => w.Zones)
             .HasForeignKey(z => z.WarehouseId)
             .OnDelete(DeleteBehavior.Restrict);

            b.HasIndex(z => new { z.WarehouseId, z.Code }).IsUnique(); // C1 deve ser único DENTRO do P1
        });

        builder.Entity<Location>(b =>
        {
            b.HasKey(l => l.Id);
            b.Property(l => l.Code).IsRequired().HasMaxLength(50);
            b.Property(l => l.FullPath).IsRequired().HasMaxLength(100);

            b.HasIndex(l => l.FullPath).IsUnique(); // O código de barras lido pelo coletor (P1-C1-B1) é chave única global

            b.HasOne(l => l.Zone)
             .WithMany(z => z.Locations)
             .HasForeignKey(l => l.ZoneId)
             .OnDelete(DeleteBehavior.Restrict);

            b.HasOne(l => l.StorageType)
             .WithMany()
             .HasForeignKey(l => l.StorageTypeId)
             .OnDelete(DeleteBehavior.Restrict);
        });

        // ==========================================
        // MÓDULO DE PRODUTOS E EMBALAGENS
        // ==========================================

        builder.Entity<PackagingType>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Code).IsRequired().HasMaxLength(20);
            b.Property(x => x.Description).IsRequired().HasMaxLength(150);

            b.HasOne(x => x.Company)
             .WithMany()
             .HasForeignKey(x => x.CompanyId)
             .OnDelete(DeleteBehavior.Restrict);

            // Um código de embalagem (ex: "PAL") é único dentro da mesma Empresa
            b.HasIndex(x => new { x.CompanyId, x.Code }).IsUnique();
        });

        builder.Entity<Product>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Sku).IsRequired().HasMaxLength(50);
            b.Property(x => x.Description).IsRequired().HasMaxLength(200);
            b.Property(x => x.BaseUnit).IsRequired().HasMaxLength(10);
            b.Property(x => x.NetWeight).HasPrecision(18, 4);
            b.Property(x => x.GrossWeight).HasPrecision(18, 4);
            b.Property(x => x.BaseBarcode).HasMaxLength(50);
            b.Property(x => x.Ncm).HasMaxLength(10);
            b.Property(x => x.Cest).HasMaxLength(10);

            // Vínculos Restritivos (Não apaga produto se apagar empresa/cliente)
            b.HasOne(x => x.Company)
             .WithMany()
             .HasForeignKey(x => x.CompanyId)
             .OnDelete(DeleteBehavior.Restrict);

            b.HasOne(x => x.Customer)
             .WithMany()
             .HasForeignKey(x => x.CustomerId)
             .OnDelete(DeleteBehavior.Restrict);

            // 1. O SKU deve ser único PARA AQUELE DEPOSITANTE, DENTRO DAQUELA EMPRESA
            b.HasIndex(x => new { x.CompanyId, x.CustomerId, x.Sku }).IsUnique();

            // 2. NOVO: O GTIN/EAN também deve ser único PARA AQUELE DEPOSITANTE (se preenchido)
            b.HasIndex(x => new { x.CompanyId, x.CustomerId, x.BaseBarcode }).IsUnique();
        });

        builder.Entity<ProductPackaging>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Barcode).HasMaxLength(50);

            b.Property(x => x.ConversionFactor).HasPrecision(18, 10);
            b.Property(x => x.GrossWeight).HasPrecision(18, 10);
            b.Property(x => x.NetWeight).HasPrecision(18, 10);
            b.Property(x => x.LengthMm).HasPrecision(18, 2);
            b.Property(x => x.WidthMm).HasPrecision(18, 2);
            b.Property(x => x.HeightMm).HasPrecision(18, 2);

            b.Property(x => x.MaxStacking).IsRequired();

            b.HasOne(x => x.Product)
             .WithMany(p => p.Packagings)
             .HasForeignKey(x => x.ProductId)
             .OnDelete(DeleteBehavior.Cascade);

            b.HasOne(x => x.PackagingType)
             .WithMany()
             .HasForeignKey(x => x.PackagingTypeId)
             .OnDelete(DeleteBehavior.Restrict);

            b.HasIndex(x => new { x.ProductId, x.PackagingTypeId }).IsUnique();
            b.HasIndex(x => x.Barcode);
        });

        builder.Entity<HandlingUnit>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Lpn).IsRequired().HasMaxLength(50);
            b.Property(x => x.Batch).HasMaxLength(50);
            b.Property(x => x.SerialNumber).HasMaxLength(100);

            b.Property(x => x.InitialQuantity).HasPrecision(18, 10);
            b.Property(x => x.CurrentQuantity).HasPrecision(18, 10);
            b.Property(x => x.UnitValue).HasPrecision(18, 10);
            b.Property(x => x.UnitNetWeight).HasPrecision(18, 4);
            b.Property(x => x.UnitGrossWeight).HasPrecision(18, 4);
            b.Property(x => x.Version).IsConcurrencyToken();

            b.HasIndex(x => new { x.CompanyId, x.Lpn }).IsUnique();
            b.HasIndex(x => x.CurrentLocationId);
            b.HasIndex(x => new { x.ProductId, x.Status, x.QualityStatus });

            b.HasOne(x => x.Company).WithMany().HasForeignKey(x => x.CompanyId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.PackagingType).WithMany().HasForeignKey(x => x.PackagingTypeId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.CurrentLocation).WithMany().HasForeignKey(x => x.CurrentLocationId).OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<InventoryTransaction>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.SourceDocumentNumber).HasMaxLength(100);

            b.Property(x => x.QuantityChange).HasPrecision(18, 10);
            b.Property(x => x.BalanceAfter).HasPrecision(18, 10);

            b.HasIndex(x => new { x.CompanyId, x.CustomerId, x.Type, x.CreatedAt });
            b.HasIndex(x => new { x.ProductId, x.HandlingUnitId });
        });

        // NOVO: Mapeamento do Saldo Consolidado
        builder.Entity<InventoryBalance>(b =>
        {
            b.HasKey(x => x.Id);

            b.Property(x => x.TotalExpected).HasPrecision(18, 10);
            b.Property(x => x.TotalDock).HasPrecision(18, 10);
            b.Property(x => x.TotalAvailable).HasPrecision(18, 10);
            b.Property(x => x.TotalAllocated).HasPrecision(18, 10);
            b.Property(x => x.TotalQuarantine).HasPrecision(18, 10);
            b.Property(x => x.Version).IsConcurrencyToken();

            // A chave de ouro da performance: Consulta por produto é instantânea e única
            b.HasIndex(x => new { x.CompanyId, x.CustomerId, x.ProductId }).IsUnique();

            b.HasOne(x => x.Company).WithMany().HasForeignKey(x => x.CompanyId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
        });

        // ==========================================
        // MÓDULO DE QUALIDADE
        // ==========================================
        builder.Entity<QualityReason>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Code).IsRequired().HasMaxLength(50);
            b.Property(x => x.Description).IsRequired().HasMaxLength(200);
            b.HasIndex(x => new { x.CompanyId, x.Code }).IsUnique();
        });

        builder.Entity<QualityEvent>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.HoldNotes).HasMaxLength(1000);
            b.Property(x => x.ReleaseNotes).HasMaxLength(1000);
            b.Property(x => x.HeldByUserName).HasMaxLength(150);
            b.Property(x => x.ReleasedByUserName).HasMaxLength(150);

            b.HasIndex(x => x.HandlingUnitId);
            b.HasIndex(x => new { x.CompanyId, x.IsResolved });

            b.HasOne(x => x.HandlingUnit).WithMany().HasForeignKey(x => x.HandlingUnitId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.HoldReason).WithMany().HasForeignKey(x => x.HoldReasonId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.ReleaseReason).WithMany().HasForeignKey(x => x.ReleaseReasonId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.OriginalLocation).WithMany().HasForeignKey(x => x.OriginalLocationId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.HeldByUser).WithMany().HasForeignKey(x => x.HeldByUserId).OnDelete(DeleteBehavior.SetNull);
            b.HasOne(x => x.ReleasedByUser).WithMany().HasForeignKey(x => x.ReleasedByUserId).OnDelete(DeleteBehavior.SetNull);
        });

        builder.Entity<QualityEventImage>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.FileName).HasMaxLength(200);

            // O EF Core já mapeia string sem tamanho para TEXT/varchar(max) no PostgreSQL, ideal para Base64
            // Cascade Delete: Se o evento for apagado (raro, mas possível via DB), apaga as imagens junto
            b.HasOne<QualityEvent>().WithMany(x => x.Images).HasForeignKey(x => x.QualityEventId).OnDelete(DeleteBehavior.Cascade);
        });

        // ==========================================
        // MÓDULO DE FATURAMENTO (BILLING)
        // ==========================================
        builder.Entity<BillingService>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Name).IsRequired().HasMaxLength(150);
            b.HasIndex(x => new { x.CompanyId, x.Name }).IsUnique();
        });

        builder.Entity<CustomerTariff>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.UnitValue).HasPrecision(18, 10);

            b.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.BillingService).WithMany().HasForeignKey(x => x.BillingServiceId).OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<BillingCycle>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.ReferenceMonth).IsRequired().HasMaxLength(20);

            b.HasIndex(x => new { x.CompanyId, x.CustomerId, x.ReferenceMonth }).IsUnique();

            b.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<BillingItem>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Description).IsRequired().HasMaxLength(200);
            b.Property(x => x.ManualNotes).HasMaxLength(1000);

            b.Property(x => x.QuantityTotal).HasPrecision(18, 10);
            b.Property(x => x.ServiceTotal).HasPrecision(18, 10);

            // O pulo do gato: Armazenamento otimizado de JSON no PostgreSQL
            b.Property(x => x.StatementDataJson).HasColumnType("jsonb");

            b.HasOne(x => x.BillingService).WithMany().HasForeignKey(x => x.BillingServiceId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<BillingCycle>().WithMany(x => x.Items).HasForeignKey(x => x.BillingCycleId).OnDelete(DeleteBehavior.Cascade);
        });

        // ==========================================
        // MÓDULO DE INVENTÁRIO (CYCLE COUNT)
        // ==========================================
        builder.Entity<CycleCountPlan>(b =>
{
    b.HasKey(x => x.Id);
    b.Property(x => x.Name).IsRequired().HasMaxLength(150);
    b.Property(x => x.Batch).HasMaxLength(50);

    b.Property(x => x.CustomerIds);
    b.Property(x => x.ProductIds);
    b.Property(x => x.LocationIds);
});

        builder.Entity<CycleCountTask>(b =>
        {
            b.HasKey(x => x.Id);

            b.Property(x => x.ExpectedQuantity).HasPrecision(18, 10);
            b.Property(x => x.CountedQuantity).HasPrecision(18, 10);
            b.Property(x => x.CountRound1).HasPrecision(18, 10);
            b.Property(x => x.CountRound2).HasPrecision(18, 10);
            b.Property(x => x.CountRound3).HasPrecision(18, 10);

            b.Property(x => x.FiscalDocumentNumber).HasMaxLength(100);
            b.Property(x => x.FiscalNotes).HasMaxLength(1000);

            b.HasOne(x => x.CycleCountPlan).WithMany(x => x.Tasks).HasForeignKey(x => x.CycleCountPlanId).OnDelete(DeleteBehavior.Cascade);
            b.HasOne(x => x.Location).WithMany().HasForeignKey(x => x.LocationId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
        });

        // ==========================================
        // MÓDULO DE INBOUND (RECEBIMENTO E NF-e)
        // ==========================================
        builder.Entity<InboundOrder>(b =>
        {
            b.HasKey(x => x.Id);

            b.Property(x => x.IssuerCnpj).IsRequired().HasMaxLength(14);
            b.Property(x => x.IssuerName).IsRequired().HasMaxLength(150);
            b.Property(x => x.AccessKey).IsRequired().HasMaxLength(44);

            // Gravação do XML sem limite rígido de tamanho (PostgreSQL text)
            b.Property(x => x.RawXml).IsRequired().HasColumnType("text");

            // Uma chave de acesso de NF-e não pode ser recebida duas vezes na mesma empresa
            b.HasIndex(x => new { x.CompanyId, x.AccessKey }).IsUnique();

            b.HasOne(x => x.Company).WithMany().HasForeignKey(x => x.CompanyId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<InboundOrderItem>(b =>
        {
            b.HasKey(x => x.Id);

            b.Property(x => x.RawSkuCode).IsRequired().HasMaxLength(50);
            b.Property(x => x.RawBarcode).HasMaxLength(50);
            b.Property(x => x.RawDescription).IsRequired().HasMaxLength(200);
            b.Property(x => x.RawNcm).IsRequired().HasMaxLength(10);
            b.Property(x => x.ExpectedBatch).HasMaxLength(50);

            // Regra de Negócio: Alta precisão (28 dígitos totais, 10 casas decimais)
            b.Property(x => x.ExpectedQuantity).HasPrecision(28, 10);
            b.Property(x => x.ExpectedUnitValue).HasPrecision(28, 10);
            b.Property(x => x.ReceivedQuantity).HasPrecision(28, 10);
            b.Property(x => x.UnitNetWeight).HasPrecision(18, 4);
            b.Property(x => x.UnitGrossWeight).HasPrecision(18, 4);

            // Trava de Concorrência (Lock Optimista contra multi-recebimento)
            b.Property(x => x.Version).IsConcurrencyToken();

            b.HasOne(x => x.InboundOrder).WithMany(o => o.Items).HasForeignKey(x => x.InboundOrderId).OnDelete(DeleteBehavior.Cascade);
            b.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.DockLocation).WithMany().HasForeignKey(x => x.DockLocationId).OnDelete(DeleteBehavior.Restrict);

            // Índices de performance para carregar a nota rapidamente no front
            b.HasIndex(x => new { x.InboundOrderId, x.Status });
        });

        builder.Entity<UserCustomer>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.UserId, x.CustomerId }).IsUnique();

            b.HasOne(x => x.User)
             .WithMany(u => u.UserCustomers)
             .HasForeignKey(x => x.UserId)
             .OnDelete(DeleteBehavior.Cascade);

            b.HasOne(x => x.Customer)
             .WithMany()
             .HasForeignKey(x => x.CustomerId)
             .OnDelete(DeleteBehavior.Cascade);
        });

        // ==========================================
        // MÓDULO DE OUTBOUND (EXPEDIÇÃO)
        // ==========================================
        builder.Entity<OutboundOrder>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.OrderNumber).IsRequired().HasMaxLength(50);
            b.Property(x => x.AccessKey).HasMaxLength(44);

            b.Property(x => x.DestinationCnpjCpf).IsRequired().HasMaxLength(14);
            b.Property(x => x.DestinationName).IsRequired().HasMaxLength(150);

            // Gravação do XML longo (PostgreSQL text)
            b.Property(x => x.RawXml).HasColumnType("text");

            // O Número do Pedido não pode repetir dentro da mesma empresa
            b.HasIndex(x => new { x.CompanyId, x.OrderNumber }).IsUnique();

            b.HasOne(x => x.Company).WithMany().HasForeignKey(x => x.CompanyId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne(x => x.DockLocation).WithMany().HasForeignKey(x => x.DockLocationId).OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<OutboundOrderItem>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.SkuCode).IsRequired().HasMaxLength(50);

            // Regra de Ouro: Alta precisão (28 dígitos totais, 10 casas decimais) em todos os "Baldes"
            b.Property(x => x.ExpectedQuantity).HasPrecision(28, 10);
            b.Property(x => x.AllocatedQuantity).HasPrecision(28, 10);
            b.Property(x => x.PickedQuantity).HasPrecision(28, 10);
            b.Property(x => x.PackedQuantity).HasPrecision(28, 10);
            b.Property(x => x.CheckedQuantity).HasPrecision(28, 10);
            b.Property(x => x.UnitValue).HasPrecision(28, 10);
            b.Property(x => x.InboundUnitValue).HasPrecision(28, 10);

            // Trava de Concorrência Otimista (Dois operadores bipando o mesmo item)
            b.Property(x => x.Version).IsConcurrencyToken();

            b.HasOne(x => x.OutboundOrder).WithMany(o => o.Items).HasForeignKey(x => x.OutboundOrderId).OnDelete(DeleteBehavior.Cascade);
            b.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<OutboundItemPack>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.QuantityPerVolume).HasPrecision(28, 10);
            b.Ignore(x => x.TotalQuantity);

            b.HasOne(x => x.OutboundOrder)
                .WithMany()
                .HasForeignKey(x => x.OutboundOrderId)
                .OnDelete(DeleteBehavior.Cascade);

            b.HasOne(x => x.OutboundOrderItem)
                .WithMany()
                .HasForeignKey(x => x.OutboundOrderItemId)
                .OnDelete(DeleteBehavior.Cascade);

            b.HasOne(x => x.PackagingType)
                .WithMany()
                .HasForeignKey(x => x.PackagingTypeId)
                .OnDelete(DeleteBehavior.Restrict);

            b.HasIndex(x => x.OutboundOrderId);
            b.HasIndex(x => x.OutboundOrderItemId);
        });

        builder.Entity<OutboundVolume>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.VolumeLpn).HasMaxLength(100).IsRequired();
            b.Property(x => x.GrossWeight).HasPrecision(18, 3);
            b.Property(x => x.PackedByName).HasMaxLength(150);
            b.Property(x => x.CheckedByName).HasMaxLength(150);
            b.Property(x => x.IsAutoPacked).IsRequired().HasDefaultValue(false);
            b.Property(x => x.IsChecked).IsRequired().HasDefaultValue(false);

            b.HasOne(x => x.PackagingType)
                .WithMany()
                .HasForeignKey(x => x.PackagingTypeId)
                .OnDelete(DeleteBehavior.Restrict);

            b.HasIndex(x => x.OutboundOrderId);
        });

        builder.Entity<OutboundAllocation>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Quantity).HasPrecision(28, 10);
            b.Property(x => x.IsFractional).IsRequired().HasDefaultValue(false);

            b.HasOne(x => x.OutboundOrder).WithMany().HasForeignKey(x => x.OutboundOrderId).OnDelete(DeleteBehavior.Cascade);
            b.HasOne(x => x.OutboundOrderItem).WithMany().HasForeignKey(x => x.OutboundOrderItemId).OnDelete(DeleteBehavior.Cascade);
            b.HasOne(x => x.HandlingUnit).WithMany().HasForeignKey(x => x.HandlingUnitId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.PickedByName).HasMaxLength(150);
            b.Property(x => x.CheckedByName).HasMaxLength(150);
            b.Property(x => x.IsChecked).IsRequired().HasDefaultValue(false);
        });

        builder.Entity<OutboundCheckLog>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.ScannedCode).IsRequired().HasMaxLength(100);
            b.Property(x => x.CheckedByName).IsRequired().HasMaxLength(150);
            b.Property(x => x.Quantity).HasPrecision(28, 10);

            b.HasOne(x => x.OutboundOrder)
                .WithMany()
                .HasForeignKey(x => x.OutboundOrderId)
                .OnDelete(DeleteBehavior.Cascade);

            b.HasOne(x => x.OutboundOrderItem)
                .WithMany()
                .HasForeignKey(x => x.OutboundOrderItemId)
                .OnDelete(DeleteBehavior.Cascade);

            b.HasIndex(x => new { x.OutboundOrderId, x.CreatedAt });
            b.HasIndex(x => new { x.OutboundOrderId, x.ScannedCode });
        });

        // ==========================================
        // MÓDULO FISCAL E NATUREZAS DE OPERAÇÃO
        // ==========================================
        builder.Entity<FiscalOperationRule>(b =>
        {
            b.ToTable("FiscalOperationRules");
            b.HasKey(x => x.Id);

            b.Property(x => x.Description).IsRequired().HasMaxLength(150);
            b.Property(x => x.Finalidade).IsRequired(); // <-- Recomendado
            b.Property(x => x.CfopStateInternal).IsRequired().HasMaxLength(4);
            b.Property(x => x.CfopInterstate).IsRequired().HasMaxLength(4);

            b.Property(x => x.CstCsosnIcms).IsRequired().HasMaxLength(3);
            b.Property(x => x.AliqIcms).HasPrecision(5, 2);
            b.Property(x => x.ReducaoBcIcms).HasPrecision(5, 2);
            b.Property(x => x.MvaIcmsSt).HasPrecision(5, 2);
            b.Property(x => x.ReducaoBcIcmsSt).HasPrecision(5, 2);
            b.Property(x => x.AliqIcmsSt).HasPrecision(5, 2);
            b.Property(x => x.AliqCreditoSimples).HasPrecision(5, 2);

            b.Property(x => x.CstIpi).IsRequired().HasMaxLength(2);
            b.Property(x => x.AliqIpi).HasPrecision(5, 2);

            b.Property(x => x.CstPis).IsRequired().HasMaxLength(2);
            b.Property(x => x.AliqPis).HasPrecision(5, 2);

            b.Property(x => x.CstCofins).IsRequired().HasMaxLength(2);
            b.Property(x => x.AliqCofins).HasPrecision(5, 2);

            b.Property(x => x.CstIbs).HasMaxLength(3);
            b.Property(x => x.AliqIbs).HasPrecision(5, 2);
            b.Property(x => x.CstCbs).HasMaxLength(3);
            b.Property(x => x.AliqCbs).HasPrecision(5, 2);
            b.Property(x => x.ClassificacaoTributaria).HasMaxLength(6);

            b.Property(x => x.AdditionalNotes).HasMaxLength(2000);

            b.HasOne(x => x.Company)
             .WithMany()
             .HasForeignKey(x => x.CompanyId)
             .OnDelete(DeleteBehavior.Restrict);

            b.HasMany(x => x.Exceptions)
             .WithOne(e => e.FiscalOperationRule)
             .HasForeignKey(e => e.FiscalOperationRuleId)
             .OnDelete(DeleteBehavior.Cascade);

            b.HasIndex(x => new { x.CompanyId, x.Description });
        });

        builder.Entity<FiscalOperationRuleException>(b =>
        {
            b.ToTable("FiscalOperationRuleExceptions");
            b.HasKey(x => x.Id);

            b.Property(x => x.SpecificDestinationState).HasMaxLength(2);
            b.Property(x => x.SpecificNcmStart).HasMaxLength(10);
            b.Property(x => x.SpecificOrigin);

            b.Property(x => x.CfopStateInternal).HasMaxLength(4);
            b.Property(x => x.CfopInterstate).HasMaxLength(4);

            b.Property(x => x.CstCsosnIcms).HasMaxLength(3);
            b.Property(x => x.AliqIcms).HasPrecision(5, 2);
            b.Property(x => x.ReducaoBcIcms).HasPrecision(5, 2);
            b.Property(x => x.MvaIcmsSt).HasPrecision(5, 2);
            b.Property(x => x.ReducaoBcIcmsSt).HasPrecision(5, 2);
            b.Property(x => x.AliqIcmsSt).HasPrecision(5, 2);
            b.Property(x => x.AliqCreditoSimples).HasPrecision(5, 2);

            b.Property(x => x.CstIpi).HasMaxLength(2);
            b.Property(x => x.AliqIpi).HasPrecision(5, 2);

            b.Property(x => x.CstPis).HasMaxLength(2);
            b.Property(x => x.AliqPis).HasPrecision(5, 2);

            b.Property(x => x.CstCofins).HasMaxLength(2);
            b.Property(x => x.AliqCofins).HasPrecision(5, 2);

            b.Property(x => x.CstIbs).HasMaxLength(3);
            b.Property(x => x.AliqIbs).HasPrecision(5, 2);
            b.Property(x => x.CstCbs).HasMaxLength(3);
            b.Property(x => x.AliqCbs).HasPrecision(5, 2);
            b.Property(x => x.ClassificacaoTributaria).HasMaxLength(6);

            b.Property(x => x.AdditionalNotes).HasMaxLength(2000);

            b.HasIndex(x => x.FiscalOperationRuleId);
            b.HasIndex(x => new { x.FiscalOperationRuleId, x.SpecificDestinationState, x.SpecificNcmStart, x.SpecificOrigin });
        });

        // ==========================================
        // DOCUMENTOS FISCAIS DA EMPRESA (CompanyFiscalDocuments)
        // ==========================================
        builder.Entity<CompanyFiscalDocument>(b =>
        {
            b.ToTable("CompanyFiscalDocuments");
            b.HasKey(x => x.Id);

            b.Property(x => x.Type).IsRequired();
            b.Property(x => x.Status).IsRequired();

            b.Property(x => x.AccessKey).HasMaxLength(44);
            b.Property(x => x.Protocol).HasMaxLength(30);
            b.Property(x => x.ReturnMessage).HasColumnType("text");
            b.Property(x => x.RawXml).HasColumnType("text");

            // Propriedades computadas
            b.Ignore(x => x.IsNfe);   // <-- Recomendado
            b.Ignore(x => x.IsEvent); // <-- Recomendado

            b.HasOne(x => x.Company)
                .WithMany()
                .HasForeignKey(x => x.CompanyId)
                .OnDelete(DeleteBehavior.Restrict);

            b.HasOne(x => x.OutboundOrder)
                .WithMany()
                .HasForeignKey(x => x.OutboundOrderId)
                .IsRequired(false)
                .OnDelete(DeleteBehavior.Restrict);

            b.HasIndex(x => x.CompanyId);
            b.HasIndex(x => x.OutboundOrderId);
            b.HasIndex(x => x.AccessKey);
            b.HasIndex(x => x.Status);
        });

        builder.Entity<YardAppointment>(b =>
        {
            b.ToTable("YardAppointments");
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.CompanyId, x.ReservationCode }).IsUnique();
            b.HasIndex(x => new { x.CompanyId, x.Status });
            b.HasIndex(x => new { x.CompanyId, x.ScheduledDate });

            b.Property(x => x.ReservationCode).HasMaxLength(30).IsRequired();
            b.Property(x => x.VehiclePlate).HasMaxLength(15);
            b.Property(x => x.VehiclePlateState).HasMaxLength(2);
            b.Property(x => x.DriverName).HasMaxLength(150);
            b.Property(x => x.DriverCpf).HasMaxLength(20);
            b.Property(x => x.CarrierName).HasMaxLength(150);
            b.Property(x => x.CarrierCnpj).HasMaxLength(20);
            b.Property(x => x.AccessKey).HasMaxLength(44);
            b.Property(x => x.InvoiceNumber).HasMaxLength(20);
            b.Property(x => x.InvoiceSerie).HasMaxLength(10);

            b.HasOne(x => x.Company)
                .WithMany()
                .HasForeignKey(x => x.CompanyId)
                .OnDelete(DeleteBehavior.Cascade);

            b.HasOne(x => x.Customer)
                .WithMany()
                .HasForeignKey(x => x.CustomerId)
                .OnDelete(DeleteBehavior.SetNull);

            b.HasOne(x => x.DockLocation)
                .WithMany()
                .HasForeignKey(x => x.DockLocationId)
                .OnDelete(DeleteBehavior.SetNull);

            b.HasOne(x => x.InboundOrder)
                .WithOne(o => o.YardAppointment)
                .HasForeignKey<YardAppointment>(x => x.InboundOrderId)
                .OnDelete(DeleteBehavior.SetNull);

            b.HasOne(x => x.OutboundOrder)
                .WithOne(o => o.YardAppointment)
                .HasForeignKey<YardAppointment>(x => x.OutboundOrderId)
                .OnDelete(DeleteBehavior.SetNull);
        });
    }

    private string? ResolveClientIp()
    {
        var context = _httpContextAccessor.HttpContext;
        if (context is null)
            return null;

        var cfIp = context.Request.Headers["CF-Connecting-IP"].FirstOrDefault();
        if (!string.IsNullOrWhiteSpace(cfIp) && IPAddress.TryParse(cfIp.Trim(), out var parsedCfIp))
        {
            return parsedCfIp.IsIPv4MappedToIPv6
                ? parsedCfIp.MapToIPv4().ToString()
                : parsedCfIp.ToString();
        }

        var remoteIp = context.Connection.RemoteIpAddress;
        if (remoteIp is null)
            return null;

        return remoteIp.IsIPv4MappedToIPv6
            ? remoteIp.MapToIPv4().ToString()
            : remoteIp.ToString();
    }

    public override async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        var userId = _httpContextAccessor.HttpContext?.User?.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? "0";
        var userName = _httpContextAccessor.HttpContext?.User?.FindFirst(ClaimTypes.Name)?.Value ?? "Sistema";
        var clientIp = ResolveClientIp();
        var entries = ChangeTracker.Entries<AuditableEntity>().ToList();
        var auditLogs = new List<AuditLog>();

        foreach (var entry in entries)
        {
            if (entry.State == EntityState.Detached || entry.State == EntityState.Unchanged)
                continue;

            var auditLog = new AuditLog
            {
                EntityName = entry.Entity.GetType().Name,
                EntityId = entry.Entity.Id.ToString(),
                UserId = userId,
                UserName = userName,
                ClientIp = clientIp
            };

            if (entry.State == EntityState.Added)
            {
                entry.Entity.CreatedAt = DateTime.UtcNow;
                auditLog.Action = "Create";

                foreach (var prop in entry.Properties)
                {
                    if (!IgnoredAuditProperties.Contains(prop.Metadata.Name))
                        auditLog.Changes[prop.Metadata.Name] = prop.CurrentValue;
                }
            }
            else if (entry.State == EntityState.Modified)
            {
                entry.Entity.UpdatedAt = DateTime.UtcNow;
                auditLog.Action = "Update";

                foreach (var prop in entry.Properties.Where(p => p.IsModified))
                {
                    if (!IgnoredAuditProperties.Contains(prop.Metadata.Name))
                    {
                        auditLog.Changes[$"{prop.Metadata.Name}_Old"] = prop.OriginalValue;
                        auditLog.Changes[$"{prop.Metadata.Name}_New"] = prop.CurrentValue;
                    }
                }

                if (auditLog.Changes.Count == 0)
                    continue;
            }
            else if (entry.State == EntityState.Deleted)
            {
                auditLog.Action = "Delete";
            }

            auditLogs.Add(auditLog);
        }

        var result = await base.SaveChangesAsync(cancellationToken);

        // Enfileiramento não-bloqueante no Channel
        foreach (var log in auditLogs)
        {
            await _auditChannel.WriteAsync(log, cancellationToken);
        }

        return result;
    }
}