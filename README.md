# ATLAS — diário pessoal de evolução

App de uso pessoal: treino, diário alimentar com IA, metas e acompanhamento. Um servidor Node mínimo serve o
site, faz o proxy da IA e protege tudo com **uma senha**. Os dados ficam no `localStorage` do navegador
(chave `atlas_v3`; dados antigos de `atlas_evolucao_v2` migram sozinhos, sem perda).

## Rodar

```powershell
npm install
node -e "require('fs').copyFileSync('.env.example', '.env')"
npm run hash-senha
```

1. `npm run hash-senha` pede a senha (sem mostrar na tela) e imprime uma linha `ATLAS_PASSWORD_HASH=...`. Cole no `.env`.
2. Gere o `JWT_SECRET` e cole no `.env`:
   ```powershell
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```
3. (Opcional) `NVIDIA_API_KEY` para a análise de refeições por IA. Sem ela o app funciona, só a IA fica desligada.
4. `npm start`. O terminal mostra o endereço do computador e o do celular (mesmo Wi-Fi).

### O que preencher no `.env`

| Variável | O que é |
|---|---|
| `ATLAS_PASSWORD_HASH` | hash bcrypt da sua senha (`npm run hash-senha`) |
| `JWT_SECRET` | 32+ caracteres aleatórios (comando acima) |
| `NVIDIA_API_KEY` | chave de build.nvidia.com (opcional) |
| `NVIDIA_MODEL` | padrão `nvidia/nemotron-nano-12b-v2-vl` |
| `PORT` | padrão `3000` |

O servidor **não sobe** se o hash ou o segredo estiverem ausentes ou fracos. O `.env` não vai para o git.

## O que o app tem

- **Plano**: ciclo ATLAS de 12 semanas (agenda, missões, testes).
- **Diário**: foto ou texto → a IA identifica os itens → você confirma e ajusta as gramas → soma no dia contra as metas.
- **Treino**: biblioteca (ABC, Push/Pull/Legs, Upper/Lower, Full Body, Perna, Braço) editável, mais o ciclo ATLAS;
  modo em andamento com cronômetro, descanso, série a série, 1RM e recordes.
- **Painel**: peso ao longo do tempo, calorias por dia vs meta, aderência da semana e projeção da meta.
- **Perfil**: calcula calorias e macros (Mifflin-St Jeor) com ritmo seguro; recusa prazos que passem do limite.

## Segurança

- Senha única com bcrypt; sessão JWT HS256 de 12 h em cookie `httpOnly` + `SameSite=Strict`.
- Limite de tentativas, espera crescente e bloqueio de 15 min após 10 falhas; checagem de origem nos POST.
- Tudo (site e API) exige login; só a tela de login é pública. CSP restritiva, sem estilo/script inline.
- A chave da NVIDIA fica só no servidor. Fotos não são gravadas: seguem direto para a IA e são descartadas.
- Backup/importação com JSON de tamanho limitado e proteção contra poluição de protótipo e injeção de fórmula no CSV.

## Tabela de alimentos (TACO)

A IA só **identifica** o que há no prato; os números vêm da tabela TACO quando o alimento é encontrado.
O `backend/data/taco.json` vem vazio (sem licença de redistribuição confirmada): veja `backend/data/README.md`
para importar a sua cópia com `npm run importar-taco -- arquivo.csv`. Sem a tabela, os itens aparecem como "estimado".

## Testes

```powershell
npm test
```

## Deploy (Render)

`render.yaml` está pronto, mas **nada é criado** até você importá-lo no painel do Render. Lá, preencha
`ATLAS_PASSWORD_HASH` e `NVIDIA_API_KEY`; o `JWT_SECRET` é gerado. O Render serve em HTTPS, então o cookie
passa a ser `Secure`. Atenção: os dados ficam no navegador de cada aparelho, não no servidor.

## Aviso

As metas são estimativas de uso geral e não substituem nutricionista nem médico.
