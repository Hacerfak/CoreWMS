import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useQueryClient } from '@tanstack/react-query';
import {
    useGetApiTopologyStorageTypes,
    usePostApiTopologyStorageTypes,
    usePutApiTopologyStorageTypesId,
    useDeleteApiTopologyStorageTypesId
} from '@/api/generated/topology/topology';
import { useHasPermission } from '@/hooks/useHasPermission';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Loader2, Plus, Edit, Trash2, Layers } from 'lucide-react';
import { toast } from 'sonner';

const storageTypeSchema = z.object({
    name: z.string().min(3, 'O nome deve ter no mínimo 3 caracteres.'),
    role: z.coerce.number().min(1),
    capacityStrategy: z.coerce.number().min(1),
    allowMixedProducts: z.boolean().default(false),
    allowMixedBatches: z.boolean().default(false),
});

const DEFAULT_VALUES = {
    name: '',
    role: 1,
    capacityStrategy: 1,
    allowMixedProducts: false,
    allowMixedBatches: false,
};

const ROLE_TO_NUMBER = {
    1: 1,
    2: 2,
    3: 3,
    4: 4,
    Storage: 1,
    Dock: 2,
    Quality: 3,
    Virtual: 4,
};

const STRATEGY_TO_NUMBER = {
    1: 1,
    2: 2,
    Unitary: 1,
    DynamicStacking: 2,
};

const normalizeRole = (role) => ROLE_TO_NUMBER[role] ?? (Number(role) || 1);
const normalizeStrategy = (strategy) => STRATEGY_TO_NUMBER[strategy] ?? (Number(strategy) || 1);

const getErrorMessage = (err, fallback) => {
    const data = err?.response?.data;
    if (typeof data === 'string') return data;
    if (data?.message) return data.message;
    if (data?.title) return data.title;
    return err?.message || fallback;
};

export default function StorageTypesTab() {
    const queryClient = useQueryClient();

    const canViewTopology = useHasPermission(['topology:view', 'topology:manage']);
    const canManageTopology = useHasPermission('topology:manage');

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [selectedType, setSelectedType] = useState(null);
    const [typeToDelete, setTypeToDelete] = useState(null);

    const { data: storageTypes = [], isLoading, refetch } = useGetApiTopologyStorageTypes({
        query: { enabled: canViewTopology }
    });

    const invalidateStorageTypesCache = () => {
        queryClient.invalidateQueries({
            predicate: (q) => {
                const key = String(q.queryKey?.[0] || '');
                return key.startsWith('/api/topology/storage-types') || key === 'topology-occupancy';
            }
        });
        refetch();
    };

    const { register, control, handleSubmit, setValue, reset, formState: { errors } } = useForm({
        resolver: zodResolver(storageTypeSchema),
        defaultValues: DEFAULT_VALUES,
        values: selectedType
            ? {
                name: selectedType.name || '',
                role: normalizeRole(selectedType.role),
                capacityStrategy: normalizeStrategy(selectedType.capacityStrategy),
                allowMixedProducts: Boolean(selectedType.allowMixedProducts),
                allowMixedBatches: Boolean(selectedType.allowMixedBatches),
            }
            : DEFAULT_VALUES,
    });

    const formValues = useWatch({ control });

    const { mutate: createType, isPending: isCreating } = usePostApiTopologyStorageTypes({
        mutation: {
            onSuccess: () => {
                toast.success('Tipo de armazenamento criado com sucesso!');
                invalidateStorageTypesCache();
                setIsModalOpen(false);
                setSelectedType(null);
                reset(DEFAULT_VALUES);
            },
            onError: (err) => toast.error(getErrorMessage(err, 'Erro ao criar tipo de armazenamento.'))
        }
    });

    const { mutate: updateType, isPending: isUpdating } = usePutApiTopologyStorageTypesId({
        mutation: {
            onSuccess: () => {
                toast.success('Tipo de armazenamento atualizado com sucesso!');
                invalidateStorageTypesCache();
                setIsModalOpen(false);
                setSelectedType(null);
            },
            onError: (err) => toast.error(getErrorMessage(err, 'Erro ao atualizar tipo de armazenamento.'))
        }
    });

    const { mutate: deleteType, isPending: isDeleting } = useDeleteApiTopologyStorageTypesId({
        mutation: {
            onSuccess: () => {
                toast.success('Tipo de armazenamento removido com sucesso!');
                invalidateStorageTypesCache();
                setTypeToDelete(null);
            },
            onError: (err) => toast.error(getErrorMessage(err, 'Erro ao remover tipo de armazenamento.'))
        }
    });

    const onSubmit = (data) => {
        if (!canManageTopology) return;
        if (selectedType) updateType({ id: selectedType.id, data });
        else createType({ data });
    };

    const isSaving = isCreating || isUpdating;

    const getRoleBadge = (role) => {
        switch (normalizeRole(role)) {
            case 1: return <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">Armazenamento</Badge>;
            case 2: return <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200">Doca</Badge>;
            case 3: return <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-200">Qualidade</Badge>;
            case 4: return <Badge variant="outline" className="bg-slate-50 text-slate-700 border-slate-200">Virtual</Badge>;
            default: return <Badge variant="outline">Desconhecido</Badge>;
        }
    };

    const colSpanCount = canManageTopology ? 4 : 3;

    return (
        <div className="bg-white border border-slate-200/60 rounded-xl shadow-sm flex flex-col overflow-hidden h-full">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                <h3 className="font-semibold text-slate-800">Tipos de Armazenamento</h3>
                {canManageTopology && (
                    <Button
                        onClick={() => {
                            setSelectedType(null);
                            reset(DEFAULT_VALUES);
                            setIsModalOpen(true);
                        }}
                        className="bg-blue-600 hover:bg-blue-700 text-white h-8"
                    >
                        <Plus className="mr-2 h-4 w-4" /> Novo Tipo
                    </Button>
                )}
            </div>

            <div className="flex-1 overflow-auto">
                <Table>
                    <TableHeader className="bg-slate-50/50 sticky top-0 z-10">
                        <TableRow>
                            <TableHead>Nome e Finalidade</TableHead>
                            <TableHead>Estratégia de Capacidade</TableHead>
                            <TableHead>Regras de Restrição</TableHead>
                            {canManageTopology && <TableHead className="text-right">Ações</TableHead>}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {isLoading ? (
                            <TableRow><TableCell colSpan={colSpanCount} className="h-24 text-center"><Loader2 className="h-6 w-6 animate-spin text-blue-600 mx-auto" /></TableCell></TableRow>
                        ) : storageTypes.length === 0 ? (
                            <TableRow><TableCell colSpan={colSpanCount} className="h-24 text-center text-slate-500">Nenhum tipo cadastrado.</TableCell></TableRow>
                        ) : storageTypes.map((type) => (
                            <TableRow key={type.id} className="hover:bg-slate-50/50">
                                <TableCell>
                                    <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center"><Layers size={16} /></div>
                                        <div className="flex flex-col gap-1">
                                            <span className="font-semibold text-slate-900">{type.name}</span>
                                            <div className="flex items-center gap-2">
                                                {getRoleBadge(type.role)}
                                            </div>
                                        </div>
                                    </div>
                                </TableCell>
                                <TableCell>
                                    {normalizeStrategy(type.capacityStrategy) === 1
                                        ? <Badge variant="outline" className="bg-slate-100">Unitária</Badge>
                                        : <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">Dinâmica</Badge>}
                                </TableCell>
                                <TableCell>
                                    <div className="flex gap-2">
                                        {type.allowMixedProducts ? <Badge variant="outline" className="text-amber-600 border-amber-200 bg-amber-50">Mistura Produtos</Badge> : <Badge variant="outline" className="text-slate-500">Bloqueia Prod. Diferentes</Badge>}
                                        {type.allowMixedBatches ? <Badge variant="outline" className="text-amber-600 border-amber-200 bg-amber-50">Mistura Lotes</Badge> : <Badge variant="outline" className="text-slate-500">Bloqueia Lotes</Badge>}
                                    </div>
                                </TableCell>
                                {canManageTopology && (
                                    <TableCell className="text-right space-x-1">
                                        <Button variant="ghost" size="sm" onClick={() => { setSelectedType(type); setIsModalOpen(true); }} className="text-blue-600 hover:bg-blue-50"><Edit className="h-4 w-4" /></Button>
                                        <Button variant="ghost" size="sm" onClick={() => setTypeToDelete(type)} className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"><Trash2 className="h-4 w-4" /></Button>
                                    </TableCell>
                                )}
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </div>

            {canManageTopology && (
                <Dialog
                    open={isModalOpen}
                    onOpenChange={(open) => {
                        if (isSaving) return;
                        setIsModalOpen(open);
                        if (!open) {
                            setSelectedType(null);
                            reset(DEFAULT_VALUES);
                        }
                    }}
                >
                    <DialogContent className="sm:max-w-md bg-white">
                        <DialogHeader>
                            <DialogTitle>{selectedType ? 'Editar Tipo' : 'Novo Tipo de Armazenamento'}</DialogTitle>
                        </DialogHeader>
                        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5 py-2">
                            <div className="space-y-1.5">
                                <Label>Nome (Ex: Blocado Padrão) *</Label>
                                <Input {...register('name')} className={errors.name ? 'border-rose-500' : ''} />
                                {errors.name && <p className="text-xs text-rose-500">{errors.name.message}</p>}
                            </div>

                            <div className="space-y-1.5">
                                <Label>Finalidade de Sistema (Role) *</Label>
                                <Select value={String(formValues?.role || '1')} onValueChange={(v) => setValue('role', Number(v), { shouldValidate: true })}>
                                    <SelectTrigger>
                                        <SelectValue placeholder="Selecione a finalidade" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="1">Armazenamento (Físico)</SelectItem>
                                        <SelectItem value="2">Doca (Recebimento / Expedição)</SelectItem>
                                        <SelectItem value="3">Qualidade</SelectItem>
                                        <SelectItem value="4">Virtual / Lógico</SelectItem>
                                    </SelectContent>
                                </Select>
                                <p className="text-[10px] text-slate-500">Essa regra dita os bloqueios operacionais da máquina de estados do WMS.</p>
                            </div>

                            <div className="space-y-1.5">
                                <Label>Cálculo de Capacidade do Espaço *</Label>
                                <Select value={String(formValues?.capacityStrategy || '1')} onValueChange={(v) => setValue('capacityStrategy', Number(v), { shouldValidate: true })}>
                                    <SelectTrigger>
                                        <SelectValue placeholder="Selecione a estratégia" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="1">Capacidade Unitária</SelectItem>
                                        <SelectItem value="2">Capacidade Dinâmica (Empilhamento)</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-4 pt-2 border-t">
                                <div className="flex items-center justify-between">
                                    <Label className="text-slate-600">Permitir SKUs misturados no mesmo endereço</Label>
                                    <Switch checked={Boolean(formValues?.allowMixedProducts)} onCheckedChange={(v) => setValue('allowMixedProducts', v)} />
                                </div>
                                <div className="flex items-center justify-between">
                                    <Label className="text-slate-600">Permitir Lotes misturados no mesmo endereço</Label>
                                    <Switch checked={Boolean(formValues?.allowMixedBatches)} onCheckedChange={(v) => setValue('allowMixedBatches', v)} />
                                </div>
                            </div>

                            <DialogFooter>
                                <Button type="button" variant="outline" disabled={isSaving} onClick={() => setIsModalOpen(false)}>Cancelar</Button>
                                <Button type="submit" disabled={isSaving} className="bg-slate-900 text-white">
                                    {isSaving ? <Loader2 className="animate-spin h-4 w-4" /> : 'Salvar'}
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>
            )}

            {canManageTopology && (
                <AlertDialog open={Boolean(typeToDelete)} onOpenChange={(open) => !open && !isDeleting && setTypeToDelete(null)}>
                    <AlertDialogContent className="bg-white">
                        <AlertDialogHeader>
                            <AlertDialogTitle>Excluir Tipo de Armazenamento?</AlertDialogTitle>
                            <AlertDialogDescription>Esta ação é irreversível e só ocorrerá se não houver endereços vinculados.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel disabled={isDeleting}>Cancelar</AlertDialogCancel>
                            <AlertDialogAction
                                onClick={(e) => {
                                    e.preventDefault();
                                    if (typeToDelete?.id) deleteType({ id: typeToDelete.id });
                                }}
                                disabled={isDeleting}
                                className="bg-rose-600 hover:bg-rose-700 text-white"
                            >
                                {isDeleting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                                Confirmar
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            )}
        </div>
    );
}