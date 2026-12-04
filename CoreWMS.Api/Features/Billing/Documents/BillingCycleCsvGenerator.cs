using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using CoreWMS.Api.Features.Billing.Entities;

namespace CoreWMS.Api.Features.Billing.Documents;

public static class BillingCycleCsvGenerator
{
    private static readonly CultureInfo PtBr = new("pt-BR");

    public static byte[] Generate(BillingCycle cycle)
    {
        using var memoryStream = new MemoryStream();
        // UTF-8 com BOM: Permite que o Excel abra os acentos em português sem falhas de encoding
        using var writer = new StreamWriter(memoryStream, new UTF8Encoding(encoderShouldEmitUTF8Identifier: true));

        // Cabeçalho Oficial
        writer.WriteLine(string.Join(";", new[]
        {
            "CATEGORIA",
            "COMPETENCIA",
            "CLIENTE",
            "CNPJ_CLIENTE",
            "DATA_INICIO",
            "DATA_FIM",
            "DIAS_APURADOS",
            "TIPO_DOCUMENTO",
            "NUMERO_DOCUMENTO",
            "SERVICO",
            "DESCRICAO_OPERACAO",
            "EMBALAGENS",
            "QUANTIDADE_TOTAL_DIARIAS",
            "TARIFA_UNITARIA_RS",
            "VALOR_TOTAL_RS",
            "OBSERVACOES"
        }));

        var customerName = cycle.Customer?.CorporateName ?? "N/A";
        var customerCnpj = cycle.Customer?.Cnpj ?? "";

        var dailyItems = new List<BillingItem>();
        var operationalItems = new List<BillingItem>();
        var manualItems = new List<BillingItem>();

        foreach (var item in cycle.Items)
        {
            if (BillingCycleHtmlGenerator.IsManualItem(item))
                manualItems.Add(item);
            else if (BillingCycleHtmlGenerator.IsDailyItem(item))
                dailyItems.Add(item);
            else
                operationalItems.Add(item);
        }

        // 1. Diárias Consolidadas por NF-e + Serviço
        var condensedDailies = BillingCycleHtmlGenerator.BuildCondensedDailyRows(dailyItems);
        foreach (var row in condensedDailies)
        {
            var rowFields = new[]
            {
                "DIARIA_CONSOLIDADA",
                cycle.ReferenceMonth,
                EscapeCsv(customerName),
                EscapeCsv(customerCnpj),
                row.StartDate.ToString("yyyy-MM-dd"),
                row.EndDate.ToString("yyyy-MM-dd"),
                row.DaysCount.ToString(CultureInfo.InvariantCulture),
                "NF-e Entrada",
                EscapeCsv(row.NfeNumber),
                EscapeCsv(row.ServiceName),
                EscapeCsv($"{row.ServiceName} (NF #{row.NfeNumber})"),
                EscapeCsv(row.PackagingSummary),
                row.TotalDailies.ToString("N0", PtBr),
                row.UnitRate.ToString("0.00##########", PtBr),
                row.TotalAmount.ToString("N2", PtBr),
                EscapeCsv($"Consolidado de {row.DaysCount} dia(s) apurado(s)")
            };

            writer.WriteLine(string.Join(";", rowFields));
        }

        // 2. Eventos Operacionais (Entradas, Saídas e Movimentação)
        var orderedOperational = operationalItems
            .OrderBy(i => i.ChargeDate)
            .ThenBy(i => i.DocumentNumber)
            .ThenBy(i => i.Description);

        foreach (var item in orderedOperational)
        {
            var packs = BillingCycleHtmlGenerator.ParseAndAggregateRows(
                item.StatementDataJson,
                item.QuantityTotal,
                item.ServiceTotal,
                isAdValorem: false
            );

            var docNum = !string.IsNullOrWhiteSpace(item.DocumentNumber) ? item.DocumentNumber : "Operacional";
            var serviceName = item.BillingService?.Name ?? (item.DocumentType ?? "Serviço");
            var dateStr = item.ChargeDate.ToString("yyyy-MM-dd");

            foreach (var p in packs)
            {
                var rowFields = new[]
                {
                    "EVENTO_OPERACIONAL",
                    cycle.ReferenceMonth,
                    EscapeCsv(customerName),
                    EscapeCsv(customerCnpj),
                    dateStr,
                    dateStr,
                    "1",
                    EscapeCsv(item.DocumentType ?? "Operacional"),
                    EscapeCsv(docNum),
                    EscapeCsv(serviceName),
                    EscapeCsv(item.Description ?? serviceName),
                    EscapeCsv($"{p.VolumeCount.ToString("N0", PtBr)} {p.PackagingCode} ({p.Description})"),
                    p.VolumeCount.ToString("N0", PtBr),
                    p.UnitValue.ToString("0.00##########", PtBr),
                    p.TotalValue.ToString("N2", PtBr),
                    EscapeCsv(item.ManualNotes ?? "")
                };

                writer.WriteLine(string.Join(";", rowFields));
            }
        }

        // 3. Lançamentos Avulsos / Manuais
        foreach (var item in manualItems.OrderBy(i => i.ChargeDate))
        {
            var serviceName = item.BillingService?.Name ?? "Avulso";
            var dateStr = item.ChargeDate.ToString("yyyy-MM-dd");
            var unitRate = item.QuantityTotal > 0 ? item.ServiceTotal / item.QuantityTotal : item.ServiceTotal;

            var rowFields = new[]
            {
                "AVULSO",
                cycle.ReferenceMonth,
                EscapeCsv(customerName),
                EscapeCsv(customerCnpj),
                dateStr,
                dateStr,
                "1",
                "Manual",
                EscapeCsv(item.DocumentNumber ?? "-"),
                EscapeCsv(serviceName),
                EscapeCsv(item.Description ?? serviceName),
                "-",
                item.QuantityTotal.ToString("N2", PtBr),
                unitRate.ToString("0.00##########", PtBr),
                item.ServiceTotal.ToString("N2", PtBr),
                EscapeCsv(item.ManualNotes ?? "")
            };

            writer.WriteLine(string.Join(";", rowFields));
        }

        writer.Flush();
        return memoryStream.ToArray();
    }

    private static string EscapeCsv(string? field)
    {
        if (string.IsNullOrEmpty(field)) return "";
        if (field.Contains(';') || field.Contains('"') || field.Contains('\n') || field.Contains('\r'))
        {
            return $"\"{field.Replace("\"", "\"\"")}\"";
        }
        return field;
    }
}