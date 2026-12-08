# bench/

Compara modelos de visão com as suas fotos de teste. As fotos **não vão para o git** (`bench/fotos/` e `bench/resultados/` estão no `.gitignore`).

1. Coloque as fotos em `bench/fotos/` (JPEG, PNG ou WebP, até 5 MB).
2. Crie `bench/fotos/pesos.json` com o peso real do prato, em gramas: `{ "almoco1.jpg": 420 }`.
3. `npm run bench` (usa `NUTRI_CHAIN_FOTO`) ou `npm run bench -- --modelos nvidia:nvidia/nemotron-nano-12b-v2-vl,outro:modelo`.
4. `npm run bench -- --log` resume o uso real: chamadas, sucesso e latência por modelo (`backend/logs/nutri.jsonl`).

O erro é a diferença entre a soma das gramas estimadas pelo modelo e o peso real do prato. Isto chama as APIs de verdade, com as suas chaves.
