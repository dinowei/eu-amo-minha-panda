# Dados nutricionais (TACO)

`taco.json` guarda a composição dos alimentos **por 100 g**: `nome, kcal, proteina, carbo, gordura, fibra, sodio (mg)`.
O arquivo vem **vazio** neste repositório. Enquanto estiver vazio, todo item é marcado como "estimado" (valores da IA).

## Fonte
**TACO — Tabela Brasileira de Composição de Alimentos, 4ª ed. revisada e ampliada**, NEPA-UNICAMP, Campinas, 2011.
Publicada pelo Núcleo de Estudos e Pesquisas em Alimentação da Unicamp (nepa.unicamp.br).

## Licença
Não consegui confirmar uma licença de redistribuição da TACO em formato de dados (só encontrei o PDF da NEPA).
Por isso os dados **não vêm no repositório**: baixe você mesmo a planilha oficial, confira os termos de uso
no site da NEPA/Unicamp e importe só para uso pessoal. Cite a fonte se for divulgar resultados.

## Como importar
1. Baixe a TACO (XLSX) no site da NEPA/Unicamp e exporte a aba de composição como CSV.
2. `npm run importar-taco -- caminho/taco.csv`
3. Reinicie o servidor. `GET /api/nutricao/status` mostra quantos alimentos foram carregados.

## Limites conhecidos
- A TACO **não tem açúcar**: o açúcar de itens da tabela vem da estimativa da IA e fica marcado como estimado.
- "Tr" (traço) e "NA" viram 0.
