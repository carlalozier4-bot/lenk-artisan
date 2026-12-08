import { describe, expect, it } from 'vitest';
import { guessTrade } from '@/lib/stock-guess';
import { STOCK_TRADES } from '@/lib/expense-validation';
describe('guessTrade', () => {
  it('reconnaît les corps de métier courants', () => {
    expect(guessTrade('Câble électrique 3G2.5')).toBe('Électricité');
    expect(guessTrade('Tube PVC évacuation')).toBe('Plomberie');
    expect(guessTrade('Vis inox 4x40')).toBe('Quincaillerie');
  });
  it('retombe sur Autre et reste dans la liste', () => {
    expect(guessTrade('zzz')).toBe('Autre');
    for (const d of ['Placo BA13', 'Peinture blanche', 'Madrier sapin']) expect((STOCK_TRADES as readonly string[]).includes(guessTrade(d))).toBe(true);
  });
});
