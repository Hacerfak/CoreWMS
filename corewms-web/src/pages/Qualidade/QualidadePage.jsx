import { useState, useMemo } from 'react';
import { customInstance } from '@/api/orval-mutator';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { useHasPermission } from '@/hooks/useHasPermission';

import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

import {
    ShieldAlert, ShieldCheck, AlertTriangle, Search, Loader2,
    Layers, MapPin, Lock, RefreshCw, Tag, ClipboardList, PackageSearch, User
} from 'lucide-react';
import { toast } from 'sonner';
import { DatePicker } from '@/components/ui/date-picker';

import RegisterHoldModal from './RegisterHoldModal';
import BulkHoldModal from './BulkHoldModal';
import ReleaseQualityModal from './ReleaseQualityModal';
import QualityEventDetailsModal from './QualityEventDetailsModal';
import QualityReasonsTab from './QualityReasonsTab';

const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    try { return new Date(dateStr).toLocaleString('pt-BR'); }
    catch { return '-'; }
};

export default function QualidadePage() {
    const queryClient = useQueryClient();

    const canViewQuality = useHasPermission(['quality:view', 'quality:manage']);
    const canHoldQuality = useHasPermission('quality:hold');
    const canReleaseQuality = useHasPermission('quality:release');
    const canViewCustomers = useHasPermission('customers:view');
    const canViewStockForQuality = useHasPermission(['inventory:view', 'quality:view', 'quality:hold', 'quality:manage']);

    const [now] = useState(() => Date.now());
    const [currentTab, setCurrentTab] = useState('estoque');

    // ==========================================
    // ESTADO: ABA 1 - ESTOQUE & BLOQUEIOS
    // ==========================================
    const [stockCustomer, setStockCustomer] = useState('ALL');
    const [stockQuality, setStockQuality] = useState('ALL');
    const [stockReasonId, setStockReasonId] = useState('ALL');
    const [stockLpn, setStockLpn] = useState('');
    const [stockPage, setStockPage] = useState(1);
    const STOCK_PAGE_SIZE = 20;
    const [selectedStockHuIds, setSelectedStockHuIds] = useState([]);

    // Controle de Modais - Aba Estoque
    const [isHoldModalOpen, setIsHoldModalOpen] = useState(false);
    const [isBulkHoldModalOpen, setIsBulkHoldModalOpen] = useState(false);
    const [isReleaseFromStockModalOpen, setIsReleaseFromStockModalOpen] = useState(false);

    // ==========================================
    // ESTADO: ABA 2 - PRONTUÁRIOS & LAUDOS (QUALITY EVENTS)
    // ==========================================
    const [eventsCustomer] = useState('ALL');
    const [eventsStatus, setEventsStatus] = useState('OPEN_ONLY');
    const [eventsReasonId, setEventsReasonId] = useState('ALL');
    const [eventsSearch, setEventsSearch] = useState('');
    const [eventsStartDate, setEventsStartDate] = useState(undefined);
    const [eventsEndDate, setEventsEndDate] = useState(undefined);
    const [eventsPage, setEventsPage] = useState(1);
    const EVENTS_PAGE_SIZE = 20;
    const [selectedEventIds, setSelectedEventIds] = useState([]);

    // Controle de Modais - Aba Eventos
    const [isReleaseFromEventsModalOpen, setIsReleaseFromEventsModalOpen] = useState(false);
    const [viewEventDetailsId, setViewEventDetailsId] = useState(null);
    const [preloadedEventToView, setPreloadedEventToView] = useState(null);

    // ==========================================
    // DADOS MESTRES (DEPOSITANTES E MOTIVOS)
    // ==========================================
    const { data: customersData } = useQuery({
        queryKey: ['/api/customers', { OnlyActive: true, PageSize: 500 }],
        queryFn: () => customInstance({
            url: '/api/customers',
            method: 'GET',
            params: { OnlyActive: true, PageSize: 500 }
        }),
        enabled: Boolean(canViewCustomers)
    });
    const customers = useMemo(
        () => (Array.isArray(customersData) ? customersData : (customersData?.items || [])),
        [customersData]
    );

    const { data: reasonsData, refetch: refetchReasons } = useQuery({
        queryKey: ['qualityReasonsList'],
        queryFn: () => customInstance({ url: '/api/quality/reasons', method: 'GET' }),
        enabled: Boolean(canViewQuality || canHoldQuality)
    });
    const reasons = useMemo(
        () => (Array.isArray(reasonsData) ? reasonsData : (reasonsData?.items || [])),
        [reasonsData]
    );

    // FETCH: ABA 1 (ESTOQUE DE QUALIDADE SERVER-SIDE)
    const {
        data: stockResponse,
        isLoading: isStockLoading,
        isFetching: isStockFetching,
        refetch: refetchStock
    } = useQuery({
        queryKey: ['qualityStock', stockPage, stockCustomer, stockQuality, stockReasonId, stockLpn],
        queryFn: async () => {
            const params = new URLSearchParams();
            params.append('page', String(stockPage));
            params.append('pageSize', String(STOCK_PAGE_SIZE));
            params.append('statusFilter', stockQuality);

            if (stockLpn.trim()) params.append('search', stockLpn.trim());
            if (stockCustomer !== 'ALL') params.append('customerId', stockCustomer);
            if (stockReasonId !== 'ALL') params.append('reasonId', stockReasonId);

            return await customInstance({
                url: `/api/quality/stock?${params.toString()}`,
                method: 'GET'
            });
        },
        enabled: Boolean(canViewStockForQuality)
    });

    const stockHus = useMemo(
        () => stockResponse?.items || (Array.isArray(stockResponse) ? stockResponse : []),
        [stockResponse]
    );
    const stockTotalCount = stockResponse?.totalCount ?? stockHus.length;
    const stockTotalPages = Math.ceil(stockTotalCount / STOCK_PAGE_SIZE);
    const selectedStockHusObj = useMemo(
        () => stockHus.filter(h => selectedStockHuIds.includes(h.id)),
        [stockHus, selectedStockHuIds]
    );
    const hasBlockedSelectedInStock = useMemo(
        () => selectedStockHusObj.some(h => h.qualityStatus !== 'Available'),
        [selectedStockHusObj]
    );

    // FETCH: ABA 2 (PRONTUÁRIOS - QUALITY EVENTS & KPIs)
    const {
        data: eventsResponse,
        isLoading: isEventsLoading,
        isFetching: isEventsFetching,
        refetch: refetchEvents
    } = useQuery({
        queryKey: ['qualityEvents', eventsPage, eventsCustomer, eventsStatus, eventsReasonId, eventsSearch, eventsStartDate, eventsEndDate],
        queryFn: async () => {
            const params = new URLSearchParams();
            params.append('page', String(eventsPage));
            params.append('pageSize', String(EVENTS_PAGE_SIZE));
            if (eventsCustomer !== 'ALL') params.append('customerId', eventsCustomer);
            if (eventsReasonId !== 'ALL') params.append('reasonId', eventsReasonId);
            if (eventsStatus === 'OPEN_ONLY') params.append('isResolved', 'false');
            if (eventsStatus === 'RESOLVED_ONLY') params.append('isResolved', 'true');
            if (eventsSearch.trim()) params.append('search', eventsSearch.trim());

            const pad = (n) => String(n).padStart(2, '0');
            if (eventsStartDate instanceof Date && !isNaN(eventsStartDate.getTime())) {
                params.append('startDate', `${eventsStartDate.getFullYear()}-${pad(eventsStartDate.getMonth() + 1)}-${pad(eventsStartDate.getDate())}`);
            }
            if (eventsEndDate instanceof Date && !isNaN(eventsEndDate.getTime())) {
                params.append('endDate', `${eventsEndDate.getFullYear()}-${pad(eventsEndDate.getMonth() + 1)}-${pad(eventsEndDate.getDate())}`);
            }

            return await customInstance({ url: `/api/quality/events?${params.toString()}`, method: 'GET' });
        },
        enabled: Boolean(canViewQuality)
    });

    const eventsList = eventsResponse?.items || [];
    const eventsMetrics = eventsResponse || {};
    const selectedEventsObj = eventsList.filter(e => selectedEventIds.includes(e.id));

    // ==========================================
    // SINCRONIZAÇÃO IMEDIATA DE CACHE E TELAS
    // ==========================================
    const syncAllQualityData = async () => {
        setSelectedStockHuIds([]);
        setSelectedEventIds([]);

        queryClient.invalidateQueries({
            predicate: (q) => {
                const key = String(q.queryKey?.[0] || '');
                return (
                    key.startsWith('/api/inventory') ||
                    key.startsWith('quality') ||
                    key === 'topology-occupancy'
                );
            }
        });

        await Promise.all([
            canViewStockForQuality ? refetchStock() : Promise.resolve(),
            canViewQuality ? refetchEvents() : Promise.resolve(),
            (canViewQuality || canHoldQuality) ? refetchReasons() : Promise.resolve()
        ]);
    };

    // ==========================================
    // AÇÕES DE SELEÇÃO E FILTROS: ABA ESTOQUE
    // ==========================================
    const handleStockStatusChange = (nextStatus) => {
        setStockQuality(nextStatus);
        if (nextStatus === 'Available') {
            setStockReasonId('ALL');
        }
        setSelectedStockHuIds([]);
        setStockPage(1);
    };

    const handleStockReasonChange = (nextReasonId) => {
        setStockReasonId(nextReasonId);
        if (nextReasonId !== 'ALL' && stockQuality === 'Available') {
            setStockQuality('BLOCKED_ONLY');
        }
        setSelectedStockHuIds([]);
        setStockPage(1);
    };

    const toggleSelectAllStock = (checked) => {
        setSelectedStockHuIds(checked ? stockHus.map(h => h.id) : []);
    };

    const toggleSelectStockHu = (id, checked) => {
        setSelectedStockHuIds(prev => checked ? [...prev, id] : prev.filter(i => i !== id));
    };

    const openStockHoldModal = () => {
        if (!canHoldQuality) return;
        if (selectedStockHuIds.length === 0) return toast.warning('Selecione ao menos uma HU para reter.');
        setIsHoldModalOpen(true);
    };

    // ==========================================
    // AÇÕES DE SELEÇÃO: ABA EVENTOS
    // ==========================================
    const toggleSelectAllEvents = (checked) => {
        const resolvable = eventsList.filter(e => !e.isResolved).map(e => e.id);
        setSelectedEventIds(checked ? resolvable : []);
    };

    const toggleSelectEvent = (id, checked) => {
        setSelectedEventIds(prev => checked ? [...prev, id] : prev.filter(i => i !== id));
    };

    const openProntuarioDetalhado = (ev) => {
        if (!canViewQuality) return;
        setPreloadedEventToView(ev);
        setViewEventDetailsId(ev.handlingUnitId);
    };

    const renderQualityBadge = (status) => {
        switch (status) {
            case 'Available':
                return <Badge className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]">Livre</Badge>;
            case 'Quarantine':
                return <Badge className="bg-amber-50 text-amber-800 border-amber-200 text-[10px]">Quarentena</Badge>;
            case 'Damaged':
                return <Badge className="bg-rose-50 text-rose-800 border-rose-200 text-[10px]">Avaria</Badge>;
            case 'Virtual_Shortage':
                return <Badge className="bg-purple-50 text-purple-800 border-purple-200 text-[10px]">Falta Virtual</Badge>;
            default:
                return <Badge variant="outline" className="text-[10px]">{status}</Badge>;
        }
    };

    const canSelectStockRows = canHoldQuality || canReleaseQuality;
    const stockColSpan = 5 + (canSelectStockRows ? 1 : 0) + (canViewQuality ? 1 : 0);

    return (
        <div className="flex flex-col space-y-5 h-full">
            {/* CABEÇALHO GLOBAL */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
                        <ShieldAlert className="text-amber-600" size={26} /> Inspeção & Controle de Qualidade
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        Gerencie avarias, quarentenas, prontuários fotográficos e liberações técnicas de mercadorias.
                    </p>
                </div>
            </div>

            {/* NAVEGAÇÃO DE ABAS */}
            <Tabs value={currentTab} onValueChange={setCurrentTab} className="flex-1 flex flex-col min-h-0 animate-in fade-in duration-300">
                <div className="bg-white border border-slate-200/60 rounded-xl p-1 w-fit shadow-xs shrink-0 flex items-center justify-between">
                    <TabsList className="bg-transparent h-10 gap-1">
                        <TabsTrigger value="estoque" className="data-[state=active]:bg-slate-100 data-[state=active]:text-slate-900 px-4 text-xs font-semibold">
                            <PackageSearch className="w-4 h-4 mr-2" /> Estoque & Bloqueios Rápidos
                        </TabsTrigger>
                        {canViewQuality && (
                            <>
                                <TabsTrigger value="eventos" className="data-[state=active]:bg-slate-100 data-[state=active]:text-slate-900 px-4 text-xs font-semibold">
                                    <ClipboardList className="w-4 h-4 mr-2" /> Prontuários, Fotos & Liberação
                                </TabsTrigger>
                                <TabsTrigger value="motivos" className="data-[state=active]:bg-slate-100 data-[state=active]:text-slate-900 px-4 text-xs font-semibold">
                                    <Tag className="w-4 h-4 mr-2" /> Motivos Padronizados
                                </TabsTrigger>
                            </>
                        )}
                    </TabsList>
                </div>

                <div className="flex-1 mt-4 relative min-h-0">

                    {/* ============================================================== */}
                    {/* ABA 1: ESTOQUE E BLOQUEIOS RÁPIDOS */}
                    {/* ============================================================== */}
                    {currentTab === 'estoque' && (
                        <div className="h-full flex flex-col space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
                            {/* KPI RESUMO DE ESTOQUE */}
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 shrink-0">
                                <Card className="bg-white border-slate-200 shadow-sm">
                                    <CardContent className="p-4 flex items-center justify-between">
                                        <div>
                                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">HUs Livres</p>
                                            <p className="text-xl font-bold font-mono text-emerald-700 mt-0.5">
                                                {(eventsMetrics.availableHusCount ?? 0).toLocaleString('pt-BR')}
                                            </p>
                                        </div>
                                        <ShieldCheck size={24} className="text-emerald-200" />
                                    </CardContent>
                                </Card>
                                <Card className="bg-white border-slate-200 shadow-sm">
                                    <CardContent className="p-4 flex items-center justify-between">
                                        <div>
                                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Quarentena / Retenção</p>
                                            <p className="text-xl font-bold font-mono text-amber-700 mt-0.5">{eventsMetrics.quarantineHusCount || 0}</p>
                                        </div>
                                        <Lock size={24} className="text-amber-200" />
                                    </CardContent>
                                </Card>
                                <Card className="bg-white border-slate-200 shadow-sm">
                                    <CardContent className="p-4 flex items-center justify-between">
                                        <div>
                                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Avaria Física</p>
                                            <p className="text-xl font-bold font-mono text-rose-700 mt-0.5">{eventsMetrics.damagedHusCount || 0}</p>
                                        </div>
                                        <AlertTriangle size={24} className="text-rose-200" />
                                    </CardContent>
                                </Card>
                                <Card className="bg-white border-slate-200 shadow-sm">
                                    <CardContent className="p-4 flex items-center justify-between">
                                        <div>
                                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Ocorrências Abertas</p>
                                            <p className="text-xl font-bold font-mono text-blue-700 mt-0.5">{eventsMetrics.openEventsCount || 0}</p>
                                        </div>
                                        <ClipboardList size={24} className="text-blue-200" />
                                    </CardContent>
                                </Card>
                            </div>

                            {/* BARRA DE FERRAMENTAS DO ESTOQUE */}
                            <div className="bg-white border border-slate-200/80 rounded-xl p-3 shadow-xs shrink-0 flex flex-wrap items-center justify-between gap-3">
                                <div className="flex flex-wrap items-center gap-2.5 flex-1">
                                    <div className="relative flex-1 min-w-[180px]">
                                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                        <Input
                                            placeholder="Buscar LPN, SKU ou Lote..."
                                            value={stockLpn}
                                            onChange={(e) => { setStockLpn(e.target.value); setStockPage(1); }}
                                            className="pl-9 bg-slate-50 border-slate-200 h-9 text-xs"
                                        />
                                    </div>

                                    {canViewCustomers && (
                                        <div className="w-[180px]">
                                            <Select value={stockCustomer} onValueChange={(v) => { setStockCustomer(v); setSelectedStockHuIds([]); setStockPage(1); }}>
                                                <SelectTrigger className="bg-slate-50 border-slate-200 h-9 text-xs">
                                                    <SelectValue placeholder="Depositante" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="ALL">Todos Depositantes</SelectItem>
                                                    {customers.map(c => (
                                                        <SelectItem key={c.id} value={c.id}>{c.corporateName}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    )}

                                    <div className="w-[195px]">
                                        <Select value={stockQuality} onValueChange={handleStockStatusChange}>
                                            <SelectTrigger className="bg-slate-50 border-slate-200 h-9 text-xs">
                                                <SelectValue placeholder="Status das HUs" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="ALL">Todas as HUs</SelectItem>
                                                <SelectItem value="BLOCKED_ONLY">Apenas Retidas (Todas)</SelectItem>
                                                <SelectItem value="Quarantine">Retidas: Quarentena</SelectItem>
                                                <SelectItem value="Damaged">Retidas: Avaria Física</SelectItem>
                                                <SelectItem value="Virtual_Shortage">Retidas: Falta Virtual</SelectItem>
                                                <SelectItem value="Available">Apenas Livres</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div className="w-[210px]">
                                        <Select value={stockReasonId} onValueChange={handleStockReasonChange}>
                                            <SelectTrigger className="bg-slate-50 border-slate-200 h-9 text-xs">
                                                <SelectValue placeholder="Motivo Específico" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="ALL">Todos os Motivos</SelectItem>
                                                {reasons.map(r => (
                                                    <SelectItem key={r.id} value={r.id} className="text-xs">
                                                        {r.code} — {r.description}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <Button variant="ghost" size="sm" onClick={syncAllQualityData} className="h-9 text-slate-500">
                                        <RefreshCw size={14} className={`mr-1.5 ${isStockFetching ? 'animate-spin' : ''}`} /> Atualizar
                                    </Button>
                                </div>

                                {/* AÇÕES EM LOTE NO ESTOQUE */}
                                <div className="flex items-center gap-2">
                                    {selectedStockHuIds.length === 0 ? (
                                        canHoldQuality && (
                                            <Button
                                                onClick={() => setIsBulkHoldModalOpen(true)}
                                                className="bg-slate-900 hover:bg-slate-800 text-white font-bold h-9 text-xs shadow-2xs"
                                            >
                                                <ShieldAlert size={14} className="mr-1.5" /> Bloqueio em Massa (Pesquisa)
                                            </Button>
                                        )
                                    ) : (
                                        <div className="flex items-center gap-2 animate-in fade-in zoom-in-95 duration-200">
                                            <Badge className="bg-slate-900 text-white px-3 h-9 flex items-center rounded-md font-bold text-xs">
                                                {selectedStockHuIds.length} selecionado(s)
                                            </Badge>
                                            {canReleaseQuality && hasBlockedSelectedInStock && (
                                                <Button onClick={() => setIsReleaseFromStockModalOpen(true)} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-9 text-xs">
                                                    <ShieldCheck size={14} className="mr-1.5" /> Liberar Lote
                                                </Button>
                                            )}
                                            {canHoldQuality && (
                                                <Button onClick={openStockHoldModal} className="bg-rose-600 hover:bg-rose-700 text-white font-bold h-9 text-xs">
                                                    <Lock size={14} className="mr-1.5" /> Reter / Bloquear
                                                </Button>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* TABELA DA ABA 1 */}
                            <div className="flex-1 bg-white border border-slate-200/80 rounded-xl shadow-sm overflow-hidden flex flex-col min-h-0">
                                <div className="flex-1 overflow-auto">
                                    <Table>
                                        <TableHeader className="bg-slate-50/80 sticky top-0 z-10">
                                            <TableRow>
                                                {canSelectStockRows && (
                                                    <TableHead className="w-12 text-center">
                                                        <Checkbox
                                                            checked={stockHus.length > 0 && stockHus.every(h => selectedStockHuIds.includes(h.id))}
                                                            onCheckedChange={toggleSelectAllStock}
                                                        />
                                                    </TableHead>
                                                )}
                                                <TableHead>LPN / Volume</TableHead>
                                                <TableHead>Depositante / SKU</TableHead>
                                                <TableHead>Endereço</TableHead>
                                                <TableHead className="text-right">Qtd Física</TableHead>
                                                <TableHead>Status, Motivo & Responsável</TableHead>
                                                {canViewQuality && <TableHead className="text-right">Ação Rápida</TableHead>}
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {isStockLoading ? (
                                                <TableRow><TableCell colSpan={stockColSpan} className="h-32 text-center"><Loader2 className="h-6 w-6 animate-spin text-rose-600 mx-auto" /></TableCell></TableRow>
                                            ) : stockHus.length === 0 ? (
                                                <TableRow><TableCell colSpan={stockColSpan} className="h-32 text-center text-slate-500 text-xs italic">Nenhum palete/volume encontrado com os filtros selecionados.</TableCell></TableRow>
                                            ) : stockHus.map((h) => {
                                                const isSelected = selectedStockHuIds.includes(h.id);
                                                const isBlocked = h.qualityStatus !== 'Available';
                                                return (
                                                    <TableRow key={h.id} className={`hover:bg-slate-50/60 transition-colors text-xs ${isSelected ? 'bg-amber-50/40' : ''}`}>
                                                        {canSelectStockRows && (
                                                            <TableCell className="text-center">
                                                                <Checkbox
                                                                    checked={isSelected}
                                                                    onCheckedChange={(checked) => toggleSelectStockHu(h.id, checked)}
                                                                />
                                                            </TableCell>
                                                        )}
                                                        <TableCell>
                                                            <div className="flex items-center gap-2">
                                                                <Layers size={14} className="text-slate-400" />
                                                                <span className="font-bold font-mono text-slate-900 text-[13px]">{h.lpn}</span>
                                                            </div>
                                                        </TableCell>
                                                        <TableCell>
                                                            <span className="font-semibold text-slate-800 block">{h.productSku}</span>
                                                            <span className="text-[10px] text-slate-500 truncate block max-w-[220px]" title={h.customerName}>{h.customerName}</span>
                                                        </TableCell>
                                                        <TableCell>
                                                            <Badge variant="outline" className="bg-slate-50 font-mono text-slate-700 gap-1 text-[10px]">
                                                                <MapPin size={11} className={isBlocked ? 'text-rose-600' : 'text-blue-600'} />
                                                                {h.locationPath || 'TRÂNSITO'}
                                                            </Badge>
                                                        </TableCell>
                                                        <TableCell className="text-right font-mono font-bold text-slate-800">
                                                            {Number(h.currentQuantity).toLocaleString('pt-BR')} {h.unit}
                                                        </TableCell>
                                                        <TableCell>
                                                            <div className="space-y-0.5">
                                                                <div className="flex flex-wrap items-center gap-1.5">
                                                                    {renderQualityBadge(h.qualityStatus)}
                                                                    {h.activeHoldReasonCode && (
                                                                        <Badge
                                                                            variant="outline"
                                                                            className="bg-white border-slate-200 text-slate-700 font-mono text-[10px]"
                                                                            title={h.activeHoldReasonDescription || h.activeHoldReasonCode}
                                                                        >
                                                                            {h.activeHoldReasonCode}
                                                                        </Badge>
                                                                    )}
                                                                </div>
                                                                {h.activeHeldByUserName && (
                                                                    <span className="text-[10px] text-slate-500 flex items-center gap-1">
                                                                        <User size={10} className="text-slate-400" />
                                                                        Retido por <strong className="text-slate-700">{h.activeHeldByUserName}</strong>
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </TableCell>
                                                        {canViewQuality && (
                                                            <TableCell className="text-right">
                                                                <Button
                                                                    variant="outline"
                                                                    size="sm"
                                                                    onClick={() => openProntuarioDetalhado({ handlingUnitId: h.id, lpn: h.lpn, productSku: h.productSku, qualityStatus: h.qualityStatus })}
                                                                    className="h-7 text-[10px] border-slate-200 text-slate-700 bg-white"
                                                                >
                                                                    Ver Prontuário
                                                                </Button>
                                                            </TableCell>
                                                        )}
                                                    </TableRow>
                                                );
                                            })}
                                        </TableBody>
                                    </Table>
                                </div>
                                {stockTotalCount > 0 && (
                                    <div className="p-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs text-slate-500 shrink-0">
                                        <span>Mostrando {(stockPage - 1) * STOCK_PAGE_SIZE + 1} a {Math.min(stockPage * STOCK_PAGE_SIZE, stockTotalCount)} de {stockTotalCount} HUs</span>
                                        <div className="flex gap-2">
                                            <Button variant="outline" size="sm" onClick={() => setStockPage(p => Math.max(1, p - 1))} disabled={stockPage === 1} className="h-7 text-xs bg-white">Anterior</Button>
                                            <Button variant="outline" size="sm" onClick={() => setStockPage(p => Math.min(stockTotalPages, p + 1))} disabled={stockPage === stockTotalPages || stockTotalPages === 0} className="h-7 text-xs bg-white">Próxima</Button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* ============================================================== */}
                    {/* ABA 2: PRONTUÁRIOS, LAUDOS E FOTOS (QUALITY EVENTS) */}
                    {/* ============================================================== */}
                    {currentTab === 'eventos' && canViewQuality && (
                        <div className="h-full flex flex-col space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-300">

                            <div className="bg-white border border-slate-200/80 rounded-xl p-3 shadow-xs shrink-0 flex flex-wrap items-center justify-between gap-3">
                                <div className="flex flex-wrap items-center gap-2.5 flex-1">
                                    <div className="w-[165px]">
                                        <Select value={eventsStatus} onValueChange={(v) => { setEventsStatus(v); setEventsPage(1); }}>
                                            <SelectTrigger className="bg-slate-50 border-slate-200 h-9 text-xs">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="OPEN_ONLY">Somente em Aberto</SelectItem>
                                                <SelectItem value="ALL">Todo Histórico</SelectItem>
                                                <SelectItem value="RESOLVED_ONLY">Já Encerrados (Liberados)</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="w-[195px]">
                                        <Select value={eventsReasonId} onValueChange={(v) => { setEventsReasonId(v); setEventsPage(1); }}>
                                            <SelectTrigger className="bg-slate-50 border-slate-200 h-9 text-xs">
                                                <SelectValue placeholder="Motivo" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="ALL">Todos os Motivos</SelectItem>
                                                {reasons.map(r => (
                                                    <SelectItem key={r.id} value={r.id} className="text-xs">
                                                        {r.code} — {r.description}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="relative flex-1 min-w-[180px]">
                                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                        <Input
                                            placeholder="Buscar LPN, SKU, motivo ou responsável..."
                                            value={eventsSearch}
                                            onChange={(e) => { setEventsSearch(e.target.value); setEventsPage(1); }}
                                            className="pl-9 bg-slate-50 border-slate-200 h-9 text-xs"
                                        />
                                    </div>
                                    <div className="flex gap-2">
                                        <DatePicker date={eventsStartDate} setDate={(d) => { setEventsStartDate(d); setEventsPage(1); }} placeholder="Data Inicial" />
                                        <DatePicker date={eventsEndDate} setDate={(d) => { setEventsEndDate(d); setEventsPage(1); }} placeholder="Data Final" />
                                    </div>
                                    <Button variant="ghost" size="sm" onClick={syncAllQualityData} className="h-9 text-slate-500">
                                        <RefreshCw size={14} className={`mr-1.5 ${isEventsFetching ? 'animate-spin' : ''}`} /> Atualizar
                                    </Button>
                                </div>

                                <div className="flex items-center gap-2">
                                    {canReleaseQuality && selectedEventIds.length > 0 && (
                                        <div className="flex items-center gap-2 animate-in fade-in zoom-in-95 duration-200">
                                            <Badge className="bg-slate-900 text-white px-3 h-9 flex items-center rounded-md font-bold text-xs">
                                                {selectedEventIds.length} ocorrência(s)
                                            </Badge>
                                            <Button onClick={() => setIsReleaseFromEventsModalOpen(true)} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-9 text-xs shadow-2xs">
                                                <ShieldCheck size={14} className="mr-1.5" /> Liberar Ocorrências (Laudo em Lote)
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="flex-1 bg-white border border-slate-200/80 rounded-xl shadow-sm overflow-hidden flex flex-col min-h-0">
                                <div className="flex-1 overflow-auto">
                                    <Table>
                                        <TableHeader className="bg-slate-50/80 sticky top-0 z-10">
                                            <TableRow>
                                                {canReleaseQuality && (
                                                    <TableHead className="w-10 text-center">
                                                        <Checkbox
                                                            checked={eventsList.length > 0 && selectedEventIds.length === eventsList.filter(e => !e.isResolved).length && eventsList.filter(e => !e.isResolved).length > 0}
                                                            onCheckedChange={toggleSelectAllEvents}
                                                        />
                                                    </TableHead>
                                                )}
                                                <TableHead className="w-14 text-center">Fotos</TableHead>
                                                <TableHead>LPN / Produto</TableHead>
                                                <TableHead>Bloqueio & Responsável</TableHead>
                                                <TableHead>Motivo Retenção</TableHead>
                                                <TableHead>Duração</TableHead>
                                                <TableHead>Status & Liberação</TableHead>
                                                <TableHead className="text-right">Ação</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {isEventsLoading ? (
                                                <TableRow><TableCell colSpan={8} className="h-32 text-center"><Loader2 className="h-6 w-6 animate-spin text-blue-600 mx-auto" /></TableCell></TableRow>
                                            ) : eventsList.length === 0 ? (
                                                <TableRow><TableCell colSpan={8} className="h-32 text-center text-slate-500 text-xs italic">Nenhuma ocorrência ou prontuário atende aos filtros.</TableCell></TableRow>
                                            ) : eventsList.map((ev) => {
                                                const isSelected = selectedEventIds.includes(ev.id);
                                                return (
                                                    <TableRow key={ev.id} className={`hover:bg-slate-50/60 transition-colors text-xs ${isSelected ? 'bg-emerald-50/40' : ''}`}>
                                                        {canReleaseQuality && (
                                                            <TableCell className="text-center">
                                                                {!ev.isResolved && (
                                                                    <Checkbox
                                                                        checked={isSelected}
                                                                        onCheckedChange={(checked) => toggleSelectEvent(ev.id, checked)}
                                                                    />
                                                                )}
                                                            </TableCell>
                                                        )}
                                                        <TableCell className="text-center">
                                                            {ev.images?.length > 0 ? (
                                                                <Badge className="bg-blue-100 text-blue-800 border-blue-200 text-[10px] font-mono font-bold w-7 justify-center p-0.5" title={`${ev.images.length} fotos anexadas`}>
                                                                    {ev.images.length}
                                                                </Badge>
                                                            ) : (
                                                                <span className="text-slate-300">-</span>
                                                            )}
                                                        </TableCell>
                                                        <TableCell>
                                                            <span className="font-bold font-mono text-slate-900 block">{ev.lpn}</span>
                                                            <span className="text-[10px] font-semibold text-slate-600">{ev.productSku}</span>
                                                        </TableCell>
                                                        <TableCell>
                                                            <span className="font-mono text-[11px] text-slate-700 block">
                                                                {formatDate(ev.createdAt)}
                                                            </span>
                                                            <span className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                                                                <User size={10} className="text-rose-500" />
                                                                <strong className="text-slate-700">{ev.heldByUserName || 'Não registrado'}</strong>
                                                            </span>
                                                        </TableCell>
                                                        <TableCell>
                                                            <span className="font-semibold text-rose-700 font-mono block">{ev.holdReasonCode}</span>
                                                            <span className="text-[10px] text-slate-500 block max-w-[200px] truncate" title={ev.holdNotes}>{ev.holdNotes}</span>
                                                        </TableCell>
                                                        <TableCell className="font-mono text-[11px] text-slate-500">
                                                            {ev.resolvedAt ? (
                                                                Math.round((new Date(ev.resolvedAt).getTime() - new Date(ev.createdAt).getTime()) / (1000 * 60 * 60)) + ' h'
                                                            ) : (
                                                                Math.round((now - new Date(ev.createdAt).getTime()) / (1000 * 60 * 60)) + ' h (ativo)'
                                                            )}
                                                        </TableCell>
                                                        <TableCell>
                                                            {ev.isResolved ? (
                                                                <div className="space-y-0.5">
                                                                    <div className="flex items-center gap-1">
                                                                        <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[10px] w-fit">Liberado</Badge>
                                                                        {ev.releaseReasonCode && (
                                                                            <span className="font-mono text-[9px] text-slate-500">({ev.releaseReasonCode})</span>
                                                                        )}
                                                                    </div>
                                                                    <span className="text-[10px] text-emerald-800 flex items-center gap-1">
                                                                        <User size={10} className="text-emerald-600" />
                                                                        <strong>{ev.releasedByUserName || 'Não registrado'}</strong>
                                                                    </span>
                                                                </div>
                                                            ) : (
                                                                <Badge className="bg-rose-100 text-rose-800 border-rose-200 text-[10px]">Bloqueado</Badge>
                                                            )}
                                                        </TableCell>
                                                        <TableCell className="text-right">
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                onClick={() => openProntuarioDetalhado(ev)}
                                                                className="h-7 text-[10px] border-slate-200 text-slate-700 bg-white"
                                                            >
                                                                Ver Prontuário Completo
                                                            </Button>
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })}
                                        </TableBody>
                                    </Table>
                                </div>
                                {eventsMetrics.totalCount > 0 && (
                                    <div className="p-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs text-slate-500 shrink-0">
                                        <span>Mostrando {(eventsPage - 1) * EVENTS_PAGE_SIZE + 1} a {Math.min(eventsPage * EVENTS_PAGE_SIZE, eventsMetrics.totalCount)} de {eventsMetrics.totalCount} ocorrências</span>
                                        <div className="flex gap-2">
                                            <Button variant="outline" size="sm" onClick={() => setEventsPage(p => Math.max(1, p - 1))} disabled={eventsPage === 1} className="h-7 text-xs bg-white">Anterior</Button>
                                            <Button variant="outline" size="sm" onClick={() => setEventsPage(p => Math.min(Math.ceil(eventsMetrics.totalCount / EVENTS_PAGE_SIZE), p + 1))} disabled={eventsPage === Math.ceil(eventsMetrics.totalCount / EVENTS_PAGE_SIZE) || eventsMetrics.totalCount === 0} className="h-7 text-xs bg-white">Próxima</Button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* ============================================================== */}
                    {/* ABA 3: MOTIVOS PADRONIZADOS */}
                    {/* ============================================================== */}
                    {currentTab === 'motivos' && canViewQuality && (
                        <div className="h-full animate-in fade-in slide-in-from-bottom-2 duration-300">
                            <QualityReasonsTab onReasonsChanged={syncAllQualityData} />
                        </div>
                    )}
                </div>
            </Tabs>

            {/* MODAIS DA PÁGINA */}
            {canHoldQuality && (
                <>
                    <RegisterHoldModal
                        open={isHoldModalOpen}
                        onOpenChange={setIsHoldModalOpen}
                        hus={selectedStockHusObj}
                        defaultStatus="2"
                        onSuccess={syncAllQualityData}
                    />

                    <BulkHoldModal
                        open={isBulkHoldModalOpen}
                        onOpenChange={setIsBulkHoldModalOpen}
                        onSuccess={syncAllQualityData}
                    />
                </>
            )}

            {canReleaseQuality && (
                <>
                    <ReleaseQualityModal
                        open={isReleaseFromStockModalOpen}
                        onOpenChange={setIsReleaseFromStockModalOpen}
                        hus={selectedStockHusObj}
                        onSuccess={syncAllQualityData}
                    />

                    <ReleaseQualityModal
                        open={isReleaseFromEventsModalOpen}
                        onOpenChange={setIsReleaseFromEventsModalOpen}
                        events={selectedEventsObj}
                        onSuccess={syncAllQualityData}
                    />
                </>
            )}

            {canViewQuality && (
                <QualityEventDetailsModal
                    open={Boolean(viewEventDetailsId)}
                    onOpenChange={(v) => !v && setViewEventDetailsId(null)}
                    handlingUnitId={viewEventDetailsId}
                    initialEvent={preloadedEventToView}
                    onRequestRelease={canReleaseQuality ? (args) => {
                        if (args.events && args.events.length > 0) {
                            setSelectedEventIds(args.events.map(e => e.id));
                            setIsReleaseFromEventsModalOpen(true);
                        } else if (args.hu) {
                            setSelectedStockHuIds([args.hu.id]);
                            setIsReleaseFromStockModalOpen(true);
                        }
                    } : undefined}
                />
            )}
        </div>
    );
}