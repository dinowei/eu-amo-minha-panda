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

## Robustez da IA (Fase 3)

- **Corrente de modelos** por env: `NUTRI_CHAIN_FOTO` e `NUTRI_CHAIN_TEXTO` (`provedor:modelo`, separados por vírgula). 25 s por chamada, 1 nova tentativa, depois o próximo; 3 falhas seguidas tiram o modelo por 30 min (em memória).
- **Validador** por código antes de responder: esquema estrito, gramas plausíveis, teto de calorias por item/refeição, item da tabela ou "estimado".
- **Fila offline** (IndexedDB): se a análise falhar, a foto redimensionada fica pendente neste aparelho e o app tenta de novo; o resultado só entra no diário depois de você confirmar.
- **Meus alimentos**: todo item confirmado vira atalho; a busca local vem antes da IA.
- **Log local** `backend/logs/nutri.jsonl` (modelo, latência, sucesso; sem foto). `npm run bench` compara modelos com as suas fotos (`bench/README.md`).
- `backend/data/taco.json` não é versionado: importe a TACO localmente (`npm run importar-taco`). No Render, sem esse arquivo os itens aparecem como "estimado".

### taco.json no Render (Secret Files)

O `taco.json` não está no git, então o Render não o recebe no deploy. Suba-o como Secret File:

1. Gere o arquivo no seu computador: `npm run importar-taco -- caminho/da/tabela.csv` (cria `backend/data/taco.json`).
2. No painel do Render: serviço `atlas` → **Environment** → **Secret Files** → **Add Secret File**.
3. Em **Filename** digite `taco.json`; em **Contents** cole o conteúdo inteiro do arquivo; salve. O Render monta o arquivo em `/etc/secrets/taco.json`.
4. Faça um novo deploy (o painel oferece ao salvar). O app procura a tabela nesta ordem: `TACO_FILE` (variável de ambiente), `backend/data/taco.json`, `/etc/secrets/taco.json`. Não precisa configurar mais nada.
5. Confira em `GET /api/nutricao/status` (logado): o campo `taco` mostra quantos alimentos foram carregados; `0` significa que o arquivo não foi encontrado ou está vazio.

Confira no painel do Render o limite de tamanho por Secret File; a TACO convertida costuma ter algumas centenas de KB.

## Foto + observação e rótulo nutricional

No Diário, depois de escolher a foto aparece a caixa de observação (opcional) e o botão **Analisar**; o texto vai junto na mesma análise. A IA decide o modo:

- **prato**: o texto entra como correção/contexto ("só comi metade", "arroz integral").
- **rótulo**: a IA só **lê** a tabela e interpreta o texto como `{tipo: unidades|gramas|porcoes|embalagem, valor}`. As contas são do código (`shared/rotulo.js`, o mesmo no servidor e na tela): unidades → gramas pela medida caseira, porções, embalagem inteira (porção × porções por embalagem), frações ("metade", "1/3") e a proporção dos nutrientes. Sem texto, assume 1 porção e avisa.
- **Travas**: calorias contra 4P+4C+9G (tolerância 15%) e coerência entre "por porção" e "por 100 g" viram avisos na tela de confirmação, com a tabela editável. Se faltar a medida caseira ou as porções por embalagem para a quantidade pedida, a tela pergunta o dado em vez de chutar.
- Ao confirmar, o produto vira atalho em "Meus alimentos" (nome editável, porção, medida caseira e valores por 100 g). Depois, "comi 4 <nome do atalho>" resolve local, sem IA. Itens de rótulo têm fonte "rótulo".

## ATLAS v4 (blocos A–H)

- **Hoje** (aba inicial): calorias e proteína que faltam, água (+250/+500 ml), peso e treino do dia. O Plano de 12 semanas ficou no ☰ (atalho `8`).
- **+ Registrar** no Diário: prato por foto, rótulo (com "comi 4"), texto, Meus alimentos, refeições salvas (combos) e **repetir refeição**. Confirmação mostra o impacto no dia. Nada entra no diário sem confirmação.
- **Objetivos e metas** (Perfil): perder, ganhar, recomposição, competição, foco muscular e manutenção; metas manuais com avisos; histórico por dia; recálculo só **sugerido** (≥ 2 % de variação de peso). Nunca sugere desidratação, corte de água ou déficit extremo.
- **Treino adaptativo**: sugestão de modelo (objetivo, dias/semana, nível), **dupla progressão** (sugestão editável de carga e repetições), mapa muscular Frente/Costas (últimos 7 dias), resumo com troféu e comparação com o último treino igual, **calendário do mês** no Painel (dentro/fora da meta, treino feito/planejado, resumo do dia ao tocar).
- **PWA**: instalável (manifest + ícones em `frontend/icons/`, regenerados com `node scripts/gerar-icones.js`). O service worker (`frontend/sw.js`) guarda **só arquivos estáticos** e **nunca toca em `/api`**; CSP continua estrita (`manifest-src 'self'; worker-src 'self'`). Precisa de https (Render) ou localhost.
- **Pergunte ao ATLAS** (aba Hoje): perguntas numéricas ("quantas calorias faltam?") são respondidas por **código**; as demais vão à IA (mesma corrente `NUTRI_CHAIN_TEXTO` e mesmo disjuntor) só com um **resumo numérico agregado** (sem fotos, nomes ou texto do diário). Perguntas médicas/de prescrição recebem resposta fixa, sem IA, e respostas da IA que soem como diagnóstico ou prescrição são descartadas.
- **Bench de rótulo**: `npm run bench -- --rotulos` (veja `bench/README.md`): erro por campo e taxa de JSON inválido por modelo, com os seus rótulos em `bench/rotulos/` (fora do git).

Estado: continua em `localStorage` (`atlas_v3`), com migração sem perda; backup e importação incluem os campos novos.

## Corpo: músculos 3D, ficha e medidas

Abra pelo ☰ → **Corpo** (atalho `9`) ou pelo botão no mapa muscular do Treino. Três abas: **3D**, **Mapa 2D** e **Medidas**.

- **Ficha do músculo** (toque num hotspot 3D ou no mapa 2D): onde fica, função, exercícios do **seu objetivo** (abas Força / Hipertrofia / Resistência), dicas, séries na semana, última vez, recordes e a medida ligada. Botões **+ Treino de hoje** e **+ Modelo**. Catálogo em `shared/musculos.js` (22 músculos; cada exercício só aparece em músculo onde é **principal**; testado).
- **Medidas com fita** (braço relaxado/contraído, antebraço, peito, cintura, quadril, coxa, panturrilha): uma por dia, repetir no mesmo dia substitui com aviso. São entradas do diário (`unidade cm`), então aparecem também no **Painel** com gráfico. Lógica em `shared/medidas.js`.
- **Modelo 3D (GLB)**: fica **fora do git** e só sai por `GET /api/modelo3d` (exige login). Onde colocar: `backend/data/modelo3d.glb`, ou a variável `MODELO_3D_FILE`, ou Secret File `modelo3d.glb` no Render (confira o limite de tamanho dos Secret Files antes). Sem modelo, a aba mostra o mapa 2D e as instruções.
  1. Exporte o corpo do Tripo em **GLB**.
  2. `npm run otimizar-modelo -- caminho/modelo.glb` (meshopt + texturas WebP 1024 px; mostra antes/depois; salva em `backend/data/modelo3d.glb`). Opções: `--saida`, `--textura 512`. Usa o `gltf-transform` via `npx` (baixa na 1ª vez; não vira dependência do app). **Use meshopt, não Draco** (o decodificador Draco do visualizador vem de CDN, que a CSP bloqueia).
  3. Sem modelo à mão: `npm run glb-teste` gera um boneco de caixas só para testar.
- **Pontos (hotspots)**: **Editar pontos** → escolha o músculo → toque no corpo. Ficam salvos neste aparelho (no backup também). **Copiar pontos (JSON)** gera o conteúdo para colar em `frontend/config/hotspots.json` (padrão para outros aparelhos). A cor do ponto segue o volume semanal (mesma escala do mapa 2D).
- **Visualizador**: `<model-viewer>` 4.4.0 local em `frontend/vendor/` (licença Apache-2.0 ao lado), sem CDN. A CSP ganhou só `'wasm-unsafe-eval'` (decodificador meshopt, WebAssembly; não libera `eval` de JS) e o **hash** do único `<style>` que o visualizador injeta (sem `unsafe-inline`). Ao atualizar o `model-viewer`, o hash pode mudar: o teste `tests/modelo3d-rota.test.js` avisa; recalcule lendo o `<style>` do shadow DOM (SHA-256 em base64) e troque na CSP (`index.html` e `backend/middleware/security.js`).
