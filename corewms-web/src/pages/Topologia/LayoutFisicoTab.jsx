import { useState, useMemo } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useQueryClient } from '@tanstack/react-query';
import {
    useGetApiTopologyWarehouses,
    useGetApiTopologyStorageTypes,
    useGetApiTopologyZonesWarehouseId,
    useGetApiTopologyLocationsZoneId,
    usePostApiTopologyWarehouses,
    usePutApiTopologyWarehousesId,
    useDeleteApiTopologyWarehousesId,
    usePostApiTopologyZones,
    usePutApiTopologyZonesId,
    useDeleteApiTopologyZonesId,
    usePostApiTopologyLocations,
    usePutApiTopologyLocationsId,
    useDeleteApiTopologyLocationsId,
} from '@/api/generated/topology/topology';
import { customInstance } from '@/api/orval-mutator';
import { useHasPermission } from '@/hooks/useHasPermission';
import PrintLocationModal from './PrintLocationModal';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Building, Plus, Edit, Trash2, Search, ChevronRight, Layers, Loader2, Upload, FileSpreadsheet, Download, Printer } from 'lucide-react';
import { toast } from 'sonner';

const warehouseSchema = z.object({
    code: z.string().min(1, 'Informe o código do armazém.'),
    name: z.string().min(1, 'Informe o nome do armazém.'),
    clearanceHeight: z.coerce.number().min(0.1, 'Informe um pé direito válido.')
});
const zoneSchema = z.object({
    code: z.string().min(1, 'Informe o código da zona.'),
    name: z.string().min(1, 'Informe o nome da zona.')
});
const locationSchema = z.object({
    code: z.string().min(1, 'Informe o código do endereço.'),
    storageTypeId: z.string().min(1, 'Selecione o tipo de armazenamento.'),
    baseCapacity: z.coerce.number().min(1, 'A capacidade deve ser de pelo menos 1.'),
    isActive: z.boolean().default(true)
});

const EMPTY_WAREHOUSE = { code: '', name: '', clearanceHeight: '' };
const EMPTY_ZONE = { code: '', name: '' };
const EMPTY_LOCATION = { code: '', storageTypeId: '', baseCapacity: 1, isActive: true };

const getErrorMessage = (err, fallback) => {
    const data = err?.response?.data;
    if (typeof data === 'string') return data;
    if (data?.message) return data.message;
    if (data?.title) return data.title;
    return err?.message || fallback;
};

export default function LayoutFisicoTab() {
    const queryClient = useQueryClient();

    const canViewTopology = useHasPermission(['topology:view', 'topology:manage']);
    const canManageTopology = useHasPermission('topology:manage');

    const [selectedWarehouseId, setSelectedWarehouseId] = useState(null);
    const [selectedZoneId, setSelectedZoneId] = useState(null);
    const [modalConfig, setModalConfig] = useState({ open: false, type: null, data: null });
    const [deleteConfirm, setDeleteConfirm] = useState({ open: false, type: null, id: null, label: '' });

    const [locationToPrint, setLocationToPrint] = useState(null);

    const [isImportModalOpen, setIsImportModalOpen] = useState(false);
    const [importFile, setImportFile] = useState(null);
    const [importResult, setImportResult] = useState(null);
    const [isImporting, setIsImporting] = useState(false);

    const [searchLocation, setSearchLocation] = useState('');
    const [filterType, setFilterType] = useState('ALL');

    const [page, setPage] = useState(1);
    const PAGE_SIZE = 15;

    const {
        data: warehouses = [],
        isLoading: loadingWarehouses,
        refetch: refetchWarehouses
    } = useGetApiTopologyWarehouses(
        undefined,
        { query: { enabled: canViewTopology } }
    );

    const { data: storageTypes = [] } = useGetApiTopologyStorageTypes({
        query: { enabled: canViewTopology }
    });

    const selectedWarehouse = useMemo(
        () => warehouses.find(w => w.id === selectedWarehouseId) || null,
        [warehouses, selectedWarehouseId]
    );

    const {
        data: zones = [],
        isLoading: loadingZones,
        refetch: refetchZones
    } = useGetApiTopologyZonesWarehouseId(
        selectedWarehouse?.id,
        undefined,
        { query: { enabled: Boolean(selectedWarehouse && canViewTopology) } }
    );

    const selectedZone = useMemo(
        () => zones.find(z => z.id === selectedZoneId) || null,
        [zones, selectedZoneId]
    );

    const {
        data: locations = [],
        isLoading: loadingLocations,
        refetch: refetchLocations
    } = useGetApiTopologyLocationsZoneId(
        selectedZone?.id,
        undefined,
        { query: { enabled: Boolean(selectedZone && canViewTopology) } }
    );

    const invalidateTopologyCache = (segment) => {
        queryClient.invalidateQueries({
            predicate: (q) => {
                const key = String(q.queryKey?.[0] || '');
                return key.startsWith(`/api/topology/${segment}`) || key === 'topology-occupancy';
            }
        });
    };

    const warehouseValues = modalConfig.type === 'warehouse' && modalConfig.data
        ? { code: modalConfig.data.code || '', name: modalConfig.data.name || '', clearanceHeight: modalConfig.data.clearanceHeight ?? '' }
        : EMPTY_WAREHOUSE;

    const zoneValues = modalConfig.type === 'zone' && modalConfig.data
        ? { code: modalConfig.data.code || '', name: modalConfig.data.name || '' }
        : EMPTY_ZONE;

    const locationValues = modalConfig.type === 'location' && modalConfig.data
        ? {
            code: modalConfig.data.code || '',
            storageTypeId: modalConfig.data.storageTypeId || '',
            baseCapacity: modalConfig.data.baseCapacity ?? 1,
            isActive: modalConfig.data.isActive ?? true
        }
        : EMPTY_LOCATION;

    const { register: regW, handleSubmit: subW, reset: resW, formState: { errors: errW } } = useForm({
        resolver: zodResolver(warehouseSchema),
        values: warehouseValues
    });

    const { register: regZ, handleSubmit: subZ, reset: resZ, formState: { errors: errZ } } = useForm({
        resolver: zodResolver(zoneSchema),
        values: zoneValues
    });

    const { register: regL, handleSubmit: subL, reset: resL, setValue: setValL, control: ctrlL, formState: { errors: errL } } = useForm({
        resolver: zodResolver(locationSchema),
        values: locationValues
    });

    const isLocationActive = useWatch({ control: ctrlL, name: 'isActive' });
    const selectedStorageTypeId = useWatch({ control: ctrlL, name: 'storageTypeId' });

    const { mutate: createW, isPending: isCreatingW } = usePostApiTopologyWarehouses({
        mutation: {
            onSuccess: (res) => {
                toast.success('Armazém cadastrado com sucesso!');
                invalidateTopologyCache('warehouses');
                refetchWarehouses();
                if (res?.id) {
                    setSelectedWarehouseId(res.id);
                    setSelectedZoneId(null);
                }
                setModalConfig({ open: false, type: null, data: null });
                resW(EMPTY_WAREHOUSE);
            },
            onError: (err) => toast.error(getErrorMessage(err, 'Erro ao criar armazém.'))
        }
    });

    const { mutate: updateW, isPending: isUpdatingW } = usePutApiTopologyWarehousesId({
        mutation: {
            onSuccess: () => {
                toast.success('Armazém atualizado com sucesso!');
                invalidateTopologyCache('warehouses');
                refetchWarehouses();
                setModalConfig({ open: false, type: null, data: null });
            },
            onError: (err) => toast.error(getErrorMessage(err, 'Erro ao atualizar armazém.'))
        }
    });

    const { mutate: deleteW, isPending: isDeletingW } = useDeleteApiTopologyWarehousesId({
        mutation: {
            onSuccess: () => {
                toast.success('Armazém removido com sucesso!');
                if (selectedWarehouseId === deleteConfirm.id) {
                    setSelectedWarehouseId(null);
                    setSelectedZoneId(null);
                }
                invalidateTopologyCache('warehouses');
                refetchWarehouses();
                setDeleteConfirm({ open: false, type: null, id: null, label: '' });
            },
            onError: (err) => toast.error(getErrorMessage(err, 'Não foi possível excluir o armazém.'))
        }
    });

    const { mutate: createZ, isPending: isCreatingZ } = usePostApiTopologyZones({
        mutation: {
            onSuccess: (res) => {
                toast.success('Zona cadastrada com sucesso!');
                invalidateTopologyCache('zones');
                refetchZones();
                if (res?.id) {
                    setSelectedZoneId(res.id);
                    setPage(1);
                }
                setModalConfig({ open: false, type: null, data: null });
                resZ(EMPTY_ZONE);
            },
            onError: (err) => toast.error(getErrorMessage(err, 'Erro ao criar zona.'))
        }
    });

    const { mutate: updateZ, isPending: isUpdatingZ } = usePutApiTopologyZonesId({
        mutation: {
            onSuccess: () => {
                toast.success('Zona atualizada com sucesso!');
                invalidateTopologyCache('zones');
                refetchZones();
                setModalConfig({ open: false, type: null, data: null });
            },
            onError: (err) => toast.error(getErrorMessage(err, 'Erro ao atualizar zona.'))
        }
    });

    const { mutate: deleteZ, isPending: isDeletingZ } = useDeleteApiTopologyZonesId({
        mutation: {
            onSuccess: () => {
                toast.success('Zona removida com sucesso!');
                if (selectedZoneId === deleteConfirm.id) {
                    setSelectedZoneId(null);
                }
                invalidateTopologyCache('zones');
                refetchZones();
                setDeleteConfirm({ open: false, type: null, id: null, label: '' });
            },
            onError: (err) => toast.error(getErrorMessage(err, 'Não foi possível excluir a zona.'))
        }
    });

    const { mutate: createL, isPending: isCreatingL } = usePostApiTopologyLocations({
        mutation: {
            onSuccess: () => {
                toast.success('Endereço cadastrado com sucesso!');
                invalidateTopologyCache('locations');
                refetchLocations();
                setModalConfig({ open: false, type: null, data: null });
                resL(EMPTY_LOCATION);
            },
            onError: (err) => toast.error(getErrorMessage(err, 'Erro ao criar endereço.'))
        }
    });

    const { mutate: updateL, isPending: isUpdatingL } = usePutApiTopologyLocationsId({
        mutation: {
            onSuccess: () => {
                toast.success('Endereço atualizado com sucesso!');
                invalidateTopologyCache('locations');
                refetchLocations();
                setModalConfig({ open: false, type: null, data: null });
            },
            onError: (err) => toast.error(getErrorMessage(err, 'Erro ao atualizar endereço.'))
        }
    });

    const { mutate: deleteL, isPending: isDeletingL } = useDeleteApiTopologyLocationsId({
        mutation: {
            onSuccess: () => {
                toast.success('Endereço removido com sucesso!');
                invalidateTopologyCache('locations');
                refetchLocations();
                setDeleteConfirm({ open: false, type: null, id: null, label: '' });
            },
            onError: (err) => toast.error(getErrorMessage(err, 'Não foi possível excluir o endereço.'))
        }
    });

    const downloadCsvBlob = (blob, filename) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
    };

    const handleDownloadTemplate = async () => {
        if (!canManageTopology) return;
        try {
            const response = await customInstance({
                url: '/api/topology/locations/template',
                method: 'GET',
                responseType: 'blob'
            });
            const blob = response instanceof Blob ? response : new Blob([response], { type: 'text/csv;charset=utf-8;' });
            downloadCsvBlob(blob, 'modelo_importacao_enderecos.csv');
            toast.success('Planilha modelo baixada!');
        } catch (err) {
            if (err?.response?.status === 404) {
                const whSample = selectedWarehouse?.code || warehouses[0]?.code || 'P1';
                const znSample = selectedZone?.code || zones[0]?.code || 'C1';
                const stSample = storageTypes[0]?.name || 'BLOCADO';
                const csvContent = `\uFEFFARMAZEM;ZONA;ENDERECO;TIPO_ARMAZENAMENTO;CAPACIDADE\n${whSample};${znSample};AB01;${stSample};1\n`;
                const fallbackBlob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                downloadCsvBlob(fallbackBlob, 'modelo_importacao_enderecos.csv');
                toast.success('Planilha modelo baixada!');
                return;
            }
            toast.error(getErrorMessage(err, 'Erro ao baixar planilha modelo.'));
        }
    };

    const handleImportSubmit = async (e) => {
        e.preventDefault();
        if (!canManageTopology) return;
        if (!importFile) return toast.warning('Selecione um arquivo CSV para importar.');

        setIsImporting(true);
        setImportResult(null);

        try {
            const formData = new FormData();
            formData.append('file', importFile);

            const res = await customInstance({
                url: '/api/topology/locations/import',
                method: 'POST',
                data: formData,
                headers: { 'Content-Type': 'multipart/form-data' }
            });

            setImportResult(res);
            toast.success(res?.message || 'Importação concluída!');
            invalidateTopologyCache('locations');
            if (selectedZone?.id) {
                refetchLocations();
            }
        } catch (err) {
            toast.error(getErrorMessage(err, 'Erro ao importar endereços.'));
        } finally {
            setIsImporting(false);
        }
    };

    const onSubmitW = (data) => {
        if (!canManageTopology) return;
        if (modalConfig.data?.id) updateW({ id: modalConfig.data.id, data });
        else createW({ data });
    };

    const onSubmitZ = (data) => {
        if (!canManageTopology || !selectedWarehouse) return;
        if (modalConfig.data?.id) updateZ({ id: modalConfig.data.id, data: { ...data, warehouseId: selectedWarehouse.id } });
        else createZ({ data: { ...data, warehouseId: selectedWarehouse.id } });
    };

    const onSubmitL = (data) => {
        if (!canManageTopology || !selectedWarehouse || !selectedZone) return;
        const fullPath = `${selectedWarehouse.code}-${selectedZone.code}-${data.code.toUpperCase()}`;
        if (modalConfig.data?.id) updateL({ id: modalConfig.data.id, data: { ...data, fullPath } });
        else createL({ data: { ...data, zoneId: selectedZone.id, fullPath } });
    };

    const confirmDeleteAction = () => {
        if (!canManageTopology) return;
        const { type, id } = deleteConfirm;
        if (type === 'warehouse') deleteW({ id });
        else if (type === 'zone') deleteZ({ id });
        else if (type === 'location') deleteL({ id });
    };

    const filteredLocations = useMemo(() => {
        return locations.filter(l => {
            const matchesSearch = !searchLocation || l.fullPath.toLowerCase().includes(searchLocation.toLowerCase());
            const matchesType = filterType === 'ALL' || l.storageTypeId === filterType;
            return matchesSearch && matchesType;
        });
    }, [locations, searchLocation, filterType]);

    const totalPages = Math.ceil(filteredLocations.length / PAGE_SIZE);
    const paginatedLocations = filteredLocations.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    const hasLocationActions = canViewTopology || canManageTopology;
    const isDeleting = isDeletingW || isDeletingZ || isDeletingL;

    return (
        <div className="flex flex-col h-full space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0">
                <Card className="lg:col-span-3 flex flex-col overflow-hidden bg-white border-slate-200/60 shadow-xs">
                    <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                        <div className="flex items-center gap-2 font-semibold text-slate-800 text-sm"><Building className="w-4 h-4 text-blue-600" /> Armazéns</div>
                        {canManageTopology && (
                            <Button size="sm" variant="outline" className="h-8 gap-1 text-xs" onClick={() => { resW(EMPTY_WAREHOUSE); setModalConfig({ open: true, type: 'warehouse', data: null }); }}>
                                <Plus className="w-3.5 h-3.5" /> Novo
                            </Button>
                        )}
                    </div>
                    <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                        {loadingWarehouses ? <div className="p-8 text-center"><Loader2 className="w-5 h-5 animate-spin mx-auto text-blue-600" /></div>
                            : warehouses.length === 0 ? <div className="p-8 text-center text-xs text-slate-400">Nenhum armazém.</div>
                                : warehouses.map(w => (
                                    <div
                                        key={w.id}
                                        onClick={() => { setSelectedWarehouseId(w.id); setSelectedZoneId(null); setPage(1); }}
                                        className={`p-3 flex items-center justify-between cursor-pointer transition-colors ${selectedWarehouse?.id === w.id ? 'bg-blue-50 border-b border-blue-100' : 'hover:bg-slate-50'}`}
                                    >
                                        <div className="flex items-center gap-2">
                                            <Building className={`w-4 h-4 ${selectedWarehouse?.id === w.id ? 'text-blue-600' : 'text-slate-400'}`} />
                                            <div className="flex flex-col">
                                                <span className={`text-sm font-semibold ${selectedWarehouse?.id === w.id ? 'text-blue-900' : 'text-slate-700'}`}>{w.code}</span>
                                                <span className="text-[10px] text-slate-500 uppercase">
                                                    {w.name} ({w.clearanceHeight}m livre)
                                                </span>
                                            </div>
                                        </div>
                                        <div className="flex items-center">
                                            {canManageTopology && (
                                                <button type="button" onClick={(e) => { e.stopPropagation(); setModalConfig({ open: true, type: 'warehouse', data: w }); }} className="p-1.5 text-slate-400 hover:text-blue-600">
                                                    <Edit size={14} />
                                                </button>
                                            )}
                                            {selectedWarehouse?.id !== w.id && <ChevronRight size={16} className="text-slate-300 ml-1" />}
                                        </div>
                                    </div>
                                ))}
                    </div>
                </Card>

                <Card className="lg:col-span-3 flex flex-col overflow-hidden bg-white border-slate-200/60 shadow-xs">
                    <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                        <div className="flex items-center gap-2 font-semibold text-slate-800 text-sm"> Zonas / Ruas</div>
                        {canManageTopology && selectedWarehouse && (
                            <Button size="sm" variant="outline" className="h-8 gap-1 text-xs" onClick={() => { resZ(EMPTY_ZONE); setModalConfig({ open: true, type: 'zone', data: null }); }}>
                                <Plus className="w-3.5 h-3.5" /> Nova
                            </Button>
                        )}
                    </div>
                    <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                        {!selectedWarehouse ? <div className="p-8 text-center text-xs text-slate-400">Selecione um armazém.</div>
                            : loadingZones ? <div className="p-8 text-center"><Loader2 className="w-5 h-5 animate-spin mx-auto text-blue-600" /></div>
                                : zones.length === 0 ? <div className="p-8 text-center text-xs text-slate-400">Sem zonas cadastradas.</div>
                                    : zones.map(z => (
                                        <div
                                            key={z.id}
                                            onClick={() => { setSelectedZoneId(z.id); setPage(1); }}
                                            className={`p-3 flex items-center justify-between cursor-pointer transition-colors ${selectedZone?.id === z.id ? 'bg-emerald-50 border-b border-emerald-100' : 'hover:bg-slate-50'}`}
                                        >
                                            <div className="flex items-center gap-2">
                                                <Layers className={`w-4 h-4 ${selectedZone?.id === z.id ? 'text-emerald-600' : 'text-slate-400'}`} />
                                                <div>
                                                    <span className={`text-sm font-semibold ${selectedZone?.id === z.id ? 'text-emerald-900' : 'text-slate-700'}`}>{z.code}</span>
                                                    <span className="text-[10px] text-slate-500 block uppercase">{z.name}</span>
                                                </div>
                                            </div>
                                            <div className="flex items-center">
                                                {canManageTopology && (
                                                    <>
                                                        <button type="button" onClick={(e) => { e.stopPropagation(); setModalConfig({ open: true, type: 'zone', data: z }); }} className="p-1.5 text-slate-400 hover:text-blue-600">
                                                            <Edit size={14} />
                                                        </button>
                                                        <button type="button" onClick={(e) => { e.stopPropagation(); setDeleteConfirm({ open: true, type: 'zone', id: z.id, label: `Zona ${z.code}` }); }} className="p-1.5 text-slate-400 hover:text-rose-600">
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </>
                                                )}
                                                {selectedZone?.id !== z.id && <ChevronRight size={16} className="text-slate-300 ml-1" />}
                                            </div>
                                        </div>
                                    ))}
                    </div>
                </Card>

                <Card className="lg:col-span-6 flex flex-col overflow-hidden bg-white border-slate-200/60 shadow-xs">
                    <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                        <div className="flex items-center gap-2 font-semibold text-slate-800 text-sm">
                            <Layers className="w-4 h-4 text-purple-600" />
                            <span>Endereços {selectedWarehouse && selectedZone ? `(${selectedWarehouse.code}-${selectedZone.code})` : ''}</span>
                        </div>
                        {canManageTopology && (
                            <div className="flex items-center gap-2">
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-8 gap-1 text-xs border-purple-200 text-purple-700 hover:bg-purple-50"
                                    onClick={() => { setImportFile(null); setImportResult(null); setIsImportModalOpen(true); }}
                                >
                                    <Upload className="w-3.5 h-3.5" /> Importar CSV
                                </Button>
                                {selectedZone && (
                                    <Button
                                        size="sm"
                                        className="h-8 gap-1 text-xs bg-blue-600 hover:bg-blue-700 text-white"
                                        onClick={() => { resL(EMPTY_LOCATION); setModalConfig({ open: true, type: 'location', data: null }); }}
                                    >
                                        <Plus className="w-3.5 h-3.5" /> Novo Endereço
                                    </Button>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="p-3 border-b border-slate-100 bg-white flex flex-wrap items-center gap-3">
                        <div className="relative flex-1 min-w-[180px]">
                            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <Input
                                placeholder="Buscar endereço (Ex: P1-C1-B1)..."
                                value={searchLocation}
                                onChange={(e) => { setSearchLocation(e.target.value); setPage(1); }}
                                className="pl-8 h-8 text-xs"
                            />
                        </div>
                        <div className="w-44">
                            <Select value={filterType} onValueChange={(v) => { setFilterType(v); setPage(1); }}>
                                <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Tipo" /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="ALL">Todos os Tipos</SelectItem>
                                    {storageTypes.map(t => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="flex-1 overflow-auto">
                        <Table>
                            <TableHeader className="bg-slate-50/50 sticky top-0 z-10">
                                <TableRow>
                                    <TableHead className="w-[180px]">Código Final (Etiqueta)</TableHead>
                                    <TableHead>Tipo de Armazenagem</TableHead>
                                    <TableHead className="w-[180px]">Capacidade Base</TableHead>
                                    <TableHead className="w-[100px] text-center">Status</TableHead>
                                    {hasLocationActions && <TableHead className="text-right">Ações</TableHead>}
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {!selectedZone ? (
                                    <TableRow><TableCell colSpan={hasLocationActions ? 5 : 4} className="h-24 text-center text-xs text-slate-400">Selecione uma zona para visualizar os endereços.</TableCell></TableRow>
                                ) : loadingLocations ? (
                                    <TableRow><TableCell colSpan={hasLocationActions ? 5 : 4} className="h-24 text-center"><Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" /></TableCell></TableRow>
                                ) : paginatedLocations.length === 0 ? (
                                    <TableRow><TableCell colSpan={hasLocationActions ? 5 : 4} className="h-24 text-center text-slate-500">Nenhum endereço listado.</TableCell></TableRow>
                                ) : paginatedLocations.map(l => (
                                    <TableRow key={l.id}>
                                        <TableCell className="font-mono text-sm font-semibold text-slate-900">{l.fullPath}</TableCell>
                                        <TableCell><Badge variant="secondary" className="bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-default">{l.storageTypeName}</Badge></TableCell>
                                        <TableCell>
                                            <span className="font-semibold text-slate-800 text-xs">{l.baseCapacity} posições (Chão)</span>
                                        </TableCell>
                                        <TableCell className="text-center">{l.isActive ? <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">Ativo</Badge> : <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-200">Inativo</Badge>}</TableCell>
                                        {hasLocationActions && (
                                            <TableCell className="text-right space-x-1">
                                                {canViewTopology && (
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        onClick={() => setLocationToPrint(l)}
                                                        className="text-slate-600 hover:text-blue-600 w-8 h-8"
                                                        title="Imprimir Etiqueta do Endereço"
                                                    >
                                                        <Printer className="w-4 h-4" />
                                                    </Button>
                                                )}
                                                {canManageTopology && (
                                                    <>
                                                        <Button variant="ghost" size="icon" onClick={() => setModalConfig({ open: true, type: 'location', data: l })} className="text-slate-600 hover:text-blue-600 w-8 h-8">
                                                            <Edit className="w-4 h-4" />
                                                        </Button>
                                                        <Button variant="ghost" size="icon" onClick={() => setDeleteConfirm({ open: true, type: 'location', id: l.id, label: l.fullPath })} className="text-slate-600 hover:text-rose-600 w-8 h-8">
                                                            <Trash2 className="w-4 h-4" />
                                                        </Button>
                                                    </>
                                                )}
                                            </TableCell>
                                        )}
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>

                    {selectedZone && filteredLocations.length > 0 && (
                        <div className="p-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between shrink-0 text-xs text-slate-500">
                            <span>Mostrando {(page - 1) * PAGE_SIZE + 1} a {Math.min(page * PAGE_SIZE, filteredLocations.length)} de {filteredLocations.length} endereços</span>
                            <div className="flex gap-2">
                                <Button variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="h-7 text-xs bg-white">Anterior</Button>
                                <span className="text-xs font-mono self-center text-slate-600 px-1">Página {page} de {totalPages || 1}</span>
                                <Button variant="outline" size="sm" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages || totalPages === 0} className="h-7 text-xs bg-white">Próxima</Button>
                            </div>
                        </div>
                    )}
                </Card>
            </div>

            {canManageTopology && (
                <Dialog open={modalConfig.open} onOpenChange={(o) => { if (!o) setModalConfig({ open: false, type: null, data: null }); }}>
                    <DialogContent className="sm:max-w-[420px] bg-white">
                        <DialogHeader><DialogTitle>{modalConfig.data?.id ? 'Editar' : 'Novo'} {modalConfig.type === 'warehouse' ? 'Armazém' : modalConfig.type === 'zone' ? 'Zona' : 'Endereço'}</DialogTitle></DialogHeader>
                        {modalConfig.type === 'warehouse' && (
                            <form onSubmit={subW(onSubmitW)} className="space-y-4">
                                <div className="space-y-1.5"><Label>Código (Ex: P1) *</Label><Input {...regW('code')} disabled={Boolean(modalConfig.data?.id)} />{errW.code && <p className="text-xs text-rose-500">{errW.code.message}</p>}</div>
                                <div className="space-y-1.5"><Label>Nome *</Label><Input {...regW('name')} />{errW.name && <p className="text-xs text-rose-500">{errW.name.message}</p>}</div>
                                <div className="space-y-1.5"><Label>Pé Direito Livre (m) *</Label><Input type="number" step="0.1" {...regW('clearanceHeight')} />{errW.clearanceHeight && <p className="text-xs text-rose-500">{errW.clearanceHeight.message}</p>}</div>
                                <DialogFooter>
                                    <Button type="submit" disabled={isCreatingW || isUpdatingW} className="bg-blue-600 hover:bg-blue-700 text-white w-full">
                                        {(isCreatingW || isUpdatingW) && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                                        Salvar
                                    </Button>
                                </DialogFooter>
                            </form>
                        )}
                        {modalConfig.type === 'zone' && (
                            <form onSubmit={subZ(onSubmitZ)} className="space-y-4">
                                <div className="space-y-1.5"><Label>Código (Ex: C1) *</Label><Input {...regZ('code')} />{errZ.code && <p className="text-xs text-rose-500">{errZ.code.message}</p>}</div>
                                <div className="space-y-1.5"><Label>Nome *</Label><Input {...regZ('name')} />{errZ.name && <p className="text-xs text-rose-500">{errZ.name.message}</p>}</div>
                                <DialogFooter>
                                    <Button type="submit" disabled={isCreatingZ || isUpdatingZ} className="bg-blue-600 hover:bg-blue-700 text-white w-full">
                                        {(isCreatingZ || isUpdatingZ) && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                                        Salvar
                                    </Button>
                                </DialogFooter>
                            </form>
                        )}
                        {modalConfig.type === 'location' && (
                            <form onSubmit={subL(onSubmitL)} className="space-y-4">
                                <div className="space-y-1.5"><Label>Código (Ex: B1) *</Label><Input {...regL('code')} />{errL.code && <p className="text-xs text-rose-500">{errL.code.message}</p>}</div>
                                <div className="space-y-1.5">
                                    <Label>Tipo de Armazenamento *</Label>
                                    <Select onValueChange={(v) => setValL('storageTypeId', v, { shouldValidate: true })} value={selectedStorageTypeId}>
                                        <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                                        <SelectContent>{storageTypes.map(t => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent>
                                    </Select>
                                    {errL.storageTypeId && <p className="text-xs text-rose-500">{errL.storageTypeId.message}</p>}
                                </div>
                                <div className="space-y-1.5"><Label>Capacidade Chão *</Label><Input type="number" {...regL('baseCapacity')} />{errL.baseCapacity && <p className="text-xs text-rose-500">{errL.baseCapacity.message}</p>}</div>
                                <div className="flex items-center space-x-2 pt-2">
                                    <input
                                        type="checkbox"
                                        id="locActiveCheck"
                                        checked={Boolean(isLocationActive)}
                                        onChange={(e) => setValL('isActive', e.target.checked)}
                                        className="rounded border-slate-300"
                                    />
                                    <Label htmlFor="locActiveCheck" className="text-sm font-medium text-slate-700 cursor-pointer">Endereço Ativo</Label>
                                </div>
                                <DialogFooter>
                                    <Button type="submit" disabled={isCreatingL || isUpdatingL} className="bg-blue-600 hover:bg-blue-700 text-white w-full">
                                        {(isCreatingL || isUpdatingL) && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                                        Salvar
                                    </Button>
                                </DialogFooter>
                            </form>
                        )}
                    </DialogContent>
                </Dialog>
            )}

            {canManageTopology && (
                <Dialog open={deleteConfirm.open} onOpenChange={(o) => !o && !isDeleting && setDeleteConfirm({ open: false, type: null, id: null, label: '' })}>
                    <DialogContent className="sm:max-w-[400px] bg-white">
                        <DialogHeader><DialogTitle>Confirmar Exclusão</DialogTitle></DialogHeader>
                        <p className="text-sm text-slate-600">Excluir <strong>{deleteConfirm.label}</strong>?</p>
                        <DialogFooter>
                            <Button variant="outline" disabled={isDeleting} onClick={() => setDeleteConfirm({ open: false, type: null, id: null, label: '' })}>Cancelar</Button>
                            <Button disabled={isDeleting} onClick={confirmDeleteAction} className="bg-rose-600 hover:bg-rose-700 text-white">
                                {isDeleting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                                Excluir
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}

            {canManageTopology && (
                <Dialog open={isImportModalOpen} onOpenChange={(o) => { if (!o && !isImporting) { setIsImportModalOpen(false); setImportFile(null); setImportResult(null); } }}>
                    <DialogContent className="sm:max-w-[500px] bg-white">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2">
                                <FileSpreadsheet className="w-5 h-5 text-purple-600" />
                                Importar Endereços via CSV
                            </DialogTitle>
                        </DialogHeader>
                        <form onSubmit={handleImportSubmit} className="space-y-4">
                            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-2">
                                {selectedWarehouse && selectedZone ? (
                                    <div className="font-semibold text-slate-800">
                                        Zona em foco: <span className="font-mono text-purple-700">{selectedWarehouse.code}-{selectedZone.code}</span>
                                    </div>
                                ) : (
                                    <div className="font-semibold text-slate-800">
                                        Importação em lote por Armazém e Zona informados na planilha
                                    </div>
                                )}
                                <p>Baixe o arquivo modelo para ver as colunas esperadas (<span className="font-mono">ARMAZEM;ZONA;ENDERECO;TIPO_ARMAZENAMENTO;CAPACIDADE</span>) e os tipos de armazenamento disponíveis.</p>
                                <Button type="button" variant="outline" size="sm" onClick={handleDownloadTemplate} className="h-7 text-xs gap-1.5 bg-white">
                                    <Download className="w-3.5 h-3.5" /> Baixar Planilha Modelo (.csv)
                                </Button>
                            </div>
                            <div className="space-y-1.5">
                                <Label>Arquivo CSV *</Label>
                                <Input
                                    type="file"
                                    accept=".csv,text/csv"
                                    onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                                    className="text-xs cursor-pointer"
                                />
                            </div>
                            {importResult && (
                                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1 max-h-40 overflow-y-auto">
                                    <div className="font-semibold">{importResult.message || 'Importação finalizada.'}</div>
                                    {Array.isArray(importResult.errors) && importResult.errors.length > 0 && (
                                        <div className="text-rose-700 pt-1">
                                            Avisos/Erros: {importResult.errors.join(' | ')}
                                        </div>
                                    )}
                                </div>
                            )}
                            <DialogFooter>
                                <Button type="button" variant="outline" disabled={isImporting} onClick={() => setIsImportModalOpen(false)}>Fechar</Button>
                                <Button type="submit" disabled={isImporting || !importFile} className="bg-purple-600 hover:bg-purple-700 text-white">
                                    {isImporting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />} Importar
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>
            )}

            {canViewTopology && (
                <PrintLocationModal
                    open={Boolean(locationToPrint)}
                    onOpenChange={(open) => !open && setLocationToPrint(null)}
                    location={locationToPrint}
                    warehouseName={selectedWarehouse?.name}
                />
            )}
        </div>
    );
}