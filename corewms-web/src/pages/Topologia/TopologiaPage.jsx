import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Layers, BarChart3 } from 'lucide-react';
import { useHasPermission } from '@/hooks/useHasPermission';
import StorageTypesTab from './StorageTypesTab';
import LayoutFisicoTab from './LayoutFisicoTab';
import OcupacaoEstimativaTab from './OcupacaoEstimativaTab';

export default function TopologiaPage() {
    const canViewTopology = useHasPermission(['topology:view', 'topology:manage']);

    if (!canViewTopology) {
        return null;
    }

    return (
        <div className="flex flex-col h-full space-y-6">
            <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">Topologia do Armazém</h1>
                <p className="text-sm text-slate-500 mt-1">Mapeie a infraestrutura física (Blocados, Porta-Pallets) e crie os endereços do WMS.</p>
            </div>

            <Tabs defaultValue="layout" className="flex-1 flex flex-col min-h-0">
                <div className="bg-white border border-slate-200/60 rounded-xl p-1 w-fit shadow-sm">
                    <TabsList className="bg-transparent h-10 gap-1">
                        <TabsTrigger value="layout" className="data-[state=active]:bg-slate-100 data-[state=active]:text-slate-900 data-[state=active]:shadow-none px-4">
                            Layout Físico
                        </TabsTrigger>
                        <TabsTrigger value="tipos" className="data-[state=active]:bg-slate-100 data-[state=active]:text-slate-900 data-[state=active]:shadow-none px-4">
                            <Layers className="w-4 h-4 mr-2" /> Regras de Armazenamento
                        </TabsTrigger>
                        <TabsTrigger value="ocupacao" className="data-[state=active]:bg-slate-100 data-[state=active]:text-slate-900 data-[state=active]:shadow-none px-4">
                            <BarChart3 className="w-4 h-4 mr-2" /> Ocupação e Estimativa
                        </TabsTrigger>
                    </TabsList>
                </div>

                <TabsContent value="layout" className="flex-1 mt-4 overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-300">
                    <LayoutFisicoTab />
                </TabsContent>

                <TabsContent value="tipos" className="flex-1 mt-4 overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-300">
                    <StorageTypesTab />
                </TabsContent>

                <TabsContent value="ocupacao" className="flex-1 mt-4 overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-300">
                    <OcupacaoEstimativaTab />
                </TabsContent>
            </Tabs>
        </div>
    );
}