import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CompanyForm } from '@/components/app/CompanyForm';
import type { Company } from '@/types/btp';
vi.mock('@tanstack/react-start', () => ({ useServerFn: () => vi.fn() }));
vi.mock('@/lib/btp.functions', () => ({ saveCompany: vi.fn(), lockCompanyProfile: vi.fn() }));
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
afterEach(cleanup);
function mount(company: Company | null = null) {
  render(<QueryClientProvider client={new QueryClient()}><CompanyForm company={company}/></QueryClientProvider>);
  fireEvent.click(screen.getByRole('button', { name: /3\. Fiscalité/ }));
}
describe('Taux URSSAF explicitement choisi', () => {
  it('ne suppose pas un taux pour une nouvelle entreprise', () => {
    mount(); expect(screen.getByLabelText('Taux URSSAF combiné (%)')).toHaveValue(null);
  });
  it('préserve le taux enregistré avec ACRE', () => {
    mount({ urssaf_rate: 12.7, acre: true } as Company);
    expect(screen.getByLabelText('Taux URSSAF combiné (%)')).toHaveValue(12.7);
  });
});
describe('Paramètres légaux', () => {
  it('affiche les valeurs légales par défaut du Sheet', () => {
    render(<QueryClientProvider client={new QueryClient()}><CompanyForm company={null}/></QueryClientProvider>);
    fireEvent.click(screen.getByRole('button', { name: /4\. Facturation/ }));
    expect(screen.queryByLabelText('Retenue de garantie (%)')).toBeNull(); // pas de retenue de garantie en immobilier
    expect(screen.getByLabelText('Délai de règlement (jours)')).toHaveValue(30);
    expect(screen.getByLabelText('Indemnité forfaitaire de recouvrement (€)')).toHaveValue(40);
    expect(screen.getByLabelText('Mention légale franchise en base')).toHaveValue('TVA non applicable, art. 293 B du CGI');
  });
});
