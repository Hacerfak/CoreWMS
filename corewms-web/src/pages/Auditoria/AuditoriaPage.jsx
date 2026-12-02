import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useGetApiAuditLogs } from '@/api/generated/audit/audit';
import { useHasPermission } from '@/hooks/useHasPermission';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { ScrollText, Search, Loader2, FilterX, Eye, ChevronLeft, ChevronRight, ShieldAlert, Globe } from 'lucide-react';

const filterSchema = z.object({
    entityName: z.string().optional(),
    userId: z.string().optional(),
    clientIp: z.string().optional(),
});

export default function AuditoriaPage() {
    const canViewAudit = useHasPermission('audit:view');

    const [page, setPage] = useState(1);
    const pageSize = 20;

    // Inicialização preguiçosa (lazy) para evitar chamadas impuras durante o render
    const [dateRange, setDateRange] = useState(() => ({
        from: new Date(),
        to: new Date()
    }));

    const [appliedFilters, setAppliedFilters] = useState(() => {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        const end = new Date();
        end.setHours(23, 59, 59, 999);
        return { StartDate: start.toISOString(), EndDate: end.toISOString() };
    });

    const [selectedLog, setSelectedLog] = useState(null);

    const { register, handleSubmit, reset } = useForm({
        resolver: zodResolver(filterSchema),
        defaultValues: { entityName: '', userId: '', clientIp: '' }
    });

    const { data: apiResponse, isLoading, isFetching } = useGetApiAuditLogs(
        {
            ...appliedFilters,
            Page: page,
            PageSize: pageSize
        },
        {
            query: { enabled: canViewAudit }
        }
    );

    const { items: logs = [], totalCount = 0 } = apiResponse || {};
    const totalPages = Math.ceil(totalCount / pageSize);

    if (!canViewAudit) {
        return (
            <div className="bg-white border border-slate-200/60 rounded-xl p-12 h-full shadow-xs flex flex-col items-center justify-center text-center space-y-2">
                <ShieldAlert className="h-8 w-8 text-amber-500" />
                <p className="text-sm font-semibold text-slate-800">Acesso Restrito</p>
                <p className="text-xs text-slate-500">Seu perfil não possui permissão para consultar os registros de auditoria.</p>
            </div>
        );
    }

    const onSubmitFilters = (data) => {
        setPage(1);

        let startString = undefined;
        let endString = undefined;

        if (dateRange?.from) {
            const fromDate = new Date(dateRange.from);
            fromDate.setHours(0, 0, 0, 0);
            startString = fromDate.toISOString();
        }

        if (dateRange?.to) {
            const toDate = new Date(dateRange.to);
            toDate.setHours(23, 59, 59, 999);
            endString = toDate.toISOString();
        } else if (dateRange?.from) {
            const toDate = new Date(dateRange.from);
            toDate.setHours(23, 59, 59, 999);
            endString = toDate.toISOString();
        }

        setAppliedFilters({
            EntityName: data.entityName?.trim() || undefined,
            UserId: data.userId?.trim() || undefined,
            ClientIp: data.clientIp?.trim() || undefined,
            StartDate: startString,
            EndDate: endString,
        });
    };

    const handleClearFilters = () => {
        reset({ entityName: '', userId: '', clientIp: '' });
        setDateRange(undefined);
        setPage(1);
        setAppliedFilters({});
    };

    const getActionBadge = (action) => {
        switch (action) {
            case 'Create': return <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">Criação</Badge>;
            case 'Update': return <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">Edição</Badge>;
            case 'Delete': return <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-200">Exclusão</Badge>;
            default: return <Badge variant="outline">{action}</Badge>;
        }
    };

    return (
        <div className="flex flex-col h-full space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">Auditoria do Sistema</h1>
                    <p className="text-sm text-slate-500 mt-1">Rastreabilidade completa de ações e alterações de registros.</p>
                </div>
            </div>

            <div className="bg-white border border-slate-200/60 rounded-xl shadow-xs flex-1 flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-300">
                {/* BARRA DE FILTROS COM DATE RANGE PICKER SHADCN */}
                <form onSubmit={handleSubmit(onSubmitFilters)} className="p-4 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-end gap-3">
                    <div className="space-y-1.5 flex-1 min-w-[160px]">
                        <label className="text-xs font-semibold text-slate-500">Tabela/Entidade</label>
                        <Input placeholder="Ex: Customer" {...register('entityName')} className="bg-white h-9 text-xs" />
                    </div>
                    <div className="space-y-1.5 flex-1 min-w-[160px]">
                        <label className="text-xs font-semibold text-slate-500">ID do Usuário</label>
                        <Input placeholder="GUID do usuário..." {...register('userId')} className="bg-white h-9 text-xs" />
                    </div>
                    <div className="space-y-1.5 flex-1 min-w-[160px]">
                        <label className="text-xs font-semibold text-slate-500">IP de Origem</label>
                        <Input placeholder="IPv4 ou IPv6..." {...register('clientIp')} className="bg-white h-9 text-xs" />
                    </div>

                    {/* Seletor Oficial Shadcn */}
                    <div className="space-y-1.5 min-w-[260px]">
                        <label className="text-xs font-semibold text-slate-500">Período de Registro</label>
                        <DateRangePicker date={dateRange} setDate={setDateRange} className="w-full" />
                    </div>

                    <div className="flex items-center gap-2">
                        <Button type="button" variant="outline" onClick={handleClearFilters} className="bg-white h-9 px-3" title="Limpar Filtros">
                            <FilterX className="h-4 w-4" />
                        </Button>
                        <Button type="submit" disabled={isFetching} className="bg-slate-900 hover:bg-slate-800 text-white min-w-[110px] h-9 text-xs">
                            {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Search className="mr-2 h-3.5 w-3.5" /> Buscar</>}
                        </Button>
                    </div>
                </form>

                {/* TABELA DE LOGS */}
                <div className="flex-1 overflow-auto">
                    <Table>
                        <TableHeader className="bg-slate-50/50 sticky top-0 backdrop-blur-sm z-10">
                            <TableRow>
                                <TableHead>Data/Hora</TableHead>
                                <TableHead>Usuário</TableHead>
                                <TableHead>IP de Origem</TableHead>
                                <TableHead>Ação</TableHead>
                                <TableHead>Entidade</TableHead>
                                <TableHead>Registro Afetado (ID)</TableHead>
                                <TableHead className="text-right">Detalhes</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoading ? (
                                <TableRow><TableCell colSpan={7} className="h-24 text-center"><Loader2 className="h-6 w-6 animate-spin text-blue-600 mx-auto" /></TableCell></TableRow>
                            ) : logs.length === 0 ? (
                                <TableRow><TableCell colSpan={7} className="h-24 text-center text-slate-500">Nenhum registro de auditoria encontrado.</TableCell></TableRow>
                            ) : (
                                logs.map((log) => (
                                    <TableRow key={log.id} className="hover:bg-slate-50/50">
                                        <TableCell className="text-sm font-mono text-slate-600">
                                            {new Date(log.timestamp).toLocaleString('pt-BR')}
                                        </TableCell>
                                        <TableCell className="text-sm">
                                            <div className="flex flex-col">
                                                <span className="font-medium text-slate-900">{log.userName || 'Sistema'}</span>
                                                <span className="text-[10px] font-mono text-slate-400" title="ID">{log.userId}</span>
                                            </div>
                                        </TableCell>
                                        <TableCell className="text-xs font-mono text-slate-600">
                                            {log.clientIp || <span className="text-slate-400 italic">Interno</span>}
                                        </TableCell>
                                        <TableCell>{getActionBadge(log.action)}</TableCell>
                                        <TableCell className="font-medium text-slate-900">{log.entityName}</TableCell>
                                        <TableCell className="text-sm font-mono text-slate-500">{log.entityId}</TableCell>
                                        <TableCell className="text-right">
                                            <Button variant="ghost" size="sm" onClick={() => setSelectedLog(log)} className="text-blue-600 hover:bg-blue-50">
                                                <Eye className="h-4 w-4 mr-1" /> Ver Alterações
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))
                            )}
                        </TableBody>
                    </Table>
                </div>

                {/* PAGINAÇÃO */}
                <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between">
                    <span className="text-sm text-slate-500">
                        Total: <strong className="text-slate-900">{totalCount}</strong> registros
                    </span>
                    <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1 || isFetching}>
                            <ChevronLeft className="h-4 w-4 mr-1" /> Anterior
                        </Button>
                        <span className="text-sm font-medium text-slate-700 px-4">
                            Página {page} de {totalPages || 1}
                        </span>
                        <Button variant="outline" size="sm" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages || isFetching}>
                            Próxima <ChevronRight className="h-4 w-4 ml-1" />
                        </Button>
                    </div>
                </div>
            </div>

            {/* MODAL DE DETALHES (JSON) */}
            <Dialog open={!!selectedLog} onOpenChange={(open) => !open && setSelectedLog(null)}>
                <DialogContent className="sm:max-w-3xl bg-white">
                    <DialogHeader>
                        <DialogTitle className="text-slate-900 flex items-center gap-2">
                            <ScrollText className="text-blue-600" size={20} /> Detalhes do Registro
                        </DialogTitle>
                        <DialogDescription className="text-slate-500 flex flex-wrap items-center gap-x-4 gap-y-1">
                            <span>
                                Propriedades afetadas na entidade <strong className="text-slate-800">{selectedLog?.entityName}</strong>.
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono text-xs text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                                <Globe size={12} className="text-slate-400" />
                                {selectedLog?.clientIp || 'Interno (Sistema)'}
                            </span>
                        </DialogDescription>
                    </DialogHeader>
                    <div className="bg-slate-900 rounded-lg p-4 mt-2 overflow-auto max-h-[500px]">
                        <pre className="text-emerald-400 font-mono text-sm leading-relaxed">
                            {JSON.stringify(selectedLog?.changes || {}, null, 2)}
                        </pre>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}