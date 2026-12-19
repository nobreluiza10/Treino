# Treino

App pessoal de acompanhamento de musculação: ciclo de 3 semanas (S1 pesada, S2 moderada, S3 leve), registro de séries por toque ou por voz, cardio, ciclo menstrual, relatórios semanal e mensal e metas do ano.

## Instalar no iPhone

1. Abra o endereço do app no **Safari**.
2. Toque em **Compartilhar** → **Adicionar à Tela de Início**.
3. Abra sempre pelo ícone da Tela de Início.

Os dados ficam só no celular (nada vai para este repositório). Faça a cópia de segurança semanal pelo próprio app (Mais → Exportar e backup).

## Desenvolvimento

```bash
npm install
npm run dev        # servidor local
npm test           # testes da lógica
npm run typecheck  # verificação de tipos
npm run build      # versão de produção em dist/
```

A cada envio para a branch `main`, o GitHub Actions testa, monta e publica no GitHub Pages (`.github/workflows/publicar.yml`).
