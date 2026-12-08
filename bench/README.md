# bench/

Compara modelos de visão com as suas fotos de teste. As fotos **não vão para o git** (`bench/fotos/` e `bench/resultados/` estão no `.gitignore`).

1. Coloque as fotos em `bench/fotos/` (JPEG, PNG ou WebP, até 5 MB).
2. Crie `bench/fotos/pesos.json` com o peso real do prato, em gramas: `{ "almoco1.jpg": 420 }`.
3. `npm run bench` (usa `NUTRI_CHAIN_FOTO`) ou `npm run bench -- --modelos nvidia:nvidia/nemotron-nano-12b-v2-vl,outro:modelo`.
4. `npm run bench -- --log` resume o uso real: chamadas, sucesso e latência por modelo (`backend/logs/nutri.jsonl`).

O erro é a diferença entre a soma das gramas estimadas pelo modelo e o peso real do prato. Isto chama as APIs de verdade, com as suas chaves.

## Modo rótulo

Mede a **leitura da tabela nutricional**: o que o modelo leu x o que você conferiu na embalagem.

1. Fotos dos rótulos em `bench/rotulos/` (fora do git, como as de pratos).
2. `bench/rotulos/rotulos.json` com os valores reais — só os campos que quiser conferir:
   `{ "biscoito.jpg": { "porcao_g": 30, "por_porcao": { "kcal": 140, "proteina": 2, "carbo": 20, "gordura": 5 }, "por_100g": { "kcal": 467 } } }`
3. `npm run bench -- --rotulos` (ou `--rotulos --modelos prov:modelo,prov2:modelo2`).

Mostra, por modelo, a **taxa de JSON inválido** (resposta sem JSON, no modo errado ou fora do formato) e o **erro médio por campo**. Campos que o modelo não leu aparecem como "não leu". Resultados ficam em `bench/resultados/` (fora do git).
