import React, { useState, useMemo } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ChevronDown, ChevronRight, Package, CalendarRange, Layers } from 'lucide-react';
import {
    formatDatePtBr,
    formatCurrency,
    formatUnitRate,
    formatNumber,
    consolidateDailyItems
} from './billingUtils';

export default function VisaoPorNfeTab({
    nfes,
    expandedNfeKeys,
    toggleNfeExpand
}) {
    const [expandedDailyKeys, setExpandedDailyKeys] = useState([]);

    const toggleDailyExpand = (key) => {
        setExpandedDailyKeys(prev =>
            prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
        );
    };

    const enrichedNfes = useMemo(() => {
        if (!nfes || nfes.length === 0) return [];

        return nfes.map(nfeGroup => {
            const normalizedItems = (nfeGroup.occurrences || []).map(occ => ({
                ...occ,
                chargeDate: occ.date,
                quantityTotal: occ.volume,
                serviceTotal: occ.amount,
                serviceName: occ.type,
                billingServiceId: occ.type,
                documentNumber: nfeGroup.nfeNumber
            }));

            const { consolidatedDailies, otherItems } = consolidateDailyItems(normalizedItems);

            // Achata cada faixa de saldo em um registro próprio na tabela
            const dailyRangeRows = consolidatedDailies.flatMap(daily =>
                (daily.ranges || []).map((range, idx) => ({
                    rowKey: `${nfeGroup.nfeNumber}_${daily.id}_${idx}`,
                    serviceName: daily.serviceName,
                    isAdValorem: daily.isAdValorem,
                    startDate: range.startDate,
                    endDate: range.endDate,
                    daysCount: range.daysCount,
                    dailyVolume: range.dailyVolume,
                    totalDailies: range.totalDailies,
                    unitRate: range.unitRate,
                    totalAmount: range.totalAmount,
                    packagingLabel: range.packagingLabel,
                    items: range.items || []
                }))
            );

            return {
                ...nfeGroup,
                dailyRangeRows,
                operationalEvents: otherItems
            };
        });
    }, [nfes]);

    if (enrichedNfes.length === 0) {
        return (
            <Card className="p-8 text-center text-slate-400 italic text-xs bg-white">
                Nenhuma NF-e de entrada identificada com cobranças neste ciclo.
            </Card>
        );
    }

    return (
        <div className="space-y-4">
            {enrichedNfes.map(nfeGroup => {
                const isExpandedNfe = expandedNfeKeys.includes(nfeGroup.nfeNumber);
                const { dailyRangeRows, operationalEvents } = nfeGroup;

                return (
                    <Card key={nfeGroup.nfeNumber} className="border-slate-200/80 bg-white shadow-2xs overflow-hidden transition-all">
                        {/* CABEÇALHO LIMPO DA NF-E */}
                        <div
                            onClick={() => toggleNfeExpand(nfeGroup.nfeNumber)}
                            className="p-4 bg-slate-50/70 hover:bg-slate-100/60 transition-colors border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                        >
                            <div className="flex items-center gap-3">
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-8 w-8 p-0 text-slate-400 hover:text-slate-800 shrink-0"
                                >
                                    {isExpandedNfe ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                                </Button>

                                <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold shrink-0">
                                    <Package size={20} />
                                </div>

                                <div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <h3 className="font-bold text-sm text-slate-900 font-mono">
                                            NF {nfeGroup.nfeNumber}
                                        </h3>
                                        <Badge variant="outline" className="text-[10px] bg-white font-mono">
                                            Entrada: {formatDatePtBr(nfeGroup.entryDate)}
                                        </Badge>
                                        {operationalEvents.length > 0 && (
                                            <Badge variant="outline" className="text-[10px] bg-blue-50 text-blue-700 border-blue-200 font-mono">
                                                {operationalEvents.length} evento{operationalEvents.length !== 1 ? 's' : ''} operacional{operationalEvents.length !== 1 ? 'is' : ''}
                                            </Badge>
                                        )}
                                    </div>
                                    <p className="text-[11px] text-slate-500 mt-0.5">
                                        Custódia consolidada e eventos operacionais desta Nota Fiscal no ciclo
                                    </p>
                                </div>
                            </div>

                            {/* VALOR TOTAL ACUMULADO DA NF */}
                            <div className="text-right shrink-0">
                                <span className="text-[10px] text-slate-400 block uppercase font-bold font-mono">Total Faturado da Nota</span>
                                <span className="text-lg font-bold font-mono text-emerald-700">
                                    {formatCurrency(nfeGroup.totalAmount)}
                                </span>
                            </div>
                        </div>

                        {/* CONTEÚDO EXPANDIDO DA NF-E */}
                        {isExpandedNfe && (
                            <CardContent className="p-4 bg-white space-y-4">
                                {/* 1. DIÁRIAS CONSOLIDADAS POR PERÍODO / SALDO */}
                                {dailyRangeRows.length > 0 && (
                                    <div className="space-y-2">
                                        <div className="flex items-center justify-between text-xs text-slate-600 font-medium pb-1 border-b border-slate-100">
                                            <span className="flex items-center gap-1.5 font-bold uppercase text-slate-700 text-[11px]">
                                                <CalendarRange size={14} className="text-purple-600" /> Diárias Consolidadas (Armazenagem &amp; Ad Valorem)
                                            </span>
                                            <span className="text-[10px] text-slate-400 font-mono">
                                                Clique na linha para ver o saldo diário de embalagens
                                            </span>
                                        </div>

                                        <div className="border border-slate-200/80 rounded-xl overflow-hidden">
                                            <Table>
                                                <TableHeader className="bg-slate-50/80">
                                                    <TableRow>
                                                        <TableHead className="w-8"></TableHead>
                                                        <TableHead className="text-[11px]">Serviço</TableHead>
                                                        <TableHead className="text-[11px] w-44">Período Apurado</TableHead>
                                                        <TableHead className="text-center text-[11px] w-16">Dias</TableHead>
                                                        <TableHead className="text-right text-[11px] w-28">Total Diárias</TableHead>
                                                        <TableHead className="text-right text-[11px] w-28">Tarifa Unit.</TableHead>
                                                        <TableHead className="text-right text-[11px] w-32">Valor R$</TableHead>
                                                    </TableRow>
                                                </TableHeader>
                                                <TableBody>
                                                    {dailyRangeRows.map(row => {
                                                        const isRowExpanded = expandedDailyKeys.includes(row.rowKey);
                                                        const startStr = formatDatePtBr(row.startDate);
                                                        const endStr = formatDatePtBr(row.endDate);
                                                        const periodLabel = startStr === endStr ? startStr : `${startStr} a ${endStr}`;

                                                        return (
                                                            <React.Fragment key={row.rowKey}>
                                                                <TableRow
                                                                    onClick={() => toggleDailyExpand(row.rowKey)}
                                                                    className="hover:bg-slate-50/70 text-xs font-mono cursor-pointer"
                                                                >
                                                                    <TableCell>
                                                                        <Button
                                                                            variant="ghost"
                                                                            size="sm"
                                                                            className="h-6 w-6 p-0 text-slate-400 hover:text-slate-800"
                                                                        >
                                                                            {isRowExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                                                        </Button>
                                                                    </TableCell>
                                                                    <TableCell>
                                                                        <Badge className={`text-[10px] font-semibold border ${row.isAdValorem ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-purple-50 text-purple-800 border-purple-200'}`}>
                                                                            {row.serviceName}
                                                                        </Badge>
                                                                    </TableCell>
                                                                    <TableCell className="text-slate-600">{periodLabel}</TableCell>
                                                                    <TableCell className="text-center font-bold text-slate-800">{row.daysCount}</TableCell>
                                                                    <TableCell className="text-right font-bold text-slate-900">
                                                                        {formatNumber(row.totalDailies)}
                                                                    </TableCell>
                                                                    <TableCell className="text-right text-blue-700">
                                                                        {formatUnitRate(row.unitRate)}
                                                                    </TableCell>
                                                                    <TableCell className="text-right font-bold text-emerald-700">
                                                                        {formatCurrency(row.totalAmount)}
                                                                    </TableCell>
                                                                </TableRow>

                                                                {isRowExpanded && (
                                                                    <TableRow className="bg-slate-50/70">
                                                                        <TableCell colSpan={7} className="p-3">
                                                                            <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
                                                                                <div className="flex items-center gap-2">
                                                                                    <span className="font-sans font-semibold text-slate-500">Saldo Diário no Período:</span>
                                                                                    <Badge variant="outline" className="bg-slate-50 text-slate-800 border-slate-300 font-bold">
                                                                                        {row.packagingLabel}
                                                                                    </Badge>
                                                                                </div>
                                                                                <div className="text-slate-600">
                                                                                    {row.daysCount} dia{row.daysCount !== 1 ? 's' : ''} &times; {formatNumber(row.dailyVolume)} vol/dia = <strong className="text-slate-900">{formatNumber(row.totalDailies)} diárias</strong>
                                                                                </div>
                                                                            </div>
                                                                        </TableCell>
                                                                    </TableRow>
                                                                )}
                                                            </React.Fragment>
                                                        );
                                                    })}
                                                </TableBody>
                                            </Table>
                                        </div>
                                    </div>
                                )}

                                {/* 2. EVENTOS OPERACIONAIS (ENTRADAS, SAÍDAS E MOVIMENTAÇÃO) */}
                                {operationalEvents.length > 0 && (
                                    <div className="space-y-2">
                                        <div className="flex items-center justify-between text-xs text-slate-600 font-medium pb-1 border-b border-slate-100">
                                            <span className="flex items-center gap-1.5 font-bold uppercase text-slate-700 text-[11px]">
                                                <Layers size={14} className="text-blue-600" /> Eventos Operacionais (Entradas, Saídas &amp; Movimentação)
                                            </span>
                                            <span className="text-[10px] text-slate-400 font-mono">
                                                {operationalEvents.length} evento{operationalEvents.length !== 1 ? 's' : ''}
                                            </span>
                                        </div>

                                        <div className="border border-slate-200/80 rounded-xl overflow-hidden">
                                            <Table>
                                                <TableHeader className="bg-slate-50/80">
                                                    <TableRow>
                                                        <TableHead className="text-[11px] w-28">Data Ref</TableHead>
                                                        <TableHead className="text-[11px] w-48">Serviço / Categoria</TableHead>
                                                        <TableHead className="text-[11px]">Descrição da Operação</TableHead>
                                                        <TableHead className="text-[11px]">Composição &amp; Tarifas</TableHead>
                                                        <TableHead className="text-right text-[11px] w-32">Valor R$</TableHead>
                                                    </TableRow>
                                                </TableHeader>
                                                <TableBody>
                                                    {operationalEvents.map((occ, oIdx) => (
                                                        <TableRow key={occ.id || oIdx} className="hover:bg-slate-50/60 text-xs font-mono">
                                                            <TableCell className="text-slate-600">
                                                                {formatDatePtBr(occ.date)}
                                                            </TableCell>
                                                            <TableCell>
                                                                <Badge className={`text-[10px] font-semibold border ${String(occ.type || '').includes('Recebimento') ? 'bg-blue-50 text-blue-800 border-blue-200' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>
                                                                    {occ.type}
                                                                </Badge>
                                                            </TableCell>
                                                            <TableCell className="text-slate-700 font-sans font-medium">
                                                                {occ.description}
                                                            </TableCell>
                                                            <TableCell>
                                                                <div className="flex gap-1.5 flex-wrap items-center">
                                                                    {(occ.detailedPacks || []).map((p, pIdx) => (
                                                                        <Badge key={pIdx} variant="outline" className="text-[9px] bg-slate-50 text-slate-700 border-slate-300">
                                                                            <strong>{formatNumber(p.volumeCount)}</strong>&nbsp;{p.packagingCode}
                                                                            {p.unitValue > 0 && (
                                                                                <span className="text-emerald-700 ml-1">
                                                                                    ({formatUnitRate(p.unitValue)})
                                                                                </span>
                                                                            )}
                                                                        </Badge>
                                                                    ))}
                                                                </div>
                                                            </TableCell>
                                                            <TableCell className="text-right font-bold text-emerald-700">
                                                                {formatCurrency(occ.amount)}
                                                            </TableCell>
                                                        </TableRow>
                                                    ))}
                                                </TableBody>
                                            </Table>
                                        </div>
                                    </div>
                                )}
                            </CardContent>
                        )}
                    </Card>
                );
            })}
        </div>
    );
}