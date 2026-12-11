import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
    useGetApiTopologyWarehouses,
    useGetApiTopologyZonesWarehouseId,
} from '@/api/generated/topology/topology';
import { customInstance } from '@/api/orval-mutator';
import { useHasPermission } from '@/hooks/useHasPermission';

import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
    Building, Layers, Boxes, CheckCircle2, ShieldAlert,
    SlidersHorizontal, RefreshCw, Loader2, BarChart3
} from 'lucide-react';
import { toast } from 'sonner';

const ROLE_LABELS = {
    1: 'Armazenamento',
    2: 'Doca',
    3: 'Qualidade',
    4: 'Virtual',
    Storage: 'Armazenamento',
    Dock: 'Doca',
    Quality: 'Qualidade',
    Virtual: 'Virtual',
};

const STRATEGY_LABELS = {
    1: 'Unitária',
    2: 'Empilhamento Dinâmico',
    Unitary: 'Unitária',
    DynamicStacking: 'Empilhamento Dinâmico',
};

const DEFAULT_APPLIED_PARAMS = {
    warehouseId: null,
    zoneId: null,
    role: null,
    clearanceHeightMeters: null,
    palletHeightMeters: 1.5,
    includeEstimation: false,
};

export default function OcupacaoEstimativaTab() {
    const canViewTopology = useHasPermission(['topology:view', 'topology:manage']);
    const canManageTopology = useHasPermission('topology:manage');

    const [warehouseId, setWarehouseId] = useState('ALL');
    const [zoneId, setZoneId] = useState('ALL');
    const [roleFilter, setRoleFilter] = useState('ALL');

    const [clearanceInput, setClearanceInput] = useState('');
    const [palletHeightInput, setPalletHeightInput] = useState('1.5');

    const [appliedParams, setAppliedParams] = useState(DEFAULT_APPLIED_PARAMS);

    const { data: warehouses = [] } = useGetApiTopologyWarehouses(
        undefined,
        { query: { enabled: Boolean(canViewTopology) } }
    );

    const { data: zones = [] } = useGetApiTopologyZonesWarehouseId(
        warehouseId !== 'ALL' ? warehouseId : undefined,
        undefined,
        { query: { enabled: Boolean(canViewTopology && warehouseId !== 'ALL') } }
    );

    const { data = null, isLoading: isQueryLoading, isFetching, refetch } = useQuery({
        queryKey: ['topology-occupancy', appliedParams],
        queryFn: async () => {
            try {
                const params = {};
                if (appliedParams.warehouseId) params.WarehouseId = appliedParams.warehouseId;
                if (appliedParams.zoneId) params.ZoneId = appliedParams.zoneId;
                if (appliedParams.role) params.Role = appliedParams.role;
                params.IncludeEstimation = Boolean(appliedParams.includeEstimation);

                if (appliedParams.includeEstimation) {
                    if (appliedParams.clearanceHeightMeters) {
                        params.ClearanceHeightMeters = appliedParams.clearanceHeightMeters;
                    }
                    if (appliedParams.palletHeightMeters) {
                        params.PalletHeightMeters = appliedParams.palletHeightMeters;
                    }
                }

                const res = await customInstance({
                    url: '/api/topology/occupancy',
                    method: 'GET',
                    params,
                });
                return res || null;
            } catch (err) {
                const msg = err?.response?.data?.message || err?.message || 'Erro ao consultar ocupação da topologia.';
                toast.error(msg);
                return null;
            }
        },
        enabled: Boolean(canViewTopology),
    });

    const isLoading = isQueryLoading || isFetching;
    const showEstimationCols = Boolean(canManageTopology && appliedParams.includeEstimation);
    const tableColSpan = showEstimationCols ? 9 : 6;

    const handleApplyFiltersAndSimulation = (e) => {
        e?.preventDefault();

        const nextWarehouse = warehouseId !== 'ALL' ? warehouseId : null;
        const nextZone = zoneId !== 'ALL' ? zoneId : null;
        const nextRole = roleFilter !== 'ALL' ? Number(roleFilter) : null;

        let nextClearance = null;
        let nextPalletHeight = null;
        let shouldEstimate = false;

        if (canManageTopology) {
            const parsedClearance = parseFloat(String(clearanceInput).replace(',', '.'));
            const parsedPallet = parseFloat(String(palletHeightInput).replace(',', '.'));

            const hasClearance = String(clearanceInput).trim() !== '';
            if (hasClearance) {
                if (!parsedClearance || parsedClearance <= 0) {
                    toast.warning('Informe uma altura livre do galpão maior que zero para calcular a estimativa.');
                    return;
                }
                if (!parsedPallet || parsedPallet <= 0) {
                    toast.warning('Informe uma altura de palete maior que zero para calcular a estimativa.');
                    return;
                }
                nextClearance = parsedClearance;
                nextPalletHeight = parsedPallet;
                shouldEstimate = true;
            }
        }

        const nextParams = {
            warehouseId: nextWarehouse,
            zoneId: nextZone,
            role: nextRole,
            clearanceHeightMeters: nextClearance,
            palletHeightMeters: nextPalletHeight,
            includeEstimation: shouldEstimate,
        };

        const isSameParams = JSON.stringify(appliedParams) === JSON.stringify(nextParams);
        if (isSameParams) {
            refetch();
        } else {
            setAppliedParams(nextParams);
        }
    };

    const currentSummary = data?.current || {};
    const currentLocations = data?.currentLocations || [];
    const estimationSummary = canManageTopology ? data?.estimation : null;
    const estimatedLocations = canManageTopology ? (data?.estimatedDynamicLocations || []) : [];

    return (
        <div className="flex flex-col space-y-4 h-full overflow-y-auto pr-1">
            <Card className="p-4 bg-white border-slate-200/70 shadow-2xs shrink-0">
                <form onSubmit={handleApplyFiltersAndSimulation} className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="space-y-1">
                            <Label className="text-[11px] font-bold uppercase text-slate-500">Armazém</Label>
                            <Select
                                value={warehouseId}
                                onValueChange={(v) => {
                                    setWarehouseId(v);
                                    setZoneId('ALL');
                                    if (v === 'ALL') {
                                        setClearanceInput('');
                                    } else {
                                        const selected = warehouses.find((w) => w.id === v);
                                        setClearanceInput(selected?.clearanceHeight ? String(selected.clearanceHeight) : '');
                                    }
                                }}
                            >
                                <SelectTrigger className="h-9 text-xs bg-white">
                                    <SelectValue placeholder="Todos os Armazéns" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="ALL">Todos os Armazéns</SelectItem>
                                    {warehouses.map((w) => (
                                        <SelectItem key={w.id} value={w.id}>
                                            {w.code} - {w.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-1">
                            <Label className="text-[11px] font-bold uppercase text-slate-500">Zona / Rua</Label>
                            <Select
                                value={zoneId}
                                onValueChange={setZoneId}
                                disabled={warehouseId === 'ALL'}
                            >
                                <SelectTrigger className="h-9 text-xs bg-white">
                                    <SelectValue placeholder="Todas as Zonas" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="ALL">Todas as Zonas</SelectItem>
                                    {zones.map((z) => (
                                        <SelectItem key={z.id} value={z.id}>
                                            {z.code} - {z.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-1">
                            <Label className="text-[11px] font-bold uppercase text-slate-500">Papel da Posição</Label>
                            <Select value={roleFilter} onValueChange={setRoleFilter}>
                                <SelectTrigger className="h-9 text-xs bg-white">
                                    <SelectValue placeholder="Todos os Papéis" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="ALL">Todos os Papéis</SelectItem>
                                    <SelectItem value="1">Armazenamento</SelectItem>
                                    <SelectItem value="2">Doca</SelectItem>
                                    <SelectItem value="3">Qualidade</SelectItem>
                                    <SelectItem value="4">Virtual</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-end justify-between gap-4 pt-3 border-t border-slate-100">
                        {canManageTopology ? (
                            <div className="flex flex-wrap items-end gap-3">
                                <div className="flex items-center gap-1.5 text-xs font-bold text-blue-700 pb-2">
                                    <SlidersHorizontal size={15} />
                                    <span>Estimativa Dinâmica (Gestão):</span>
                                </div>
                                <div className="space-y-1 w-40">
                                    <Label className="text-[10px] font-bold uppercase text-slate-500">Altura Livre Galpão (m)</Label>
                                    <Input
                                        type="number"
                                        step="0.05"
                                        min="0.1"
                                        placeholder="Ex: 8.5"
                                        value={clearanceInput}
                                        onChange={(e) => setClearanceInput(e.target.value)}
                                        className="h-9 text-xs font-mono bg-blue-50/40 border-blue-200"
                                    />
                                </div>
                                <div className="space-y-1 w-40">
                                    <Label className="text-[10px] font-bold uppercase text-slate-500">Altura do Palete (m)</Label>
                                    <Input
                                        type="number"
                                        step="0.05"
                                        min="0.1"
                                        placeholder="Ex: 1.5"
                                        value={palletHeightInput}
                                        onChange={(e) => setPalletHeightInput(e.target.value)}
                                        className="h-9 text-xs font-mono bg-blue-50/40 border-blue-200"
                                    />
                                </div>
                            </div>
                        ) : (
                            <div className="text-xs text-slate-500 pb-2">
                                Exibindo ocupação atual consolidada.
                            </div>
                        )}

                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-9 text-xs"
                                onClick={() => {
                                    setWarehouseId('ALL');
                                    setZoneId('ALL');
                                    setRoleFilter('ALL');
                                    setClearanceInput('');
                                    setPalletHeightInput('1.5');
                                    const isAlreadyDefault = JSON.stringify(appliedParams) === JSON.stringify(DEFAULT_APPLIED_PARAMS);
                                    if (isAlreadyDefault) {
                                        refetch();
                                    } else {
                                        setAppliedParams(DEFAULT_APPLIED_PARAMS);
                                    }
                                }}
                            >
                                <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Limpar
                            </Button>
                            <Button type="submit" size="sm" disabled={isLoading} className="h-9 text-xs bg-blue-600 hover:bg-blue-700 text-white">
                                {isLoading && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                                Consultar Ocupação
                            </Button>
                        </div>
                    </div>
                </form>
            </Card>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 shrink-0">
                <div className="bg-white border border-slate-200/80 rounded-xl p-3 shadow-2xs flex items-center gap-3">
                    <div className="p-2 bg-slate-100 text-slate-700 rounded-lg shrink-0"><Building size={18} /></div>
                    <div className="min-w-0">
                        <span className="text-[10px] text-slate-400 font-bold uppercase block truncate">Posições Ocupadas</span>
                        <span className="text-base font-bold font-mono text-slate-900">
                            {(currentSummary.occupiedLocations ?? 0).toLocaleString('pt-BR')} / {(currentSummary.totalActiveLocations ?? 0).toLocaleString('pt-BR')}
                        </span>
                    </div>
                </div>

                <div className="bg-white border border-slate-200/80 rounded-xl p-3 shadow-2xs flex items-center gap-3">
                    <div className="p-2 bg-purple-50 text-purple-700 rounded-lg shrink-0"><Layers size={18} /></div>
                    <div className="min-w-0">
                        <span className="text-[10px] text-slate-400 font-bold uppercase block truncate">HUs Ocupadas</span>
                        <span className="text-base font-bold font-mono text-purple-700">
                            {(currentSummary.occupiedHandlingUnits ?? 0).toLocaleString('pt-BR')}
                        </span>
                    </div>
                </div>

                <div className="bg-white border border-slate-200/80 rounded-xl p-3 shadow-2xs flex items-center gap-3">
                    <div className="p-2 bg-blue-50 text-blue-700 rounded-lg shrink-0"><Boxes size={18} /></div>
                    <div className="min-w-0">
                        <span className="text-[10px] text-slate-400 font-bold uppercase block truncate">Qtd Total Ocupada</span>
                        <span className="text-base font-bold font-mono text-blue-700">
                            {(currentSummary.totalOccupiedQuantity ?? 0).toLocaleString('pt-BR')}
                        </span>
                    </div>
                </div>

                <div className="bg-white border border-slate-200/80 rounded-xl p-3 shadow-2xs flex items-center gap-3">
                    <div className="p-2 bg-emerald-50 text-emerald-700 rounded-lg shrink-0"><CheckCircle2 size={18} /></div>
                    <div className="min-w-0">
                        <span className="text-[10px] text-slate-400 font-bold uppercase block truncate">Qtd Liberada</span>
                        <span className="text-base font-bold font-mono text-emerald-700">
                            {(currentSummary.availableQuantity ?? 0).toLocaleString('pt-BR')}
                        </span>
                    </div>
                </div>

                <div className="bg-white border border-slate-200/80 rounded-xl p-3 shadow-2xs flex items-center gap-3 col-span-2 md:col-span-1">
                    <div className="p-2 bg-amber-50 text-amber-800 rounded-lg shrink-0"><ShieldAlert size={18} /></div>
                    <div className="min-w-0">
                        <span className="text-[10px] text-slate-400 font-bold uppercase block truncate">Qtd Retida / Avaria</span>
                        <span className="text-base font-bold font-mono text-amber-800">
                            {(currentSummary.restrictedQuantity ?? 0).toLocaleString('pt-BR')}
                        </span>
                    </div>
                </div>
            </div>

            {canManageTopology && estimationSummary && (
                <Card className="p-4 bg-white border-blue-200/80 shadow-2xs space-y-3 shrink-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                            <BarChart3 className="w-4 h-4 text-blue-600" />
                            <span>Estimativa de Empilhamento Dinâmico</span>
                        </div>
                        <Badge variant="outline" className="font-mono text-xs bg-blue-50 text-blue-700 border-blue-200">
                            {estimationSummary.maxHeightLevels} níveis máx. ({estimationSummary.clearanceHeightMeters}m ÷ {estimationSummary.palletHeightMeters}m) • {estimationSummary.estimatedOccupancyPercent}% ocupação estimada
                        </Badge>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">Posições Dinâmicas</span>
                            <span className="text-base font-bold font-mono text-slate-900">
                                {(estimationSummary.evaluatedDynamicLocations ?? 0).toLocaleString('pt-BR')}
                            </span>
                            <span className="text-[11px] text-slate-500 block">
                                {estimationSummary.occupiedDynamicLocations ?? 0} ocupadas • {estimationSummary.emptyDynamicLocations ?? 0} vazias
                            </span>
                        </div>

                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">HUs em Dinâmico</span>
                            <span className="text-base font-bold font-mono text-purple-700">
                                {(estimationSummary.currentDynamicHandlingUnits ?? 0).toLocaleString('pt-BR')}
                            </span>
                        </div>

                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">Capacidade Estimada (HUs)</span>
                            <span className="text-base font-bold font-mono text-blue-700">
                                {(estimationSummary.estimatedMaxDynamicCapacity ?? 0).toLocaleString('pt-BR')}
                            </span>
                        </div>

                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">Saldo Estimado Livre (HUs)</span>
                            <span className="text-base font-bold font-mono text-emerald-700">
                                {(estimationSummary.estimatedRemainingDynamicCapacity ?? 0).toLocaleString('pt-BR')}
                            </span>
                        </div>
                    </div>
                </Card>
            )}

            <Card className="flex-1 bg-white border-slate-200/70 shadow-xs overflow-hidden flex flex-col min-h-[260px]">
                <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase font-mono text-slate-700">
                        Detalhamento por Posição ({currentLocations.length})
                    </span>
                </div>

                <div className="flex-1 overflow-auto">
                    <Table>
                        <TableHeader className="bg-slate-50 sticky top-0 z-10">
                            <TableRow>
                                <TableHead>Endereço</TableHead>
                                <TableHead>Papel / Estratégia</TableHead>
                                <TableHead className="text-right">Base (Chão)</TableHead>
                                <TableHead className="text-right">HUs Ocupadas</TableHead>
                                <TableHead className="text-right">Qtd Ocupada</TableHead>
                                {showEstimationCols && (
                                    <>
                                        <TableHead className="text-right">Níveis Efetivos</TableHead>
                                        <TableHead className="text-right">Cap. Estimada</TableHead>
                                        <TableHead className="text-right">Livre Est.</TableHead>
                                    </>
                                )}
                                <TableHead className="text-center">Ocupação</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoading ? (
                                <TableRow>
                                    <TableCell colSpan={tableColSpan} className="h-28 text-center">
                                        <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" />
                                    </TableCell>
                                </TableRow>
                            ) : currentLocations.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={tableColSpan} className="h-28 text-center text-xs text-slate-500">
                                        Nenhuma posição encontrada para os filtros selecionados.
                                    </TableCell>
                                </TableRow>
                            ) : (
                                currentLocations.map((loc) => {
                                    const est = estimatedLocations.find((e) => e.locationId === loc.locationId);
                                    return (
                                        <TableRow key={loc.locationId}>
                                            <TableCell className="font-mono text-xs font-bold text-slate-900">{loc.fullPath}</TableCell>
                                            <TableCell className="text-xs text-slate-600">
                                                {ROLE_LABELS[loc.role] || loc.role} • {STRATEGY_LABELS[loc.capacityStrategy] || loc.capacityStrategy}
                                            </TableCell>
                                            <TableCell className="text-right font-mono text-xs">{loc.baseCapacity}</TableCell>
                                            <TableCell className="text-right font-mono text-xs font-bold">{loc.occupiedHandlingUnits}</TableCell>
                                            <TableCell className="text-right font-mono text-xs">{(loc.occupiedQuantity ?? 0).toLocaleString('pt-BR')}</TableCell>
                                            {showEstimationCols && (
                                                <>
                                                    <TableCell className="text-right font-mono text-xs text-blue-700">
                                                        {est ? est.effectiveMaxStackingPerFootprint : '-'}
                                                    </TableCell>
                                                    <TableCell className="text-right font-mono text-xs font-bold text-blue-700">
                                                        {est ? est.estimatedMaxCapacity : '-'}
                                                    </TableCell>
                                                    <TableCell className="text-right font-mono text-xs text-emerald-700">
                                                        {est ? est.estimatedRemainingCapacity : '-'}
                                                    </TableCell>
                                                </>
                                            )}
                                            <TableCell className="text-center">
                                                {loc.isOccupied ? (
                                                    <Badge className="bg-amber-100 text-amber-800 border-amber-200 text-[10px]">Ocupada</Badge>
                                                ) : (
                                                    <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]">Livre</Badge>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    );
                                })
                            )}
                        </TableBody>
                    </Table>
                </div>
            </Card>
        </div>
    );
}