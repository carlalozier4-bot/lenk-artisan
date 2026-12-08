import { describe,it,expect } from 'vitest';
import { hashPortalToken,portalTokenSchema,paymentUrlSchema } from '@/lib/client-portal';
import { audioSchema,reportSchema,reportNotes } from '@/lib/site-report';
describe('Portail et dictée',()=>{
 it('refuse un code court et impose un secret de 256 bits',()=>{expect(portalTokenSchema.safeParse('123456').success).toBe(false);expect(portalTokenSchema.safeParse('a'.repeat(64)).success).toBe(true);});
 it('stocke un hash distinct du secret',async()=>{const hash=await hashPortalToken('a'.repeat(64));expect(hash).toHaveLength(64);expect(hash).not.toBe('a'.repeat(64));});
 it('refuse les paiements non HTTPS et les identifiants dans le lien',()=>{expect(paymentUrlSchema.safeParse('http://bank.example/pay').success).toBe(false);expect(paymentUrlSchema.safeParse('https://user:pass@bank.example/pay').success).toBe(false);expect(paymentUrlSchema.safeParse('https://bank.example/pay').success).toBe(true);});
 it('préserve les quatre rubriques du rapport',()=>{const r=reportSchema.parse({weather:'Pluie',progress:'Mur posé',incidents:'Fuite',materials:'20 blocs'});expect(reportNotes(r)).toBe('Météo : Pluie\nAvancement : Mur posé\nIncidents : Fuite\nMatériaux utilisés : 20 blocs');});
 it('refuse un audio trop volumineux ou un format étranger',()=>{const v={companyId:'11111111-1111-1111-1111-111111111111',projectId:'22222222-2222-2222-2222-222222222222',audio:'YQ==',mime:'audio/webm'};expect(audioSchema.safeParse(v).success).toBe(true);expect(audioSchema.safeParse({...v,mime:'text/html'}).success).toBe(false);expect(audioSchema.safeParse({...v,audio:'a'.repeat(12000001)}).success).toBe(false);});
});