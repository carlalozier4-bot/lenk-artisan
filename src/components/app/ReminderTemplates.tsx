import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { defaultReminderTemplates, reminderOffsets } from '@/lib/follow-up';
import { saveReminderTemplates } from '@/lib/follow-up.functions';
import type { Company } from '@/types/btp';
import { Panel } from './ui';
export function ReminderTemplates({company}:{company:Company}) {
 const stored=company.reminder_templates;
 const initial=(key:string)=>stored && typeof stored==='object' && !Array.isArray(stored) && typeof stored[key]==='string' ? String(stored[key]) : defaultReminderTemplates[key] ?? '';
 const [templates,setTemplates]=useState({'-3':initial('-3'),'0':initial('0'),'7':initial('7'),'15':initial('15'),'30':initial('30'),'45':initial('45'),'60':initial('60')});
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const save=useServerFn(saveReminderTemplates),qc=useQueryClient();
 return <Panel title="Modèles de relance"><div className="space-y-4 p-4"><Tabs defaultValue="-3"><TabsList>{reminderOffsets.map(offset=><TabsTrigger key={offset} value={String(offset)}>{offset===0?'Jour J':`J${offset>0?'+':''}${offset}`}</TabsTrigger>)}</TabsList>{reminderOffsets.map(offset=>{const key=String(offset) as keyof typeof templates;return <TabsContent key={key} value={key}><Label htmlFor={`template-${key}`}>Message {offset===0?'Jour J':`J${offset>0?'+':''}${offset}`}</Label><Textarea id={`template-${key}`} rows={10} value={templates[key]} onChange={e=>setTemplates({...templates,[key]:e.target.value})}/></TabsContent>;})}</Tabs><div className="flex flex-wrap gap-2">{['client','facture','chantier','echeance','montant','entreprise','contact'].map(key=><code key={key} className="text-xs text-muted-foreground">{`{${key}}`}</code>)}</div><Button disabled={busy} onClick={async()=>{setBusy(true);setMessage('');try{await save({data:{companyId:company.id,templates}});await qc.invalidateQueries({queryKey:['company']});setMessage('Modèles enregistrés');}catch(e){setMessage(e instanceof Error?e.message:'Enregistrement impossible');}finally{setBusy(false);}}}><Save/>Enregistrer les modèles</Button>{message&&<p role="status">{message}</p>}</div></Panel>;
}