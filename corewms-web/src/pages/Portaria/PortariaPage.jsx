import { useEffect, useState } from 'react';
import { customInstance } from '@/api/orval-mutator';
import { useHasPermission } from '@/hooks/useHasPermission';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle
} from '@/components/ui/alert-dialog';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter
} from '@/components/ui/dialog';
import {
    Truck, Plus, RefreshCw, Warehouse, CalendarClock, MapPin, Ban, Trash2
} from 'lucide-react';
import { toast } from 'sonner';

import OperacaoTab from './Tabs/OperacaoTab';
import AgendaTab from './Tabs/AgendaTab';
import NovoAgendamentoModal from './NovoAgendamentoModal';
import VincularAgendamentoModal from './VincularAgendamentoModal';

const createTodayDate = () => new Date();

const formatLocalYmd = (dateObj) => {
    const pad = (n) => String(n).padStart(2, '0');
    return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}`;
};

const isSameCalendarDay = (d1, d2) => {
    if (!(d1 instanceof Date) || !(d2 instanceof Date)) return false;
    if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return false;
    return (
        d1.getFullYear() === d2.getFullYear() &&
        d1.getMonth() === d2.getMonth() &&
        d1.getDate() === d2.getDate()
    );
};

export default function PortariaPage() {
    const canViewYard = useHasPermission('yard:view');
    const canOperateYard = useHasPermission('yard:operate');
    const canScheduleOrManageYard = useHasPermission(['yard:schedule', 'yard:manage']);
    const canManageYard = useHasPermission('yard:manage');

    const [todayBase, setTodayBase] = useState(createTodayDate);
    const [currentTab, setCurrentTab] = useState('operacao');
    const [appointments, setAppointments] = useState([]);
    const [isLoading, setIsLoading] = useState(canViewYard);
    const [refreshTick, setRefreshTick] = useState(0);

    // Data do Dashboard Operacional (sempre explícita, padrão Hoje)
    const [operacaoDate, setOperacaoDate] = useState(createTodayDate);

    // Filtros independentes da aba Agenda & Histórico
    const [filterDate, setFilterDate] = useState(createTodayDate);
    const [filterStatus, setFilterStatus] = useState('ALL');
    const [filterType, setFilterType] = useState('ALL');
    const [searchTerm, setSearchTerm] = useState('');
    const [appliedSearch, setAppliedSearch] = useState('');

    // Check-in
    const [checkinCode, setCheckinCode] = useState('');
    const [isCheckingIn, setIsCheckingIn] = useState(false);

    // Modais e Diálogos
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [appointmentToEdit, setAppointmentToEdit] = useState(null);
    const [appointmentToLink, setAppointmentToLink] = useState(null);

    const [docToCancel, setDocToCancel] = useState(null);
    const [docToDelete, setDocToDelete] = useState(null);
    const [docToMoveDock, setDocToMoveDock] = useState(null);
    const [selectedDockId, setSelectedDockId] = useState('');
    const [docks, setDocks] = useState([]);

    const isOperacaoToday = isSameCalendarDay(operacaoDate, todayBase);

    const triggerReload = () => {
        if (!canViewYard) return;
        setTodayBase(createTodayDate());
        if (currentTab === 'agenda') {
            setAppliedSearch(searchTerm);
        }
        setIsLoading(true);
        setRefreshTick(t => t + 1);
    };

    const handleTabChange = (nextTab) => {
        setCurrentTab(nextTab);
        if (canViewYard) setIsLoading(true);
    };

    const handleOperacaoDateChange = (newDate) => {
        const now = createTodayDate();
        setTodayBase(now);
        setOperacaoDate(newDate instanceof Date && !isNaN(newDate.getTime()) ? newDate : now);
        if (canViewYard) setIsLoading(true);
    };

    const handleResetOperacaoToday = () => {
        const now = createTodayDate();
        setTodayBase(now);
        setOperacaoDate(now);
        if (canViewYard) setIsLoading(true);
    };

    const handleFilterDateChange = (newDate) => {
        setFilterDate(newDate);
        if (canViewYard) setIsLoading(true);
    };

    const handleFilterStatusChange = (newStatus) => {
        setFilterStatus(newStatus);
        if (canViewYard) setIsLoading(true);
    };

    const handleFilterTypeChange = (newType) => {
        setFilterType(newType);
        if (canViewYard) setIsLoading(true);
    };

    useEffect(() => {
        if (!canViewYard) return;

        let isMounted = true;
        const params = new URLSearchParams();

        if (currentTab === 'operacao') {
            if (operacaoDate instanceof Date && !isNaN(operacaoDate.getTime())) {
                const dStr = formatLocalYmd(operacaoDate);
                params.append('startDate', dStr);
                params.append('endDate', dStr);
            }
            if (isOperacaoToday) {
                params.append('includeActive', 'true');
            }
        } else {
            if (filterDate instanceof Date && !isNaN(filterDate.getTime())) {
                const dStr = formatLocalYmd(filterDate);
                params.append('startDate', dStr);
                params.append('endDate', dStr);
            }
            if (filterStatus !== 'ALL') params.append('status', filterStatus);
            if (filterType !== 'ALL') params.append('type', filterType);
            if (appliedSearch) params.append('search', appliedSearch);
        }

        customInstance({
            url: `/api/yard/appointments?${params.toString()}`,
            method: 'GET'
        })
            .then(res => {
                if (isMounted) setAppointments(res?.data || res || []);
            })
            .catch(() => {
                if (isMounted) toast.error('Erro ao carregar dados de pátio e agendamentos.');
            })
            .finally(() => {
                if (isMounted) setIsLoading(false);
            });

        return () => {
            isMounted = false;
        };
    }, [currentTab, operacaoDate, isOperacaoToday, filterDate, filterStatus, filterType, appliedSearch, canViewYard, refreshTick]);

    useEffect(() => {
        if (!canOperateYard) return;

        let isMounted = true;
        customInstance({ url: '/api/topology/locations/docks', method: 'GET' })
            .then(res => {
                if (isMounted) setDocks(res?.data || res || []);
            })
            .catch(() => {
                if (isMounted) setDocks([]);
            });

        return () => {
            isMounted = false;
        };
    }, [canOperateYard]);

    const handleEditAppointment = (appointment) => {
        if (!canScheduleOrManageYard) return;
        setAppointmentToEdit(appointment);
        setIsModalOpen(true);
    };

    const handleCheckin = async (codeOrPlate) => {
        if (!codeOrPlate || !canOperateYard) return;
        try {
            setIsCheckingIn(true);
            const res = await customInstance({
                url: '/api/yard/checkin',
                method: 'POST',
                data: { codeOrPlate }
            });

            toast.success(res?.message || 'Check-in realizado com sucesso!');
            setCheckinCode('');
            triggerReload();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Erro ao realizar check-in.');
        } finally {
            setIsCheckingIn(false);
        }
    };

    const handleCheckout = async (appointmentId) => {
        if (!canOperateYard) return;
        try {
            const res = await customInstance({
                url: `/api/yard/appointments/${appointmentId}/checkout`,
                method: 'POST'
            });
            toast.success(res?.message || 'Check-out finalizado!');
            triggerReload();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Erro ao realizar check-out.');
        }
    };

    const handleConfirmMoveDock = async () => {
        if (!canOperateYard || !docToMoveDock) return;
        if (!selectedDockId) return toast.warning('Selecione uma doca.');
        try {
            await customInstance({
                url: `/api/yard/appointments/${docToMoveDock.id}/move-to-dock?dockLocationId=${selectedDockId}`,
                method: 'POST'
            });
            toast.success('Veículo posicionado na doca!');
            setDocToMoveDock(null);
            setSelectedDockId('');
            triggerReload();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Erro ao posicionar na doca.');
        }
    };

    const handleConfirmCancel = async () => {
        if (!canScheduleOrManageYard || !docToCancel) return;
        try {
            await customInstance({
                url: `/api/yard/appointments/${docToCancel.id}/cancel`,
                method: 'POST'
            });
            toast.success('Agendamento cancelado com sucesso.');
            setDocToCancel(null);
            triggerReload();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Erro ao cancelar.');
        }
    };

    const handleConfirmDelete = async () => {
        if (!canManageYard || !docToDelete) return;
        try {
            await customInstance({
                url: `/api/yard/appointments/${docToDelete.id}`,
                method: 'DELETE'
            });
            toast.success('Agendamento excluído definitivamente.');
            setDocToDelete(null);
            triggerReload();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Erro ao excluir agendamento.');
        }
    };

    return (
        <div className="flex flex-col space-y-6 h-full">
            {/* CABEÇALHO */}
            <div className="flex items-center justify-between shrink-0">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
                        <Truck className="h-6 w-6 text-orange-600" /> Portaria & Gestão de Pátio
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        Controle de acessos, permanência de veículos, encoste em docas e agendamentos.
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    {canViewYard && (
                        <Button variant="outline" size="sm" onClick={triggerReload} className="h-9 bg-white border-slate-200 text-slate-700 text-xs font-semibold shadow-xs">
                            <RefreshCw size={14} className={`mr-1.5 ${isLoading ? 'animate-spin' : ''}`} /> Atualizar
                        </Button>
                    )}
                    {canScheduleOrManageYard && (
                        <Button
                            onClick={() => {
                                setAppointmentToEdit(null);
                                setIsModalOpen(true);
                            }}
                            className="bg-orange-600 hover:bg-orange-700 text-white shadow-sm text-xs font-semibold h-9"
                        >
                            <Plus size={16} className="mr-1.5" /> Novo Agendamento / Entrada
                        </Button>
                    )}
                </div>
            </div>

            {/* ABAS PADRÃO ESTOQUE */}
            <Tabs value={currentTab} onValueChange={handleTabChange} className="flex-1 flex flex-col min-h-0 animate-in fade-in duration-300">
                <div className="bg-white border border-slate-200/60 rounded-xl p-1 w-fit shadow-xs shrink-0">
                    <TabsList className="bg-transparent h-10 gap-1">
                        <TabsTrigger value="operacao" className="data-[state=active]:bg-slate-100 data-[state=active]:text-slate-900 px-4 text-xs font-semibold">
                            <Warehouse className="w-4 h-4 mr-2" /> Dashboard Operacional do Dia
                        </TabsTrigger>
                        <TabsTrigger value="agenda" className="data-[state=active]:bg-slate-100 data-[state=active]:text-slate-900 px-4 text-xs font-semibold">
                            <CalendarClock className="w-4 h-4 mr-2" /> Agenda & Histórico (CRUD Completo)
                        </TabsTrigger>
                    </TabsList>
                </div>

                <div className="flex-1 mt-4 relative min-h-0">
                    {currentTab === 'operacao' && (
                        <div className="h-full animate-in fade-in slide-in-from-bottom-2 duration-300">
                            <OperacaoTab
                                appointments={appointments}
                                operacaoDate={operacaoDate}
                                setOperacaoDate={handleOperacaoDateChange}
                                isToday={isOperacaoToday}
                                onResetToday={handleResetOperacaoToday}
                                checkinCode={checkinCode}
                                setCheckinCode={setCheckinCode}
                                isCheckingIn={isCheckingIn}
                                handleCheckin={handleCheckin}
                                handleCheckout={handleCheckout}
                                setDocToMoveDock={setDocToMoveDock}
                                setSelectedDockId={setSelectedDockId}
                                setAppointmentToLink={setAppointmentToLink}
                            />
                        </div>
                    )}

                    {currentTab === 'agenda' && (
                        <div className="h-full animate-in fade-in slide-in-from-bottom-2 duration-300">
                            <AgendaTab
                                appointments={appointments}
                                isLoading={isLoading}
                                filterDate={filterDate}
                                setFilterDate={handleFilterDateChange}
                                filterStatus={filterStatus}
                                setFilterStatus={handleFilterStatusChange}
                                filterType={filterType}
                                setFilterType={handleFilterTypeChange}
                                searchTerm={searchTerm}
                                setSearchTerm={setSearchTerm}
                                loadData={triggerReload}
                                handleCheckin={handleCheckin}
                                setAppointmentToLink={setAppointmentToLink}
                                onEditAppointment={handleEditAppointment}
                                setDocToCancel={setDocToCancel}
                                setDocToDelete={setDocToDelete}
                            />
                        </div>
                    )}
                </div>
            </Tabs>

            {/* MODAL NOVO/EDITAR AGENDAMENTO */}
            {canScheduleOrManageYard && (
                <NovoAgendamentoModal
                    open={isModalOpen}
                    onOpenChange={(open) => {
                        setIsModalOpen(open);
                        if (!open) setAppointmentToEdit(null);
                    }}
                    appointmentToEdit={appointmentToEdit}
                    onSuccess={triggerReload}
                />
            )}

            {/* MODAL VINCULAR ORDEM A AGENDAMENTO */}
            {canOperateYard && (
                <VincularAgendamentoModal
                    open={Boolean(appointmentToLink)}
                    onOpenChange={(open) => !open && setAppointmentToLink(null)}
                    appointment={appointmentToLink}
                    onSuccess={triggerReload}
                />
            )}

            {/* DIALOG: ENCOSTE NA DOCA */}
            {canOperateYard && (
                <Dialog open={!!docToMoveDock} onOpenChange={(open) => !open && setDocToMoveDock(null)}>
                    <DialogContent className="sm:max-w-xs bg-white">
                        <DialogHeader>
                            <DialogTitle className="text-sm font-bold flex items-center gap-1.5">
                                <MapPin className="h-4 w-4 text-blue-600" /> Encostar Veículo na Doca
                            </DialogTitle>
                        </DialogHeader>
                        <div className="py-2 space-y-2 text-xs">
                            <p>Selecione a doca para o veículo <strong className="font-mono">{docToMoveDock?.vehiclePlate}</strong>:</p>
                            <Select value={selectedDockId} onValueChange={setSelectedDockId}>
                                <SelectTrigger className="h-9 bg-white"><SelectValue placeholder="Selecione a doca..." /></SelectTrigger>
                                <SelectContent>
                                    {docks.map(d => (
                                        <SelectItem key={d.id} value={d.id}>{d.fullPath || d.name || d.code}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <DialogFooter>
                            <Button variant="outline" size="sm" onClick={() => setDocToMoveDock(null)}>Cancelar</Button>
                            <Button size="sm" onClick={handleConfirmMoveDock} className="bg-blue-600 hover:bg-blue-700 text-white font-bold">
                                Confirmar Encoste
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}

            {/* ALERTA: CANCELAR */}
            {canScheduleOrManageYard && (
                <AlertDialog open={!!docToCancel} onOpenChange={(open) => !open && setDocToCancel(null)}>
                    <AlertDialogContent className="bg-white">
                        <AlertDialogHeader>
                            <AlertDialogTitle className="flex items-center gap-2 text-amber-800">
                                <Ban className="h-5 w-5 text-amber-600" /> Cancelar Agendamento?
                            </AlertDialogTitle>
                            <AlertDialogDescription className="text-xs text-slate-600">
                                Deseja cancelar o agendamento <strong className="font-mono text-slate-900">{docToCancel?.reservationCode}</strong>?
                                O horário e a doca prevista serão liberados.
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel>Voltar</AlertDialogCancel>
                            <AlertDialogAction onClick={handleConfirmCancel} className="bg-amber-600 hover:bg-amber-700 text-white font-bold">
                                Confirmar Cancelamento
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            )}

            {/* ALERTA: EXCLUIR */}
            {canManageYard && (
                <AlertDialog open={!!docToDelete} onOpenChange={(open) => !open && setDocToDelete(null)}>
                    <AlertDialogContent className="bg-white">
                        <AlertDialogHeader>
                            <AlertDialogTitle className="flex items-center gap-2 text-rose-600">
                                <Trash2 className="h-5 w-5" /> Excluir Definitivamente?
                            </AlertDialogTitle>
                            <AlertDialogDescription className="text-xs text-slate-600">
                                Tem certeza que deseja remover o agendamento cancelado <strong className="font-mono text-slate-900">{docToDelete?.reservationCode}</strong>?
                                Esta ação removerá o registro do histórico permanentemente.
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel>Voltar</AlertDialogCancel>
                            <AlertDialogAction onClick={handleConfirmDelete} className="bg-rose-600 hover:bg-rose-700 text-white font-bold">
                                Confirmar Exclusão
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            )}
        </div>
    );
}