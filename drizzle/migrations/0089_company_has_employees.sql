-- Appliquée via MCP (company_has_employees) : l'entreprise emploie-t-elle des salariés ? NULL = pas encore répondu (réponse obligatoire à l'inscription).
-- Une réponse « non » masque Paie, Pointages, Salariés et Équipe ; réversible dans Paramètres. Aucune donnée n'est supprimée.
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS has_employees boolean;
