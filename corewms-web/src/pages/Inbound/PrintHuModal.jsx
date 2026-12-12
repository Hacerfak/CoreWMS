import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { customInstance } from '@/api/orval-mutator';
import { useHasPermission } from '@/hooks/useHasPermission';

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Printer } from 'lucide-react';
import { toast } from 'sonner';

export default function PrintHuModal({ open, onOpenChange, husToPrint = [] }) {
    const canPrintHus = useHasPermission([
        'inbound:receive',
        'printing:manage',
        'inbound:manage',
        'inventory:manage'
    ]);

    const { data: templatesData, isLoading: isLoadingTemplates } = useQuery({
        queryKey: ['/api/printing/templates'],
        queryFn: () => customInstance({ url: '/api/printing/templates', method: 'GET' }),
        enabled: Boolean(open && canPrintHus)
    });

    const { data: agentsData, isLoading: isLoadingAgents } = useQuery({
        queryKey: ['/api/printing/agents'],
        queryFn: () => customInstance({ url: '/api/printing/agents', method: 'GET' }),
        enabled: Boolean(open && canPrintHus)
    });

    const templates = useMemo(
        () => (Array.isArray(templatesData) ? templatesData : (templatesData?.items || [])),
        [templatesData]
    );

    const agents = useMemo(
        () => (Array.isArray(agentsData) ? agentsData : (agentsData?.items || [])),
        [agentsData]
    );

    const [selectedTemplateId, setSelectedTemplateId] = useState('');
    const [selectedPrinterKey, setSelectedPrinterKey] = useState('');
    const [isPending, setIsPending] = useState(false);

    // Filtra impressoras ativas dos agentes online
    const availablePrinters = useMemo(() => {
        const onlineAgents = agents.filter(a => a.isOnline && a.isActive !== false);
        return onlineAgents.flatMap(a => {
            const agentName = a.name || a.Name || '';
            const printers = Array.isArray(a.printers) ? a.printers : [];
            return printers
                .filter(p => p.isActive !== false)
                .map(p => {
                    const printerName = p.name || p.Name || '';
                    return {
                        ...p,
                        key: `${agentName}::${printerName}`,
                        printerName,
                        agentName
                    };
                });
        });
    }, [agents]);

    const effectiveTemplateId = selectedTemplateId || templates[0]?.id || '';
    const effectivePrinterObj =
        availablePrinters.find(p => p.key === selectedPrinterKey) ||
        availablePrinters[0] ||
        null;

    const handlePrint = async () => {
        if (!canPrintHus) return;

        if (!effectiveTemplateId || !effectivePrinterObj) {
            return toast.warning('Selecione o template e a impressora destino.');
        }

        const huIds = husToPrint
            .map(h => (typeof h === 'object' ? h.id : h))
            .filter(Boolean);

        if (huIds.length === 0) {
            return toast.warning('Nenhum ID de HU válido encontrado para impressão.');
        }

        setIsPending(true);
        try {
            await customInstance({
                url: '/api/print/handling-units',
                method: 'POST',
                data: {
                    handlingUnitIds: huIds,
                    templateId: effectiveTemplateId,
                    stationName: effectivePrinterObj.agentName,
                    printerName: effectivePrinterObj.printerName
                }
            });

            toast.success(`${huIds.length} etiqueta(s) enviada(s) para a impressora ${effectivePrinterObj.printerName}!`);
            onOpenChange(false);
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Erro ao solicitar impressão no servidor.');
        } finally {
            setIsPending(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={(v) => !isPending && onOpenChange(v)}>
            <DialogContent className="sm:max-w-md bg-white">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-slate-900">
                        <Printer className="text-blue-600" size={20} /> Impressão de Etiquetas HUs
                    </DialogTitle>
                    <DialogDescription className="text-slate-500 text-xs">
                        Imprimir {husToPrint.length} etiqueta(s) selecionada(s) via Agente de Impressão.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-2">
                    <div className="space-y-1">
                        <Label className="text-xs font-semibold">Modelo de Etiqueta (ZPL)</Label>
                        <Select
                            value={effectiveTemplateId}
                            onValueChange={setSelectedTemplateId}
                            disabled={!canPrintHus || isLoadingTemplates}
                        >
                            <SelectTrigger className="bg-slate-50 text-xs">
                                <SelectValue placeholder={isLoadingTemplates ? 'Carregando templates...' : 'Selecione o Template...'} />
                            </SelectTrigger>
                            <SelectContent>
                                {templates.map(t => (
                                    <SelectItem key={t.id} value={t.id}>
                                        {t.name} ({t.widthMm}x{t.heightMm}mm)
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-1">
                        <Label className="text-xs font-semibold">Impressora Térmica Conectada</Label>
                        <Select
                            value={effectivePrinterObj?.key || ''}
                            disabled={!canPrintHus || isLoadingAgents}
                            onValueChange={setSelectedPrinterKey}
                        >
                            <SelectTrigger className="bg-slate-50 text-xs">
                                <SelectValue placeholder={isLoadingAgents ? 'Buscando estações online...' : 'Selecione a impressora...'} />
                            </SelectTrigger>
                            <SelectContent>
                                {availablePrinters.length === 0 ? (
                                    <SelectItem value="none" disabled>Nenhuma impressora online no momento</SelectItem>
                                ) : (
                                    availablePrinters.map((p) => (
                                        <SelectItem key={p.key} value={p.key}>
                                            {p.printerName} ({p.agentName})
                                        </SelectItem>
                                    ))
                                )}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                <DialogFooter className="border-t border-slate-100 pt-4">
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
                        Cancelar
                    </Button>
                    {canPrintHus && (
                        <Button
                            onClick={handlePrint}
                            disabled={isPending || husToPrint.length === 0 || !effectivePrinterObj || !effectiveTemplateId}
                            className="bg-blue-600 hover:bg-blue-700 text-white"
                        >
                            {isPending ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                <><Printer className="w-4 h-4 mr-2" /> Disparar Impressão ({husToPrint.length})</>
                            )}
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}