using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Text.Json;
using CoreWMS.Api.Features.Billing.Entities;
using CoreWMS.Api.Features.Identity.Entities;

namespace CoreWMS.Api.Features.Billing.Documents;

public static class BillingCycleHtmlGenerator
{
  private static readonly CultureInfo PtBr = new("pt-BR");

  public static string Generate(BillingCycle cycle, Company? company, DateTime emissaoData, string? logoBase64 = null)
  {
    var customer = cycle.Customer;

    var startDisplay = FormatCycleBoundaryDate(cycle.StartDate);
    var endDisplay = FormatCycleBoundaryDate(cycle.EndDate);

    // 1. Classificação dos itens do ciclo
    var dailyItems = new List<BillingItem>();
    var operationalItems = new List<BillingItem>();
    var manualItems = new List<BillingItem>();

    foreach (var item in cycle.Items)
    {
      if (IsManualItem(item))
      {
        manualItems.Add(item);
      }
      else if (IsDailyItem(item))
      {
        dailyItems.Add(item);
      }
      else
      {
        operationalItems.Add(item);
      }
    }

    decimal dailyTotal = dailyItems.Sum(i => i.ServiceTotal);
    decimal eventsTotal = operationalItems.Sum(i => i.ServiceTotal);
    decimal manualTotal = manualItems.Sum(i => i.ServiceTotal);

    // 2. Consolidação das diárias por NF-e + Serviço + Faixa de Saldo
    var condensedDailies = BuildCondensedDailyRows(dailyItems);

    // 3. Montagem do HTML
    var sb = new StringBuilder();
    sb.Append($@"<!DOCTYPE html>
<html lang=""pt-BR"">
<head>
<meta charset=""utf-8""/>
<meta name=""viewport"" content=""width=device-width, initial-scale=1.0""/>
<title>Extrato de Faturamento - {cycle.ReferenceMonth} - {customer?.CorporateName}</title>
<style>
  @page {{
    size: A4 portrait;
    margin: 8mm;
  }}
  *, *::before, *::after {{
    box-sizing: border-box;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }}
  body {{
    margin: 0;
    padding: 0;
    font-family: -apple-system, BlinkMacSystemFont, ""Segoe UI"", Roboto, Helvetica, Arial, sans-serif;
    color: #0f172a;
    background: #e2e8f0;
    font-size: 11px;
  }}

  .no-print-bar {{
    position: fixed;
    top: 0; left: 0; right: 0;
    height: 48px;
    background: #0f172a;
    color: #ffffff;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 20px;
    z-index: 9999;
    box-shadow: 0 2px 10px rgba(0,0,0,0.3);
  }}
  .no-print-bar .title {{
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.3px;
  }}
  .no-print-bar .actions {{
    display: flex;
    gap: 8px;
  }}
  .btn-print {{
    background: #2563eb;
    color: #ffffff;
    border: none;
    padding: 7px 18px;
    font-size: 12px;
    font-weight: 700;
    border-radius: 6px;
    cursor: pointer;
  }}
  .btn-print:hover {{ background: #1d4ed8; }}
  .btn-close {{
    background: #334155;
    color: #ffffff;
    border: none;
    padding: 7px 14px;
    font-size: 12px;
    font-weight: 600;
    border-radius: 6px;
    cursor: pointer;
  }}
  .btn-close:hover {{ background: #475569; }}

  .statement-sheet {{
    width: 200mm;
    margin: 64px auto 30px auto;
    background: #ffffff;
    padding: 14mm 12mm;
    box-shadow: 0 4px 15px rgba(0,0,0,0.15);
    border-radius: 4px;
    min-height: 285mm;
  }}

  .header-table {{
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 12px;
  }}
  .header-table td {{
    vertical-align: top;
  }}
  .doc-title {{
    font-size: 16px;
    font-weight: 800;
    color: #1e3a8a;
    letter-spacing: -0.3px;
    margin: 0;
  }}
  .doc-subtitle {{
    font-size: 10px;
    color: #64748b;
    margin: 2px 0 0 0;
  }}
  .period-badge {{
    text-align: right;
    font-size: 11px;
    color: #1e293b;
  }}

  .meta-grid {{
    display: flex;
    justify-content: space-between;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    padding: 8px 12px;
    margin-bottom: 14px;
  }}
  .meta-col {{
    display: flex;
    flex-direction: column;
    gap: 3px;
  }}
  .meta-label {{
    font-size: 9px;
    text-transform: uppercase;
    font-weight: 700;
    color: #64748b;
  }}
  .meta-value {{
    font-size: 11px;
    font-weight: 600;
    color: #0f172a;
  }}

  .summary-cards {{
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    margin-bottom: 16px;
  }}
  .card-box {{
    border-radius: 6px;
    padding: 8px 10px;
    border: 1px solid #e2e8f0;
  }}
  .card-total {{ background: #f0fdf4; border-color: #bbf7d0; }}
  .card-total .card-label {{ color: #166534; }}
  .card-total .card-value {{ color: #15803d; }}

  .card-daily {{ background: #faf5ff; border-color: #e9d5ff; }}
  .card-daily .card-label {{ color: #6b21a8; }}
  .card-daily .card-value {{ color: #7e22ce; }}

  .card-events {{ background: #eff6ff; border-color: #bfdbfe; }}
  .card-events .card-label {{ color: #1e40af; }}
  .card-events .card-value {{ color: #2563eb; }}

  .card-manual {{ background: #fffbeb; border-color: #fde68a; }}
  .card-manual .card-label {{ color: #92400e; }}
  .card-manual .card-value {{ color: #b45309; }}

  .card-label {{
    font-size: 8px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.3px;
  }}
  .card-value {{
    font-size: 14px;
    font-weight: 800;
    font-family: monospace;
    margin-top: 3px;
  }}

  .section-title {{
    font-size: 11px;
    font-weight: 800;
    color: #1e293b;
    text-transform: uppercase;
    letter-spacing: 0.4px;
    margin: 18px 0 8px 0;
    padding-bottom: 4px;
    border-bottom: 2px solid #cbd5e1;
  }}

  .data-table {{
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 10px;
  }}
  .data-table th {{
    background: #1e3a8a;
    color: #ffffff;
    font-size: 8.5px;
    font-weight: 700;
    text-transform: uppercase;
    padding: 5px 7px;
    border: 1px solid #1e3a8a;
  }}
  .data-table td {{
    padding: 5px 7px;
    border: 1px solid #e2e8f0;
    font-size: 9.5px;
  }}
  .data-table tr:nth-child(even) td {{
    background: #f8fafc;
  }}
  .text-right {{ text-align: right; }}
  .text-center {{ text-align: center; }}
  .font-mono {{ font-family: monospace; }}
  .font-bold {{ font-weight: 700; }}

  .tfoot-row td {{
    background: #e2e8f0 !important;
    font-weight: 800;
    font-size: 10px;
    border-top: 2px solid #cbd5e1;
  }}

  .grand-total-box {{
    margin-top: 16px;
    background: #0f172a;
    color: #ffffff;
    border-radius: 6px;
    padding: 10px 14px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }}

  .badge-tag {{
    display: inline-block;
    background: #e0f2fe;
    color: #0369a1;
    border: 1px solid #bae6fd;
    border-radius: 4px;
    padding: 1px 5px;
    font-size: 8.5px;
    font-family: monospace;
    font-weight: 700;
  }}
  .badge-storage {{ background: #f3e8ff; color: #6b21a8; border-color: #d8b4fe; }}
  .badge-advalorem {{ background: #ecfdf5; color: #047857; border-color: #a7f3d0; }}
  .badge-manual {{ background: #fef3c7; color: #92400e; border-color: #fde68a; }}

  .empty-note {{
    padding: 10px;
    text-align: center;
    color: #64748b;
    font-style: italic;
    font-size: 10px;
    border: 1px dashed #cbd5e1;
    border-radius: 6px;
  }}

  .footer-bar {{
    margin-top: 20px;
    padding-top: 8px;
    border-top: 1px solid #e2e8f0;
    display: flex;
    justify-content: space-between;
    font-size: 8px;
    color: #64748b;
  }}

  @media print {{
    body {{ background: #ffffff; }}
    .no-print-bar {{ display: none !important; }}
    .statement-sheet {{
      width: 100%;
      margin: 0;
      padding: 0;
      box-shadow: none;
      min-height: auto;
    }}
    .data-table th {{
      background: #1e3a8a !important;
      color: #ffffff !important;
    }}
  }}
</style>
</head>
<body>

<div class=""no-print-bar"">
  <div class=""title"">
    <span>📄 Extrato de Faturamento &bull; {cycle.ReferenceMonth} &bull; {customer?.CorporateName}</span>
  </div>
  <div class=""actions"">
    <button class=""btn-print"" onclick=""window.print()"">🖨️ Imprimir / Salvar PDF (Ctrl+P)</button>
    <button class=""btn-close"" onclick=""window.close()"">Fechar</button>
  </div>
</div>

<div class=""statement-sheet"">
  <!-- CABEÇALHO -->
  <table class=""header-table"">
    <tr>
      <td>
        <h1 class=""doc-title"">EXTRATO DE FATURAMENTO LOGÍSTICO</h1>
        <p class=""doc-subtitle"">Armazenagem Geral, Custódia 3PL &amp; Movimentação Operacional</p>
      </td>
      <td class=""period-badge"">
        <div style=""font-size: 13px; font-weight: 800; color: #1e3a8a;"">Competência: {cycle.ReferenceMonth}</div>
        <div style=""color: #64748b; font-size: 10px; margin-top: 2px;"">Período: {startDisplay} a {endDisplay}</div>
      </td>
    </tr>
  </table>

  <!-- DADOS DA CONTA E DEPOSITANTE -->
  <div class=""meta-grid"">
    <div class=""meta-col"">
      <span class=""meta-label"">Depositante</span>
      <span class=""meta-value"">{customer?.CorporateName ?? "Não Informado"}</span>
      <span style=""font-size: 9px; color: #64748b; font-family: monospace;"">CNPJ: {FormatCnpj(customer?.Cnpj)}</span>
    </div>
    <div class=""meta-col"">
      <span class=""meta-label"">Armazém Geral</span>
      <span class=""meta-value"">{company?.CorporateName ?? "CoreWMS Logística"}</span>
      <span style=""font-size: 9px; color: #64748b; font-family: monospace;"">CNPJ: {FormatCnpj(company?.Cnpj)}</span>
    </div>
    <div class=""meta-col"" style=""text-align: right;"">
      <span class=""meta-label"">Status da Fatura</span>
      <span class=""meta-value"" style=""color: {(cycle.Status == BillingStatus.Draft ? "#16a34a" : "#475569")};"">
        {(cycle.Status == BillingStatus.Draft ? "🟢 Em Aberto (Acumulando)" : "🔒 Fatura Fechada")}
      </span>
      <span style=""font-size: 9px; color: #64748b;"">Emissão: {emissaoData:dd/MM/yyyy HH:mm}</span>
    </div>
  </div>

  <!-- CARDS INDICADORES -->
  <div class=""summary-cards"">
    <div class=""card-box card-total"">
      <div class=""card-label"">Total da Fatura</div>
      <div class=""card-value"">R$ {cycle.TotalAmount.ToString("N2", PtBr)}</div>
    </div>
    <div class=""card-box card-daily"">
      <div class=""card-label"">Diárias (Armaz. / Seguro)</div>
      <div class=""card-value"">R$ {dailyTotal.ToString("N2", PtBr)}</div>
    </div>
    <div class=""card-box card-events"">
      <div class=""card-label"">Eventos Operacionais</div>
      <div class=""card-value"">R$ {eventsTotal.ToString("N2", PtBr)}</div>
    </div>
    <div class=""card-box card-manual"">
      <div class=""card-label"">Lançamentos Avulsos</div>
      <div class=""card-value"">R$ {manualTotal.ToString("N2", PtBr)}</div>
    </div>
  </div>

  <!-- SEÇÃO 1: DIÁRIAS CONSOLIDADAS POR NOTA FISCAL E FAIXA DE SALDO -->
  <div class=""section-title"">1. Diárias Consolidadas por Nota Fiscal (Armazenagem &amp; Ad Valorem)</div>");

    if (condensedDailies.Count == 0)
    {
      sb.Append(@"<div class=""empty-note"">Nenhuma diária de armazenagem ou seguro apurada neste ciclo.</div>");
    }
    else
    {
      sb.Append(@"
  <table class=""data-table"">
    <thead>
      <tr>
        <th style=""text-align: left; width: 70px;"">NF-e</th>
        <th style=""text-align: left; width: 135px;"">Serviço</th>
        <th style=""text-align: center; width: 105px;"">Período Apurado</th>
        <th class=""text-center"" style=""width: 45px;"">Dias</th>
        <th style=""text-align: left;"">Embalagens (Dia)</th>
        <th class=""text-right"" style=""width: 75px;"">Total Diárias</th>
        <th class=""text-right"" style=""width: 90px;"">Tarifa Unit.</th>
        <th class=""text-right"" style=""width: 85px;"">Valor Cobrado</th>
      </tr>
    </thead>
    <tbody>");

      foreach (var row in condensedDailies)
      {
        string badgeClass = row.IsAdValorem ? "badge-advalorem" : "badge-storage";
        string periodStr = row.StartDate.Date == row.EndDate.Date
            ? $"{row.StartDate:dd/MM/yyyy}"
            : $"{row.StartDate:dd/MM} a {row.EndDate:dd/MM/yyyy}";

        sb.Append($@"
      <tr>
        <td class=""font-mono font-bold"" style=""color: #1e3a8a;"">{row.NfeNumber}</td>
        <td><span class=""badge-tag {badgeClass}"">{row.ServiceName}</span></td>
        <td class=""text-center font-mono"" style=""color: #475569;"">{periodStr}</td>
        <td class=""text-center font-mono font-bold"">{row.DaysCount}</td>
        <td class=""font-mono"" style=""color: #334155;"">{row.PackagingSummary}</td>
        <td class=""text-right font-mono font-bold"">{row.TotalDailies.ToString("N0", PtBr)}</td>
        <td class=""text-right font-mono"" style=""color: #1e40af;"">{FormatUnitRate(row.UnitRate)}</td>
        <td class=""text-right font-mono font-bold"" style=""color: #15803d;"">R$ {row.TotalAmount.ToString("N2", PtBr)}</td>
      </tr>");
      }

      sb.Append($@"
    </tbody>
    <tfoot>
      <tr class=""tfoot-row"">
        <td colspan=""5"">SUBTOTAL DIÁRIAS ({condensedDailies.Count} período(s) consolidado(s))</td>
        <td class=""text-right font-mono"">{condensedDailies.Sum(r => r.TotalDailies).ToString("N0", PtBr)}</td>
        <td></td>
        <td class=""text-right font-mono"" style=""color: #6b21a8;"">R$ {dailyTotal.ToString("N2", PtBr)}</td>
      </tr>
    </tfoot>
  </table>");
    }

    // SEÇÃO 2: EVENTOS OPERACIONAIS (ENTRADAS, SAÍDAS E MOVIMENTAÇÃO)
    sb.Append(@"
  <div class=""section-title"" style=""margin-top: 20px;"">2. Eventos Operacionais (Entradas, Saídas &amp; Movimentação)</div>");

    if (operationalItems.Count == 0)
    {
      sb.Append(@"<div class=""empty-note"">Nenhum evento operacional registrado neste ciclo.</div>");
    }
    else
    {
      sb.Append(@"
  <table class=""data-table"">
    <thead>
      <tr>
        <th style=""text-align: center; width: 75px;"">Data Ref</th>
        <th style=""text-align: left; width: 95px;"">Documento</th>
        <th style=""text-align: left; width: 155px;"">Serviço / Operação</th>
        <th style=""text-align: left;"">Embalagens &amp; Detalhe</th>
        <th class=""text-right"" style=""width: 60px;"">Volumes</th>
        <th class=""text-right"" style=""width: 90px;"">Tarifa Unit.</th>
        <th class=""text-right"" style=""width: 85px;"">Valor Cobrado</th>
      </tr>
    </thead>
    <tbody>");

      foreach (var item in operationalItems.OrderBy(i => i.ChargeDate).ThenBy(i => i.DocumentNumber).ThenBy(i => i.Description))
      {
        var docLabel = !string.IsNullOrWhiteSpace(item.DocumentNumber)
            ? item.DocumentNumber
            : (item.DocumentType ?? "Operacional");

        var packs = ParseAndAggregateRows(item.StatementDataJson, item.QuantityTotal, item.ServiceTotal, isAdValorem: false);

        foreach (var p in packs)
        {
          sb.Append($@"
      <tr>
        <td class=""text-center font-mono"" style=""color: #475569;"">{item.ChargeDate:dd/MM/yyyy}</td>
        <td class=""font-mono font-bold"" style=""color: #334155;"">{docLabel}</td>
        <td style=""font-size: 9.5px;"">{item.Description ?? item.BillingService?.Name ?? "-"}</td>
        <td class=""font-mono"">{p.VolumeCount.ToString("N0", PtBr)} {p.PackagingCode} <span style=""font-size: 8.5px; color: #64748b;"">({p.Description})</span></td>
        <td class=""text-right font-mono font-bold"">{p.VolumeCount.ToString("N0", PtBr)}</td>
        <td class=""text-right font-mono"" style=""color: #1e40af;"">{FormatUnitRate(p.UnitValue)}</td>
        <td class=""text-right font-mono font-bold"" style=""color: #15803d;"">R$ {p.TotalValue.ToString("N2", PtBr)}</td>
      </tr>");
        }
      }

      sb.Append($@"
    </tbody>
    <tfoot>
      <tr class=""tfoot-row"">
        <td colspan=""6"">SUBTOTAL EVENTOS OPERACIONAIS ({operationalItems.Count} evento(s))</td>
        <td class=""text-right font-mono"" style=""color: #1e40af;"">R$ {eventsTotal.ToString("N2", PtBr)}</td>
      </tr>
    </tfoot>
  </table>");
    }

    // SEÇÃO 3: LANÇAMENTOS AVULSOS / MANUAIS (exibida apenas quando houver)
    if (manualItems.Count > 0)
    {
      sb.Append(@"
  <div class=""section-title"" style=""margin-top: 20px;"">3. Lançamentos Avulsos / Extras</div>
  <table class=""data-table"">
    <thead>
      <tr>
        <th style=""text-align: center; width: 75px;"">Data Ref</th>
        <th style=""text-align: left; width: 140px;"">Serviço</th>
        <th style=""text-align: left;"">Descrição / Observação</th>
        <th class=""text-right"" style=""width: 65px;"">Qtd</th>
        <th class=""text-right"" style=""width: 85px;"">Valor Cobrado</th>
      </tr>
    </thead>
    <tbody>");

      foreach (var item in manualItems.OrderBy(i => i.ChargeDate))
      {
        var notes = !string.IsNullOrWhiteSpace(item.ManualNotes)
            ? $"{item.Description} — {item.ManualNotes}"
            : item.Description;

        sb.Append($@"
      <tr>
        <td class=""text-center font-mono"" style=""color: #475569;"">{item.ChargeDate:dd/MM/yyyy}</td>
        <td><span class=""badge-tag badge-manual"">{item.BillingService?.Name ?? "Avulso"}</span></td>
        <td>{notes}</td>
        <td class=""text-right font-mono"">{item.QuantityTotal.ToString("N2", PtBr)}</td>
        <td class=""text-right font-mono font-bold"" style=""color: #15803d;"">R$ {item.ServiceTotal.ToString("N2", PtBr)}</td>
      </tr>");
      }

      sb.Append($@"
    </tbody>
    <tfoot>
      <tr class=""tfoot-row"">
        <td colspan=""4"">SUBTOTAL LANÇAMENTOS AVULSOS</td>
        <td class=""text-right font-mono"" style=""color: #b45309;"">R$ {manualTotal.ToString("N2", PtBr)}</td>
      </tr>
    </tfoot>
  </table>");
    }

    // TOTAL GERAL
    sb.Append($@"
  <div class=""grand-total-box"">
    <span style=""font-size: 11px; font-weight: 800; letter-spacing: 0.4px;"">TOTAL FATURADO NO CICLO ({cycle.ReferenceMonth})</span>
    <span class=""font-mono"" style=""font-size: 15px; font-weight: 800; color: #4ade80;"">R$ {cycle.TotalAmount.ToString("N2", PtBr)}</span>
  </div>

  <!-- RODAPÉ -->
  <div class=""footer-bar"">
    <span>Documento auxiliar para simples conferência e faturamento. Emitido por CoreWMS.</span>
    <span>Emissão: {emissaoData:dd/MM/yyyy HH:mm:ss}</span>
  </div>
</div>

</body>
</html>");

    return sb.ToString();
  }

  public static bool IsManualItem(BillingItem item)
  {
    return item.DocumentType?.Equals("Manual", StringComparison.OrdinalIgnoreCase) == true ||
           (!item.DocumentId.HasValue && string.IsNullOrWhiteSpace(item.StatementDataJson) && item.DocumentType != "Diária de Estoque");
  }

  public static bool IsDailyItem(BillingItem item)
  {
    if (IsManualItem(item)) return false;
    if (item.BillingService?.Type == BillingServiceType.Automatic_Daily) return true;

    var desc = (item.Description ?? "").ToLowerInvariant();
    return desc.Contains("armazenagem") ||
           desc.Contains("ad valorem") ||
           desc.Contains("ad-valorem") ||
           desc.Contains("seguro") ||
           item.DocumentType == "Diária de Estoque";
  }

  public static bool IsAdValoremItem(BillingItem item)
  {
    var text = $"{item.Description} {item.BillingService?.Name}".ToLowerInvariant();
    return text.Contains("ad valorem") || text.Contains("ad-valorem") || text.Contains("seguro");
  }

  /// <summary>
  /// Agrupa diárias por NF-e + Serviço e quebra em faixas contíguas sempre que o saldo de volumes mudar.
  /// A coluna PackagingSummary exibe o saldo diário daquele período (ex: "3 PLT"), e TotalDailies o acumulado (ex: 12).
  /// </summary>
  public static List<CondensedDailyRowDto> BuildCondensedDailyRows(IEnumerable<BillingItem> dailyItems)
  {
    var result = new List<CondensedDailyRowDto>();

    var groups = dailyItems
        .GroupBy(i => new
        {
          Nfe = !string.IsNullOrWhiteSpace(i.DocumentNumber) ? i.DocumentNumber.Trim() : "Consolidado",
          ServiceId = i.BillingServiceId,
          ServiceName = i.BillingService?.Name ?? i.Description ?? "Diária"
        })
        .OrderBy(g => g.Key.Nfe, StringComparer.OrdinalIgnoreCase)
        .ThenBy(g => g.Key.ServiceName, StringComparer.OrdinalIgnoreCase);

    foreach (var g in groups)
    {
      var ordered = g.OrderBy(x => x.ChargeDate.Date).ToList();
      var isAdValorem = ordered.Any(IsAdValoremItem);
      var ranges = new List<CondensedDailyRowDto>();

      foreach (var item in ordered)
      {
        var packs = ParseAndAggregateRows(item.StatementDataJson, item.QuantityTotal, item.ServiceTotal, isAdValorem);
        var dailyVolume = item.QuantityTotal;
        var dailyAmount = item.ServiceTotal;

        var packSignature = string.Join("|", packs
            .OrderBy(p => p.PackagingCode, StringComparer.OrdinalIgnoreCase)
            .Select(p => $"{p.PackagingCode}:{p.VolumeCount.ToString(CultureInfo.InvariantCulture)}"));

        var dailyPackagingSummary = packs.Count > 0
            ? string.Join(", ", packs.Select(p => $"{p.VolumeCount.ToString("N0", PtBr)} {p.PackagingCode}"))
            : $"{dailyVolume.ToString("N0", PtBr)} VOL";

        var unitRate = packs.FirstOrDefault(p => p.UnitValue > 0)?.UnitValue ?? 0m;
        if (unitRate == 0 && dailyVolume > 0)
        {
          unitRate = dailyAmount / dailyVolume;
        }

        var last = ranges.LastOrDefault();
        var canMerge = last != null &&
                       (item.ChargeDate.Date - last.EndDate.Date).Days == 1 &&
                       last.DailyVolume == dailyVolume &&
                       Math.Abs(last.DailyAmount - dailyAmount) < 0.0001m &&
                       last.PackSignature == packSignature;

        if (canMerge && last != null)
        {
          last.EndDate = item.ChargeDate;
          last.DaysCount += 1;
          last.TotalDailies += dailyVolume;
          last.TotalAmount += dailyAmount;
        }
        else
        {
          ranges.Add(new CondensedDailyRowDto
          {
            NfeNumber = g.Key.Nfe,
            ServiceName = g.Key.ServiceName,
            IsAdValorem = isAdValorem,
            StartDate = item.ChargeDate,
            EndDate = item.ChargeDate,
            DaysCount = 1,
            DailyVolume = dailyVolume,
            DailyAmount = dailyAmount,
            TotalDailies = dailyVolume,
            UnitRate = unitRate,
            TotalAmount = dailyAmount,
            PackagingSummary = dailyPackagingSummary,
            PackSignature = packSignature
          });
        }
      }

      result.AddRange(ranges);
    }

    return result;
  }

  private static string FormatCycleBoundaryDate(DateTime dt)
  {
    if (dt.TimeOfDay == TimeSpan.Zero || dt.TimeOfDay >= new TimeSpan(23, 59, 0))
      return dt.ToString("dd/MM/yyyy");

    var tz = GetBrasiliaTimeZone();
    var local = TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(dt, DateTimeKind.Utc), tz);
    return local.ToString("dd/MM/yyyy");
  }

  private static string FormatCnpj(string? cnpj)
  {
    if (string.IsNullOrWhiteSpace(cnpj)) return "-";
    var c = new string(cnpj.Where(char.IsDigit).ToArray());
    if (c.Length != 14) return cnpj;
    return $"{c[..2]}.{c.Substring(2, 3)}.{c.Substring(5, 3)}/{c.Substring(8, 4)}-{c.Substring(12, 2)}";
  }

  public static string FormatUnitRate(decimal value)
  {
    if (value == 0) return "R$ 0,00";
    string formatted = value.ToString("0.00##########", PtBr);
    return $"R$ {formatted}";
  }

  public static List<DetailedStatementRowDto> ParseAndAggregateRows(string? statementJson, decimal fallbackQty, decimal fallbackAmount, bool isAdValorem)
  {
    if (string.IsNullOrWhiteSpace(statementJson))
    {
      decimal calcUnit = fallbackQty > 0 ? (fallbackAmount / fallbackQty) : fallbackAmount;
      return new List<DetailedStatementRowDto>
            {
                new()
                {
                    PackagingCode = "VOL",
                    Description = "Volume Operacional",
                    VolumeCount = fallbackQty > 0 ? fallbackQty : 1,
                    BaseCalculation = isAdValorem ? fallbackAmount : 0,
                    UnitValue = calcUnit,
                    TotalValue = fallbackAmount
                }
            };
    }

    try
    {
      using var doc = JsonDocument.Parse(statementJson);
      var root = doc.RootElement;

      if (root.ValueKind == JsonValueKind.Array)
      {
        var grouped = new Dictionary<string, DetailedStatementRowDto>();

        foreach (var elem in root.EnumerateArray())
        {
          string code = elem.TryGetProperty("TIPO_VOLUME", out var p) ? p.GetString() ?? "VOL" : "VOL";
          code = code.Trim().ToUpper();

          decimal vol = elem.TryGetProperty("VOLUME", out var v) && v.TryGetDecimal(out var vVal) ? vVal : 1m;
          decimal tot = elem.TryGetProperty("VALOR_TOTAL", out var t) && t.TryGetDecimal(out var tVal) ? tVal :
                       (elem.TryGetProperty("VALOR_DIARIA", out var d) && d.TryGetDecimal(out var dVal) ? dVal : 0m);

          decimal unit = elem.TryGetProperty("VALOR_UNITARIO", out var u) && u.TryGetDecimal(out var uVal) ? uVal : 0m;
          decimal baseCalc = elem.TryGetProperty("BASE_CALCULO", out var b) && b.TryGetDecimal(out var bVal) ? bVal : 0m;

          if (baseCalc == 0 && isAdValorem && unit > 0)
            baseCalc = tot / unit;

          if (unit == 0 && vol > 0 && tot > 0)
            unit = tot / vol;

          string desc = elem.TryGetProperty("DESCRICAO", out var descProp) ? descProp.GetString() ?? "" : "";
          if (string.IsNullOrWhiteSpace(desc))
            desc = code == "PLT" ? "Palete" : (code == "CX" ? "Caixa" : (code == "UN" ? "Unidade" : "Volume"));

          if (!grouped.ContainsKey(code))
          {
            grouped[code] = new DetailedStatementRowDto
            {
              PackagingCode = code,
              Description = desc,
              VolumeCount = 0,
              BaseCalculation = 0,
              UnitValue = unit,
              TotalValue = 0
            };
          }

          grouped[code].VolumeCount += vol;
          grouped[code].TotalValue += tot;
          grouped[code].BaseCalculation += baseCalc;
          if (unit > 0) grouped[code].UnitValue = unit;
        }

        return grouped.Values.ToList();
      }
    }
    catch { }

    return new List<DetailedStatementRowDto>
        {
            new()
            {
                PackagingCode = "VOL",
                Description = "Volume Operacional",
                VolumeCount = fallbackQty > 0 ? fallbackQty : 1,
                BaseCalculation = isAdValorem ? fallbackAmount : 0,
                UnitValue = fallbackAmount,
                TotalValue = fallbackAmount
            }
        };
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

  public class CondensedDailyRowDto
  {
    public string NfeNumber { get; set; } = "";
    public string ServiceName { get; set; } = "";
    public bool IsAdValorem { get; set; }
    public DateTime StartDate { get; set; }
    public DateTime EndDate { get; set; }
    public int DaysCount { get; set; }
    public decimal DailyVolume { get; set; }
    public decimal DailyAmount { get; set; }
    public decimal TotalDailies { get; set; }
    public decimal UnitRate { get; set; }
    public decimal TotalAmount { get; set; }
    public string PackagingSummary { get; set; } = "";
    internal string PackSignature { get; set; } = "";
  }

  public class DetailedStatementRowDto
  {
    public string PackagingCode { get; set; } = "VOL";
    public string Description { get; set; } = "";
    public decimal VolumeCount { get; set; }
    public decimal BaseCalculation { get; set; }
    public decimal UnitValue { get; set; }
    public decimal TotalValue { get; set; }
  }
}