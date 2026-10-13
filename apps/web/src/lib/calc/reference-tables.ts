export const TABLE_EDITION = 'official-snapshot-2026-10-13';
export const PASEP_SOURCE = 'https://www.gov.br/tesouronacional/pt-br/viii-2-historico-de-valorizacao-das-contas-dos-participantes.pdf/@@display-file/file';
// Columns are monetary update, annual interest, RLA and RAC, in percent.
const pasepRows = [
  ['37.78','3','5.24','0'], ['30.92','3','0','0'], ['39.38','3','8.33','0'], ['55.25','3','5.65','0'], ['68.28','3','8.48307','0'], ['89.93','3','8.5','0'], ['125.50','3','8.5','0'], ['187.32','3','3.93','0'], ['246.281','3','3.168','0'], ['125.957','3','0','0'], ['237.432','3','3.168','0'], ['371.467','3','3.168','0'], ['555.485','3','3.168','0'], ['3293.690','3','3.168','0'], ['296.825','3','2.852','0'], ['893.426','3','3.168','0'], ['1480.132','3','3.168','0'], ['5142.987','3','3.168','0'], ['27.576','3','3.168','0'], ['13.088','3','3','3.887'], ['6.110','3','3','7.197'], ['4.093','3','3','2.002'], ['6.379','3','3','2.617'], ['6.021','3','3','2.267'], ['3.419','3','3','3.927'], ['3.538','3','3','0.901'], ['4.478','3','3','1.731'], ['4.419','3','0','1.606'], ['3.538','3','3','0'], ['2.982','3','3','1.911'], ['0.789','3','3','3.877'], ['0.236','3','3','4.427'], ['0.236','3','3','4.227'], ['0','3','3','3.364'], ['0','3','3','2.411'], ['0','3','3','1.207'], ['0','3','2.25','1.300'], ['0','3','2','2.400'], ['0','3','2.375','1.930'], ['1.061','3','3','1.400'], ['1.297','3','3','1.400'], ['0.790','3','3','2'], ['0.667','3','0.60','0.600'], ['0','2.747','2.217','1.200'],
];
export const PASEP_RATES = pasepRows.map(([update, interest, rla, rac], i) => ({ exercise: 1976 + i, update, interest, rla, rac, source: PASEP_SOURCE, edition: TABLE_EDITION }));
export const INSS_SOURCE = 'https://www.gov.br/inss/pt-br/direitos-e-deveres/inscricao-e-contribuicao/tabela-de-contribuicao-mensal';
export const CONTRIBUTION_TABLES = [
  { from: '2021-01', until: '2021-12', limits: [110000, 220348, 330522, 643357], source: `${INSS_SOURCE}/tabela-de-contribuicao-historico` },
  { from: '2022-01', until: '2022-12', limits: [121200, 242735, 364103, 708722], source: 'https://www.gov.br/esocial/pt-br/noticias/liberado-o-envio-de-eventos-de-folha-para-o-esocial-apos-publicacao-de-portaria-que-reajusta-valores-previdenciarios-em-2022' },
  { from: '2023-01', until: '2023-04', limits: [130200, 257129, 385694, 750729], source: 'https://www.gov.br/inss/pt-br/noticias/noticias-ministerio-da-previdencia/beneficios-com-valor-acima-do-salario-minimo-sao-reajustados-em-5-93/' },
  { from: '2023-05', until: '2023-12', limits: [132000, 257129, 385694, 750729], source: 'https://www.gov.br/previdencia/pt-br/noticias/2023/maio/piso-previdenciario-sera-de-r-1-320-a-partir-deste-mes' },
  { from: '2024-01', until: '2024-12', limits: [141200, 266668, 400003, 778602], source: 'https://www.gov.br/esocial/pt-br/noticias/liberado-o-envio-de-eventos-de-folha-para-o-esocial-apos-publicacao-de-portaria-que-reajusta-valores-previdenciarios-em-2024/' },
  { from: '2025-01', until: '2025-12', limits: [151800, 279388, 419083, 815741], source: 'https://www.in.gov.br/web/dou/-/portaria-interministerial-mps/mf-n-6-de-10-de-janeiro-de-2025-606526848' },
  { from: '2026-01', until: '2026-12', limits: [162100, 290284, 435427, 847555], source: INSS_SOURCE },
].map(table => ({ ...table, percentages: ['7.5', '9', '12', '14'], edition: TABLE_EDITION }));
export const PENAL_RULES = {
  'lep-1984': { fractions: ['1/6'], source: 'https://www.planalto.gov.br/ccivil_03/leis/l7210compilado.htm' },
  'lei-13769-2018': { fractions: ['1/8'], source: 'https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13769.htm' },
  'lei-11464-2007': { fractions: ['2/5', '3/5'], source: 'https://www.planalto.gov.br/ccivil_03/_ato2007-2010/2007/lei/l11464.htm' },
  'lei-13964-2019': { fractions: ['4/25', '1/5', '1/4', '3/10', '2/5', '1/2', '3/5', '7/10', '1/8'], source: 'https://www.planalto.gov.br/ccivil_03/_ato2019-2022/2019/lei/l13964.htm' },
  'lei-14994-2024': { fractions: ['11/20'], source: 'https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2024/lei/l14994.htm' },
  'lei-15358-2026': { fractions: ['7/10', '3/4', '4/5', '17/20'], source: 'https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/lei/l15358.htm' },
  'lei-15402-2026': { fractions: ['1/6', '1/5', '1/4', '3/10', '7/10', '3/4', '4/5', '17/20', '1/8'], source: 'https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/lei/l15402.htm' },
  'judicial-title': { fractions: [], source: 'https://www.planalto.gov.br/ccivil_03/leis/l7210compilado.htm' },
};
