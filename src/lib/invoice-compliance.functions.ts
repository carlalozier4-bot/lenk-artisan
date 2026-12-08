import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
export const saveInvoiceCompliance=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>z.object({companyId:z.string().uuid(),id:z.string().uuid(),clientId:z.string().uuid().nullable(),orderReference:z.string().max(200),chorusService:z.string().max(200),taxMention:z.string().max(1000),dueDate:z.string().nullable()}).parse(input)).handler(async({data,context})=>{
 const result=await context.supabase.from('invoices').update({client_id:data.clientId,order_reference:data.orderReference,chorus_service:data.chorusService,tax_mention:data.taxMention,due_date:data.dueDate}).eq('company_id',data.companyId).eq('id',data.id).select().single();if(result.error)throw new Error(result.error.message);return result.data;
});