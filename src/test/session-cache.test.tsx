import { act, cleanup, render, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider } from '@/components/app/SessionProvider';
const auth = vi.hoisted(() => ({ router: { invalidate: vi.fn() }, callback: undefined as undefined | ((event: string, session: { user: { id: string } } | null) => void) }));
vi.mock('@tanstack/react-router', () => ({ useRouter: () => auth.router }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: {
  getSession: vi.fn(async () => ({ data: { session: { user: { id: 'owner-a' } } } })),
  onAuthStateChange: vi.fn((callback) => { auth.callback = callback; return { data: { subscription: { unsubscribe: vi.fn() } } }; }),
} } }));
afterEach(cleanup);
describe('Isolation du cache par identité', () => {
  it('retire les données du premier compte avant le second compte', async () => {
    const client = new QueryClient();
    render(<QueryClientProvider client={client}><SessionProvider><span/></SessionProvider></QueryClientProvider>);
    await act(async () => {});
    client.setQueryData(['company'], { id: 'company-a' });
    client.setQueryData(['business', 'company-a', 'invoices'], [{ total_ht: 1000 }]);
    await act(async () => { auth.callback?.('SIGNED_IN', { user: { id: 'owner-b' } }); });
    await waitFor(() => expect(client.getQueryData(['company'])).toBeUndefined());
    expect(client.getQueryData(['business', 'company-a', 'invoices'])).toBeUndefined();
  });
  it('conserve le cache lors du renouvellement de la même identité puis le retire à la déconnexion', async () => {
    const client = new QueryClient();
    render(<QueryClientProvider client={client}><SessionProvider><span/></SessionProvider></QueryClientProvider>);
    await act(async () => {});
    client.setQueryData(['company'], { id: 'company-a' });
    await act(async () => { auth.callback?.('TOKEN_REFRESHED', { user: { id: 'owner-a' } }); });
    expect(client.getQueryData(['company'])).toEqual({ id: 'company-a' });
    await act(async () => { auth.callback?.('SIGNED_OUT', null); });
    expect(client.getQueryData(['company'])).toBeUndefined();
  });
});