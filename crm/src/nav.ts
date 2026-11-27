import { createContext, useContext } from 'react';

export type Page = 'funil' | 'contatos' | 'tarefas' | 'relatorios' | 'config';

export interface Nav {
  page: Page;
  go: (p: Page) => void;
  /** abre o card de um negócio existente */
  openDeal: (id: string) => void;
  /** abre o formulário de novo negócio */
  newDeal: (opts?: { pipelineId?: string; stageId?: string; contactId?: string }) => void;
  openContact: (id: string | 'novo') => void;
}

export const NavContext = createContext<Nav | null>(null);

export function useNav(): Nav {
  const n = useContext(NavContext);
  if (!n) throw new Error('NavContext ausente');
  return n;
}
