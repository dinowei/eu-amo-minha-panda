(() => {
'use strict';
const KEY = 'atlas_v3', V2_KEY = 'atlas_evolucao_v2', OLD_KEY = 'atlas_evolucao_v1';
const AREAS = ['Força','Cardiorrespiratório','Trilha / outdoor','Mobilidade','Corpo','Natação (opcional)','Outro'];
const KNOWN_UNITS = ['kg','reps','min','km','m','cm','s','bpm','nível','%'];
const SUGGEST = {'Peso corporal':['Corpo','kg'],'Cintura':['Corpo','cm'],'Leg press':['Força','kg'],'Supino máquina':['Força','kg'],
  'Remada sentada':['Força','kg'],'Puxada frontal':['Força','kg'],'Elevação pélvica':['Força','kg'],'Cadeira flexora':['Força','kg'],
  'Cadeira extensora':['Força','kg'],'Desenvolvimento de ombros':['Força','kg'],'Agachamento':['Força','kg'],'Barra simples':['Força','kg'],
  'Caminhada':['Cardiorrespiratório','min'],'Corrida':['Cardiorrespiratório','km'],'FC de repouso':['Cardiorrespiratório','bpm'],
  'Trilha':['Trilha / outdoor','km'],'Prancha':['Mobilidade','s'],'Equilíbrio em uma perna':['Mobilidade','s'],'Alcance sentado':['Mobilidade','cm'],
  'Natação':['Natação (opcional)','m']};
const DAY = 86400000;
const DEFAULT_DIR = {'teste 2,4 km||min':'down','circuito atlas||min':'down','fc de repouso||bpm':'down','cintura||cm':'down'};
const $ = id => document.getElementById(id);
const SEC = window.AtlasSecurity;

/* ---------- utilidades ---------- */
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const fmt = v => nf.format(Number(v));
const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset()*60000).toISOString().slice(0,10); };
const ts = iso => { const [y,m,d] = iso.split('-').map(Number); return Date.UTC(y,m-1,d); };
const fmtDate = iso => { if(!iso) return '—'; const [y,m,d]=iso.split('-'); return `${d}/${m}/${y}`; };
const fmtShort = iso => { const [y,m,d]=iso.split('-'); return `${d}/${m}/${y.slice(2)}`; };
const daysAgo = iso => Math.round((ts(todayISO()) - ts(iso))/DAY);
const agoText = n => n<=0 ? 'hoje' : n===1 ? 'ontem' : n<30 ? `há ${n} dias` : n<60 ? 'há 1 mês' : n<365 ? `há ${Math.floor(n/30)} meses` : `há ${(n/365).toFixed(1).replace('.',',')} anos`;
const monthName = ym => { const [y,m]=ym.split('-').map(Number); const s=new Date(y,m-1,1).toLocaleDateString('pt-BR',{month:'long',year:'numeric'}); return s.charAt(0).toUpperCase()+s.slice(1); };
const norm = s => s.trim().replace(/\s+/g,' ');
const keyOf = (name, unit) => `${norm(name).toLocaleLowerCase('pt-BR')}||${unit}`;
const unitLabel = u => u==='reps' ? 'rep.' : u;
const sign = n => n>0 ? '+' : n<0 ? '−' : '';
const absFmt = n => fmt(Math.abs(n));

/* ---------- estado ---------- */
let state = { entries:[], metrics:{}, deleted:[], lastBackup:null, perfil:null, refeicoes:[], alimentos:[], combos:[], agua:{}, metasHist:[], modelos:{}, treinos:[], ativo:null, hotspots:{} };
let localOK = true;

function sanitizeEntry(e){
  if(!e || typeof e!=='object') return null;
  const name = norm(String(e.name||'')); const value = Number(e.value);
  const date = String(e.date||''); const unit = String(e.unit||'').trim();
  if(!name || !Number.isFinite(value) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !unit) return null;
  const created = Number(e.createdAt)||Date.now();
  return { id:String(e.id||uid()), date, name:name.slice(0,60), unit:unit.slice(0,18), value,
    category: AREAS.includes(e.category) ? e.category : (e.category==='Natação' ? 'Natação (opcional)' : 'Outro'),
    sets: e.sets ? Number(e.sets)||'' : '', reps: e.reps ? Number(e.reps)||'' : '', notes:String(e.notes||'').slice(0,500),
    createdAt: created, updatedAt: Number(e.updatedAt)||created };
}
function loadLocal(){
  try{
    const raw = localStorage.getItem(KEY);
    if(raw){ const s = SEC.safeParse(raw, 20*1024*1024); return normalizeState(s); }
    // migração automática: v2 (ou v1) -> v3. As chaves antigas ficam intactas como cópia de segurança.
    const v2 = localStorage.getItem(V2_KEY);
    if(v2){ const m = normalizeState(SEC.safeParse(v2, 20*1024*1024)); try{ localStorage.setItem(KEY, JSON.stringify(m)); }catch{} return m; }
    const old = SEC.safeParse(localStorage.getItem(OLD_KEY)||'[]', 20*1024*1024);
    if(Array.isArray(old) && old.length){ const m = normalizeState({entries:old}); try{ localStorage.setItem(KEY, JSON.stringify(m)); }catch{} return m; }
  }catch{ localOK = false; }
  return normalizeState({});
}
function normalizeState(s){
  return { entries:(Array.isArray(s.entries)?s.entries:[]).map(sanitizeEntry).filter(Boolean),
    metrics:SEC.sanitizeMetrics(s.metrics),
    deleted:Array.isArray(s.deleted) ? s.deleted.slice(-2000) : [], lastBackup:s.lastBackup||null,
    program:SEC.sanitizeProgram(s.program),
    done:SEC.sanitizeDone(s.done),
    perfil:SEC.sanitizePerfil(s.perfil),
    refeicoes:SEC.sanitizeRefeicoes(s.refeicoes),
    alimentos:SEC.sanitizeAlimentos(s.alimentos),
    combos:SEC.sanitizeCombos(s.combos),
    metasHist:SEC.sanitizeMetasHist(s.metasHist),
    agua:SEC.sanitizeAgua(s.agua),
    modelos:SEC.sanitizeModelos(s.modelos),
    treinos:SEC.sanitizeTreinos(s.treinos),
    ativo:SEC.sanitizeAtivo(s.ativo),
    hotspots:window.AtlasHotspots.sanitizar(s.hotspots, window.AtlasMusculos.MUSCULOS.map(m=>m.id)) };
}
function saveLocal(){ try{ localStorage.setItem(KEY, JSON.stringify(state)); localOK = true; }catch{ localOK = false; } }
function commit(){ saveLocal(); render(); }

function setPill(mode){
  const p = $('syncPill'); p.className = 'pill';
  p.textContent = mode==='nostore' ? '⚠︎ Armazenamento indisponível' : '● Salvo neste aparelho';
  if(mode==='nostore') p.classList.add('warn');
  $('storageText').innerHTML = 'Seus dados ficam <b>no navegador deste aparelho</b>. Limpar os dados do navegador apaga tudo — baixe um backup periodicamente. Para levar o diário a outro celular ou computador, baixe o backup aqui e use <b>Importar</b> lá.';
}

/* ---------- cálculos ---------- */
function metaOf(k, sample){
  const m = state.metrics[k] || {};
  const dir = m.direction || DEFAULT_DIR[k] || (sample && sample.category==='Corpo' ? 'neutral' : 'up');
  return { direction:dir, goal: (m.goal===0||m.goal) ? Number(m.goal) : null };
}
function setMeta(k, patch){ state.metrics[k] = {...(state.metrics[k]||{}), ...patch, updatedAt:Date.now()}; commit([]); }
function groups(){
  const map = new Map();
  for(const e of state.entries){ const k=keyOf(e.name,e.unit); if(!map.has(k)) map.set(k,{key:k,arr:[]}); map.get(k).arr.push(e); }
  for(const g of map.values()){
    g.arr.sort((a,b)=>a.date.localeCompare(b.date)||a.createdAt-b.createdAt);
    g.first=g.arr[0]; g.last=g.arr.at(-1); g.name=g.last.name; g.unit=g.last.unit; g.category=g.last.category;
    g.meta = metaOf(g.key, g.last);
    g.prIds = new Set(); let best=null;
    if(g.meta.direction!=='neutral') for(const e of g.arr){
      if(best===null){ best=e.value; continue; }
      if(g.meta.direction==='up' ? e.value>best : e.value<best){ best=e.value; g.prIds.add(e.id); }
    }
    const vals = g.arr.map(e=>e.value);
    g.best = g.meta.direction==='down' ? Math.min(...vals) : g.meta.direction==='up' ? Math.max(...vals) : null;
  }
  return map;
}
function quality(delta, dir){ if(delta===0 || dir==='neutral') return 'neutral'; return (dir==='up') === (delta>0) ? 'positive' : 'negative'; }
function deltaText(from, to, unit){
  const d = to-from; if(d===0) return 'sem mudança';
  const pct = from!==0 ? ` (${sign(d)}${absFmt(d/from*100)}%)` : '';
  return `${sign(d)}${absFmt(d)} ${unitLabel(unit)}${pct}`;
}
function goalProgress(g){
  const goal = g.meta.goal; if(goal===null) return null;
  const start=g.first.value, cur=g.last.value;
  let pct;
  if(goal===start) pct = cur===goal ? 100 : 0;
  else pct = (cur-start)/(goal-start)*100;
  return { pct:Math.max(0,Math.min(100,pct)), done: (goal>=start ? cur>=goal : cur<=goal), goal };
}
const e1rm = e => (e.unit==='kg' && e.reps>1 && e.reps<=15) ? e.value*(1+e.reps/30) : null;
function valueAt(g, isoLimit){ let v=null; for(const e of g.arr){ if(e.date<=isoLimit) v=e; else break; } return v; }
function weekIdx(iso){ return Math.floor((ts(iso)/DAY + 3)/7); } // semanas começando na segunda
function streak(){
  const weeks = new Set(state.entries.map(e=>weekIdx(e.date)));
  let w = weekIdx(todayISO()); if(!weeks.has(w)) w--; let n=0; while(weeks.has(w)){ n++; w--; } return n;
}

/* ---------- gráficos ---------- */
function spark(g){
  const vals=g.arr.map(e=>e.value), W=320,H=46,P=5;
  if(vals.length===1) return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><line x1="${P}" x2="${W-P}" y1="${H/2}" y2="${H/2}" stroke="rgba(255,255,255,.14)" stroke-dasharray="3 5"/><circle cx="${W/2}" cy="${H/2}" r="4" fill="#b6f23a"/></svg>`;
  const t0=ts(g.first.date), span=(ts(g.last.date)-t0)||1;
  const min=Math.min(...vals), max=Math.max(...vals), r=(max-min)||1;
  const x=e=> g.arr.length>1 && span>1 ? P+(ts(e.date)-t0)/span*(W-2*P) : W/2;
  const y=v=> H-P-((v-min)/r)*(H-2*P);
  const pts=g.arr.map(e=>`${x(e).toFixed(1)},${y(e.value).toFixed(1)}`).join(' ');
  const lastPR = g.prIds.has(g.last.id);
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="#b6f23a" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><circle cx="${x(g.last)}" cy="${y(g.last.value)}" r="4" fill="${lastPR?'#ffd166':'#b6f23a'}"/></svg>`;
}
function bigChart(g){
  const W=520,H=230,L=40,R=12,T=14,B=26, goal=g.meta.goal;
  const vals=g.arr.map(e=>e.value); let min=Math.min(...vals), max=Math.max(...vals);
  if(goal!==null){ min=Math.min(min,goal); max=Math.max(max,goal); }
  if(min===max){ min-=1; max+=1; } const padv=(max-min)*.1; min-=padv; max+=padv; if(min<0 && Math.min(...vals)>=0) min=Math.max(0,min);
  const t0=ts(g.first.date), span=(ts(g.last.date)-t0);
  const x=e=> span>0 ? L+(ts(e.date)-t0)/span*(W-L-R) : (L+W-R)/2;
  const y=v=> T+(1-(v-min)/(max-min))*(H-T-B);
  let s=`<svg class="big" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico de ${esc(g.name)}"><defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b6f23a" stop-opacity=".28"/><stop offset="1" stop-color="#b6f23a" stop-opacity="0"/></linearGradient></defs>`;
  for(let i=0;i<=3;i++){ const v=min+(max-min)*i/3, yy=y(v); s+=`<line x1="${L}" x2="${W-R}" y1="${yy}" y2="${yy}" stroke="rgba(255,255,255,.07)"/><text x="${L-6}" y="${yy+3.5}" fill="#7c837d" font-size="10" text-anchor="end">${fmt(Math.round(v*10)/10)}</text>`; }
  if(goal!==null){ const gy=y(goal); s+=`<line x1="${L}" x2="${W-R}" y1="${gy}" y2="${gy}" stroke="#ffd166" stroke-dasharray="5 4" stroke-width="1.4"/><text x="${W-R}" y="${gy-5}" fill="#ffd166" font-size="10" text-anchor="end" font-weight="700">meta ${fmt(goal)}</text>`; }
  if(g.arr.length>1){
    const pts=g.arr.map(e=>`${x(e).toFixed(1)},${y(e.value).toFixed(1)}`);
    s+=`<polygon points="${x(g.first)},${H-B} ${pts.join(' ')} ${x(g.last)},${H-B}" fill="url(#ga)"/>`;
    s+=`<polyline points="${pts.join(' ')}" fill="none" stroke="#b6f23a" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  g.arr.forEach(e=>{ const pr=g.prIds.has(e.id); s+=`<circle cx="${x(e)}" cy="${y(e.value)}" r="${pr?4.5:3.2}" fill="${pr?'#ffd166':'#0d0f0d'}" stroke="${pr?'#ffd166':'#b6f23a'}" stroke-width="2"><title>${fmtDate(e.date)}: ${fmt(e.value)} ${esc(e.unit)}</title></circle>`; });
  s+=`<text x="${L}" y="${H-8}" fill="#7c837d" font-size="10">${fmtShort(g.first.date)}</text>`;
  if(g.arr.length>1) s+=`<text x="${W-R}" y="${H-8}" fill="#7c837d" font-size="10" text-anchor="end">${fmtShort(g.last.date)}</text>`;
  return s+'</svg>';
}

/* ---------- programa ATLAS ---------- */
const PHASES = [
  {n:1,from:1,to:4,name:'Adaptação',goal:'Criar o hábito, aprender a técnica das máquinas e acostumar tendões e articulações ao impacto. Cargas leves, nada de heroísmo.'},
  {n:2,from:5,to:8,name:'Desenvolvimento',goal:'Entra o trote na rua, a academia sobe para 3 séries e começam os carregamentos (farmer’s walk) — a base de todo treino militar.'},
  {n:3,from:9,to:12,name:'Condicionamento',goal:'Integrar tudo: intervalos mais longos, mochila leve na trilha, primeira bússola e o Circuito ATLAS no fim da Força B.'},
  {n:4,from:13,to:Infinity,name:'Operacional',goal:'Corrida contínua rumo aos 5 km, ruck com ~10% do peso, navegação por pontos e cargas mais pesadas nos básicos.'}
];
const RX = {1:['2','10–12'],2:['3','10'],3:['3','8–10'],4:['4','6–8']};
const DOW = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const SCHEDULE = {1:'forcaA',2:'rua',3:'forcaB',4:'rua2',5:'mob',6:'trilha',0:'rest'};
const PLANNED = [1,2,3,4,6];
const ICON = {forcaA:'k-forca',forcaB:'k-forca',rua:'k-rua',rua2:'k-rua',mob:'k-mob',trilha:'k-trilha',rest:'k-rest'};
const KIND_NAME = {forcaA:'Força A',forcaB:'Força B',rua:'Rua',rua2:'Rua',mob:'Mobilidade',trilha:'Trilha',rest:'Descanso'};
const DOW_LONG = ['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
const ico = (id, cls='') => `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;
const ex = (name,unit,sets,reps,o={}) => ({name,unit,cat:o.cat||'Força',rx: sets ? `${sets} × ${reps}` : reps, sets:Number(sets)||'', reps:parseInt(reps)||'', note:o.note||'', log:o.log!==false});
const phaseOf = w => PHASES.find(p=>w>=p.from && w<=p.to) || PHASES[0];
const mondayOf = iso => { const t=ts(iso); const dow=new Date(t).getUTCDay(); return new Date(t-((dow+6)%7)*DAY).toISOString().slice(0,10); };
const addDays = (iso,n) => new Date(ts(iso)+n*DAY).toISOString().slice(0,10);
const progWeek = iso => state.program ? Math.floor((ts(iso)-ts(state.program.start))/DAY/7)+1 : 0;

function session(kind, w){
  const p = phaseOf(w).n, [s,r] = RX[p];
  const mobil = [ex('Tornozelo na parede','',2,'10 por lado',{log:false,cat:'Mobilidade'}), ex('Quadril 90/90','',2,'6 por lado',{log:false,cat:'Mobilidade'}),
    ex('Rotação torácica no chão','',2,'8 por lado',{log:false,cat:'Mobilidade'}), ex('Equilíbrio em uma perna','s',3,'30 s por perna',{cat:'Mobilidade',note:'Fácil? Faça de olhos fechados ou sobre uma almofada.'})];
  if(kind==='forcaA'){
    const items=[ex('Leg press','kg',s,r), ex(p>=3?'Supino com halteres':'Supino máquina','kg',s,r), ex('Remada sentada','kg',s,r),
      ex('Elevação pélvica','kg',s,p>=3?'10':'12'), ex('Panturrilha em pé','kg',s,'12–15'), ex('Dead bug','reps',s,'8–10 por lado',{note:'Lombar colada no chão o tempo todo.'})];
    if(p>=2) items.push(ex("Farmer's walk",'kg',p>=4?'4':'3','30 m',{note:'Um halter pesado em cada mão, tronco firme, passos curtos. Registre o peso de cada halter.'}));
    return {title:'Força A — corpo inteiro', dur:'45–55 min', area:'Força', intro:'Pernas, empurrar e puxar. Aqueça 5–8 min no remo ou na esteira antes. Comece leve e anote as cargas — é aqui que o Painel ganha vida.', blocks:[{title:'Principal',items}]};
  }
  if(kind==='forcaB'){
    const items=[ex(p>=3?'Levantamento terra romeno (halteres)':'Cadeira flexora','kg',s,r,{note:p>=3?'Quadril vai para trás, coluna neutra, halteres rentes à perna.':''}),
      ex('Puxada frontal','kg',s,r,{note:'Objetivo de longo prazo: a barra fixa. Puxe com as costas, não com os braços.'}),
      ex('Step-up no banco',p>=2?'kg':'reps',s,p>=2?'8 por perna':'8 por perna',{note:p>=2?'Com halteres. Registre o peso de cada halter.':'Sem peso. Banco na altura do joelho ou abaixo.'}),
      ex(p>=3?'Desenvolvimento com halteres':'Desenvolvimento de ombros','kg',s,'10'),
      ex('Prancha','s',s,p===1?'15–25 s':p===2?'30–40 s':'45–60 s',{cat:'Mobilidade'}),
      p>=3 ? ex('Prancha lateral','s',s,'20–30 s por lado',{cat:'Mobilidade'}) : ex('Bird dog','',s,'8 por lado',{log:false,cat:'Mobilidade'})];
    const blocks=[{title:'Principal',items}];
    if(p===2) blocks.push({title:'Finalização',items:[ex('Remo ergômetro','m','','6–8 min leve',{cat:'Cardiorrespiratório',note:'Substitui a natação: cardio de corpo inteiro sem impacto. Registre os metros.'})]});
    if(p>=3) blocks.push({title:'Circuito ATLAS (inspirado no DEKA)',items:[ex('Circuito ATLAS','min','',`${p>=4?4:3} voltas, cronometrado`,{cat:'Cardiorrespiratório',note:'Cada volta: remo 250 m · 10 step-ups · farmer’s walk 30 m · 10 agachamentos com medicine ball · 6 burpees sem salto. Ritmo forte mas sustentável; registre o tempo total.'})]});
    return {title:'Força B — estabilidade e resistência', dur:p>=2?'55–65 min':'45–55 min', area:'Força', intro:'Posterior de coxa, costas, pernas unilaterais, ombros e core — a força que sustenta trilha e corrida.', blocks};
  }
  if(kind==='rua'||kind==='rua2'){
    const steps=[[2,'Caminhada contínua','20–25 min','Ritmo em que dá pra conversar. O objetivo agora é só não faltar.'],
      [4,'Caminhada acelerada','25–30 min','Passo firme: a respiração acelera, mas você ainda fala frases curtas. Meta antes de trotar: 30 min assim, sem desconforto.'],
      [6,'Intervalado 1:2','~28 min','5 min caminhando · 6× (1 min trote leve + 2 min caminhada) · 5 min caminhando.'],
      [8,'Intervalado 2:2','~34 min','5 min caminhando · 6× (2 min trote + 2 min caminhada) · 5 min caminhando.'],
      [10,'Intervalado 3:2','~40 min','5 min caminhando · 6× (3 min trote + 2 min caminhada) · 5 min caminhando.'],
      [12,'Intervalado 6:2','~34 min','5 min caminhando · 3× (6 min trote + 2 min caminhada) · 5 min caminhando.'],
      [Infinity,'Corrida contínua','20–35 min','Corrida leve contínua. A cada 2 semanas, +2–3 min se o corpo responder bem — a rota natural até os 5 km.']];
    let [,name,dur,txt] = steps.find(x=>w<=x[0]);
    if(kind==='rua2' && p>=3){ name='Rodagem leve'; dur='30–40 min'; txt='Sessão de volume, não de velocidade: alterne trote e caminhada sempre no ritmo da conversa. Terça é o dia de evoluir; quinta é o dia de acumular.'; }
    return {title:`Rua — ${name}`, dur, area:'Cardiorrespiratório', intro:txt+' Avance de etapa só se a anterior ficou confortável e sem dor no dia seguinte.',
      blocks:[{title:'Registro',items:[ex('Caminhada/corrida','min','',dur,{cat:'Cardiorrespiratório',note:'Tempo total da sessão.'}), ex('Caminhada/corrida','km','','distância',{cat:'Cardiorrespiratório',note:'Pelo app do celular ou relógio.'})]},
        {title:'Depois: mobilidade (5–10 min)',items:mobil.slice(0,3)}]};
  }
  if(kind==='trilha'){
    const T = p===1 ? ['Trilha fácil','40–60 min','Parque administrado, terreno de terra, pequenas subidas e descidas. Foco em pisada, equilíbrio e hidratação.',false]
      : p===2 ? ['Trilha com subidas','60–75 min','Procure subidas mais longas. Abra um app de mapa offline e acompanhe onde você está no percurso.',false]
      : p===3 ? ['Trilha com mochila','75–90 min','Mochila com 3–5 kg (garrafas de água servem). Pratique a bússola: escolha um ponto visível, tire o azimute e siga.',true]
      : ['Ruck + navegação','90–120 min','Mochila com ~6 kg (≈10% do seu peso), +1 kg a cada 2–3 semanas se não houver dor. Navegue por pontos marcados no mapa.',true];
    const items=[ex('Trilha','km','',T[1],{cat:'Trilha / outdoor'}), ex('Trilha','min','','tempo total',{cat:'Trilha / outdoor'})];
    if(T[3]) items.push(ex('Mochila (ruck)','kg','','peso da mochila',{cat:'Trilha / outdoor',note:'Carregar peso por longas distâncias é a assinatura do treino Ranger. Sobe devagar.'}));
    return {title:`Trilha — ${T[0]}`, dur:T[1], area:'Trilha / outdoor', intro:T[2]+' Sempre avise alguém do percurso e horário de volta.', blocks:[{title:'Registro',items}]};
  }
  if(kind==='mob') return {title:'Mobilidade e equilíbrio', dur:'15 min', area:'Mobilidade', intro:'Opcional, mas é o que mantém tornozelo, quadril e coluna funcionando com o volume aumentando. Pode fazer em casa.', blocks:[{title:'Circuito',items:[...mobil, ex('Prancha lateral','s',2,'20–30 s por lado',{cat:'Mobilidade'})]}]};
  return {title:'Descanso', dur:'livre', area:'', intro:'Sem treino obrigatório. Sono, comida de verdade e hidratação. Uma caminhada leve com a família conta como descanso ativo — não como treino.', blocks:[]};
}
const TESTS = [ex('Teste 2,4 km','min','','o mais rápido com controle',{cat:'Cardiorrespiratório',note:'Andando, trotando ou misturando. Menos tempo = melhor.'}),
  ex('Flexões de braço','reps','','máximo com boa técnica',{cat:'Força',note:'Com joelhos apoiados vale — anote nas observações e mantenha igual nos próximos testes.'}),
  ex('Agachamento livre 1 min','reps','','máximo em 60 s',{cat:'Força',note:'Coxa até a paralela, sem perder a postura.'}),
  ex('Prancha','s','','máximo com técnica',{cat:'Mobilidade'}),
  ex('Peso corporal','kg','','em jejum, mesma balança',{cat:'Corpo'}),
  ex('Cintura','cm','','na altura do umbigo',{cat:'Corpo'})];
const MISSIONS = [
  ['Kit de trilha e protocolo','Monte sua mochila padrão: 1,5 L de água, lanche, apito, lanterna, capa de chuva, kit básico de primeiros socorros e celular carregado com mapa offline do parque. Combine com alguém: percurso e horário de volta, sempre.'],
  ['Mapa e bússola — o básico','Compre uma bússola de placa simples. Aprenda a orientar o mapa, ler curvas de nível e seguir um azimute num parque que você já conhece. Os vídeos da Confederação Brasileira de Orientação são um bom começo.'],
  ['Primeiros socorros','Faça um curso presencial de primeiros socorros com RCP (Cruz Vermelha, SENAC, bombeiros ou similar). Numa trilha, é a habilidade que mais pode salvar alguém — inclusive você.'],
  ['Navegação de verdade','Curso presencial de mapa e bússola (a CBO teve edição em São Paulo; a Outward Bound Brasil faz imersões) ou uma prova de orientação para iniciantes.'],
  ['Autonomia guiada','Imersão de sobrevivência com escola séria — instrutores qualificados, seguro e protocolo de resgate (ex.: imersão de 24 h da Escola Rei da Selva). Confira tudo antes de contratar; nunca improvise sozinho.'],
  ['Escolha a próxima fronteira','Defesa pessoal (jiu-jitsu ou muay thai no lugar de uma sessão de quinta), uma corrida de obstáculos/DEKA como objetivo, ou natação assim que tiver acesso a uma piscina.']
];
let weekOffset = 0, selDate = null;
function startDefault(){ const t=todayISO(), dow=new Date(ts(t)).getUTCDay(); return dow===1 ? t : (dow===0||dow===6) ? addDays(mondayOf(t),7) : mondayOf(t); }
function isDone(k){ return !!(state.done[k] && state.done[k].v); }
function toggleDone(k){ state.done[k] = {v:!isDone(k), t:Date.now()}; commit([]); }
function exRow(it, dateIso){
  let last='';
  if(it.log && it.unit){ const g=groups().get(keyOf(it.name,it.unit)); if(g) last=`${ico('i-history')}último: ${fmt(g.last.value)} ${esc(unitLabel(it.unit))} · ${fmtShort(g.last.date)}`; }
  const btn = it.log && it.unit ? `<button class="btn secondary small" data-plan='${esc(JSON.stringify({n:it.name,u:it.unit,c:it.cat,s:it.sets,r:it.reps,d:dateIso}))}'>Registrar</button>` : '';
  return `<div class="ex"><div class="mw0"><div class="n">${esc(it.name)}</div><div class="rx">${esc(it.rx)}</div>${it.note?`<div class="nt">${esc(it.note)}</div>`:''}${last?`<div class="lst">${last}</div>`:''}</div>${btn}</div>`;
}

/* ---------- palco 3D de pastas ---------- */
const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function folderHTML(o){
  return `<span class="f-back"></span><span class="f-sheet s2"></span><span class="f-sheet"></span>
    <span class="f-front">
      <span class="f-count">${ico(o.icon||'i-people')}${o.count!==undefined?esc(o.count):''}</span>
      <span><span class="f-name">${esc(o.name)}</span>${o.meta?`<span class="f-meta">${esc(o.meta)}</span>`:''}</span>
    </span>${o.done?`<span class="f-check">${ico('i-check')}</span>`:o.badge?`<span class="f-today">${esc(o.badge)}</span>`:''}`;
}
function renderDeck(el, items, active){
  const sig = items.map(i=>i.key).join('|');
  if(el.dataset.sig !== sig){
    el.dataset.sig = sig;
    el.innerHTML = items.map((o,i)=>`<button type="button" class="folder" role="option" data-idx="${i}" data-key="${esc(o.key)}" aria-label="${esc(o.label||o.name)}"></button>`).join('');
  }
  [...el.children].forEach((f,i)=>{ const o=items[i]; const h=folderHTML(o); if(f._h!==h){ f.innerHTML=h; f._h=h; } f.classList.toggle('is-rest', !!o.rest); });
  el._active = active; el._count = items.length;
  layoutDeck(el, active);
}
function layoutDeck(el, active){
  const kids=[...el.children], W=el.clientWidth||900, mobile=W<620;
  const n=kids.length, gap1 = mobile ? 74 : 150;
  const step = mobile ? 30 : Math.max(38, Math.min(66, (W/2 - 220)/Math.max(1, Math.max(active, n-1-active))));
  const xs = kids.map((k,i)=>{ const d=i-active, a=Math.abs(d); return a===0 ? 0 : Math.sign(d)*(gap1 + (a-1)*step); });
  const shift = n>1 ? -((Math.min(...xs)+Math.max(...xs))/2)*(mobile?.35:.55) : 0;
  el.parentElement.style.setProperty('--fx', shift.toFixed(0)+'px');
  kids.forEach((k,i)=>{
    const d=i-active, a=Math.abs(d), s=Math.sign(d);
    const x = xs[i] + shift;
    const ry = a===0 ? -12 : -s*(mobile?58:54);
    const z = a===0 ? 90 : -a*(mobile?26:34);
    const y = a===0 ? -16 : a*2;
    k.style.transform = `translate3d(${x.toFixed(1)}px,${y}px,${z}px) rotateY(${ry}deg)`;
    k.style.zIndex = String(100-a);
    k.style.opacity = a>8 ? '0' : String(Math.max(.25, 1 - a*.075));
    k.style.filter = a>0 ? `brightness(${Math.max(.55,1-a*.07)})` : '';
    k.classList.toggle('is-active', a===0);
    k.setAttribute('aria-selected', String(a===0));
    k.tabIndex = a===0 ? 0 : -1;
  });
  const knob = el.parentElement.querySelector('.arc-knob');
  if(knob){ const t = n>1 ? active/(n-1) : .5, ang=Math.PI*(1-t); knob.setAttribute('transform', `translate(${(110+100*Math.cos(ang)).toFixed(1)} ${(115-100*Math.sin(ang)).toFixed(1)})`); knob.style.transform=''; }
}
function bindDeck(el, onSelect){
  let sx=0, moved=false, down=false, acc=0, wheelT=0;
  const step = dir => { const n=el._count||0; if(!n) return; const nx=Math.max(0,Math.min(n-1,(el._active||0)+dir)); if(nx!==el._active) onSelect(nx); };
  el.addEventListener('pointerdown', e=>{ if(e.button!==0) return; down=true; moved=false; sx=e.clientX; acc=0; });
  window.addEventListener('pointermove', e=>{ if(!down) return; const dx=e.clientX-sx; if(Math.abs(dx)>6){ moved=true; el.classList.add('dragging'); }
    const th = el.clientWidth<620 ? 38 : 60; if(Math.abs(dx)>th){ step(dx<0?1:-1); sx=e.clientX; } });
  window.addEventListener('pointerup', ()=>{ if(!down) return; down=false; el.classList.remove('dragging'); });
  el.addEventListener('click', e=>{ const f=e.target.closest('.folder'); if(!f) return; if(moved){ moved=false; return; } const i=Number(f.dataset.idx); if(i!==el._active) onSelect(i); else f.dispatchEvent(new CustomEvent('folder-open',{bubbles:true})); });
  el.addEventListener('keydown', e=>{
    if(e.key==='ArrowRight'){ e.preventDefault(); step(1); requestAnimationFrame(()=>el.querySelector('.is-active')?.focus()); }
    else if(e.key==='ArrowLeft'){ e.preventDefault(); step(-1); requestAnimationFrame(()=>el.querySelector('.is-active')?.focus()); }
  });
  el.addEventListener('wheel', e=>{
    const d = Math.abs(e.deltaX)>Math.abs(e.deltaY) ? e.deltaX : (e.shiftKey ? e.deltaY : 0);
    if(!d) return; e.preventDefault(); acc+=d; const now=Date.now();
    if(Math.abs(acc)>40 && now-wheelT>140){ step(acc>0?1:-1); acc=0; wheelT=now; }
  }, {passive:false});
}
window.addEventListener('resize', ()=>{ document.querySelectorAll('.deck').forEach(d=>{ if(d._count) layoutDeck(d, d._active); }); moveTabInd(); });

function countTo(el, to){
  to = Math.round(to); const from = Number(el.dataset.v||0); el.dataset.v = to;
  if(reduceMotion || from===to){ el.textContent = to; return; }
  const t0 = performance.now(), dur = 700;
  const tick = t => { const p=Math.min(1,(t-t0)/dur), e=1-Math.pow(1-p,3); el.textContent = Math.round(from+(to-from)*e); if(p<1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
function bumpCard(id){ const c=$(id); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); }

/* ---------- datas-chave ---------- */
function keyDates(){
  const start=state.program.start, today=todayISO(), wNow=progWeek(today);
  const weekStartOf = w => addDays(start,(w-1)*7);
  const rows=[];
  // próxima sessão planejada (amanhã em diante, ou hoje se não feita)
  for(let i=0;i<8;i++){ const d=addDays(today,i), dow=new Date(ts(d)).getUTCDay(); if(!PLANNED.includes(dow) || isDone(d) || d<start) continue;
    const S=session(SCHEDULE[dow], Math.max(1,progWeek(d))); rows.push({d, icon:ICON[SCHEDULE[dow]], t:i===0?'Sessão de hoje':'Próxima sessão', s:S.title}); break; }
  // próximo teste ATLAS (terça das semanas 1,5,9…)
  for(let tw=Math.max(1,wNow); tw<wNow+9; tw++){ if((tw-1)%4) continue; const ws=weekStartOf(tw); let tue=addDays(mondayOf(ws),1); if(tue<ws) tue=addDays(tue,7);
    if(tue>=today){ rows.push({d:tue, icon:'i-trophy', t:'Teste ATLAS', s:`Semana ${tw} · 2,4 km, flexões, prancha…`}); break; } }
  // próxima fase
  const nextPh = PHASES.find(p=>p.from>Math.max(1,wNow)); if(nextPh) rows.push({d:weekStartOf(nextPh.from), icon:'i-plan', t:`Fase ${nextPh.n} · ${nextPh.name}`, s:'Novo bloco de treino'});
  // próxima missão
  const mi=Math.floor((Math.max(1,wNow)-1)/4)+1; if(mi<MISSIONS.length) rows.push({d:weekStartOf(mi*4+1), icon:'i-tag', t:`Missão ${mi+1}`, s:MISSIONS[mi][0]});
  // fim do ciclo base
  if(wNow<=12) rows.push({d:weekStartOf(13), icon:'i-check', t:'Fim do ciclo base', s:'12 semanas completas'});
  rows.sort((a,b)=>a.d.localeCompare(b.d));
  const inTxt = d => { const n=Math.round((ts(d)-ts(today))/DAY); return n<=0?'hoje':n===1?'amanhã':n<14?`em ${n} dias`:n<60?`em ${Math.round(n/7)} semanas`:`em ${Math.round(n/30)} meses`; };
  return `<div class="kd-row head"><span></span><span>Data</span><span>Evento</span></div>` + rows.slice(0,5).map((r,i)=>`<div class="kd-row${i===0?' next':''}"><span class="kd-ic">${ico(r.icon)}</span><span class="kd-when"><b>${inTxt(r.d)}</b><span>${DOW[new Date(ts(r.d)).getUTCDay()]} ${fmtShort(r.d)}</span></span><span class="kd-ev"><b>${esc(r.t)}</b><span>${esc(r.s)}</span></span></div>`).join('');
}

function renderHeader(){
  const today=todayISO();
  const dd = new Date(ts(today)); $('hdrDate').textContent = dd.toLocaleDateString('pt-BR',{day:'numeric',month:'long',timeZone:'UTC'});
  if(!state.program){ $('hdrKind').textContent='ATLAS'; $('hdrTitle').textContent='Comece o programa de 12 semanas'; $('hdrDur').textContent=''; $('hdrLine').style.width='0%'; return; }
  const w=Math.max(1,progWeek(today)), dow=dd.getUTCDay(), S=session(SCHEDULE[dow], w), ws=mondayOf(today);
  const doneCount = PLANNED.filter(d=>isDone(addDays(ws,(d+6)%7))).length;
  $('hdrKind').textContent = today<state.program.start ? 'Em breve' : isDone(today) ? 'Hoje ✓' : 'Hoje';
  $('hdrTitle').textContent = S.title; $('hdrDur').textContent = S.dur;
  $('hdrLine').style.width = (doneCount/5*100).toFixed(0)+'%';
}

function renderPlan(){
  renderHeader();
  const has = !!state.program;
  $('planStart').classList.toggle('hidden', has); $('planMain').classList.toggle('hidden', !has);
  if(!has){ if(!$('startDate').value) $('startDate').value = startDefault(); return; }
  const today = todayISO(); const wkStart = addDays(mondayOf(today), weekOffset*7);
  if(!selDate || mondayOf(selDate)!==wkStart) selDate = weekOffset===0 ? today : wkStart;
  const w = progWeek(wkStart), ph = phaseOf(Math.max(1,w));
  if(w<1){ $('pPhaseTag').textContent='Antes do início'; $('pWeekTitle').textContent=`Programa começa em ${fmtDate(state.program.start)}`; $('pPhaseGoal').textContent='Use estes dias para registrar sua linha de base (peso, cargas atuais, uma caminhada).'; }
  else { $('pPhaseTag').textContent=`Fase ${ph.n} · ${ph.name}`; $('pWeekTitle').textContent=`Semana ${w}${ph.to!==Infinity?` de ${ph.to}`:''} · ${fmtShort(wkStart)} a ${fmtShort(addDays(wkStart,6))}`; $('pPhaseGoal').textContent=ph.goal; }
  const pct = Math.max(0,Math.min(100,(w-1+ (weekOffset===0 ? ((new Date(ts(today)).getUTCDay()+6)%7+1)/7 : 1))/12*100));
  $('pProgBar').style.width = (w<1?0:pct).toFixed(0)+'%';
  $('pProgTxt').textContent = w<1 ? '' : w<=12 ? `Ciclo base: ${pct.toFixed(0)}%` : 'Ciclo base concluído';
  const doneCount = PLANNED.filter(d=>isDone(addDays(wkStart,(d+6)%7))).length;
  $('pAdh').textContent = `${doneCount}/5 sessões na semana`;
  // pastas 3D da semana
  const days=[1,2,3,4,5,6,0].map(dow=>{ const d=addDays(wkStart,(dow+6)%7), k=SCHEDULE[dow];
    return {key:d, name:KIND_NAME[k], icon:ICON[k], count:DOW[dow], meta:`${DOW_LONG[dow]} ${d.slice(8)}/${d.slice(5,7)}`, done:isDone(d), badge:d===today?'Hoje':'', rest:k==='rest', label:`${DOW_LONG[dow]}, ${fmtDate(d)} — ${KIND_NAME[k]}`}; });
  const prevActive = $('weekStrip')._active;
  const act = Math.max(0, days.findIndex(x=>x.key===selDate));
  renderDeck($('weekStrip'), days, act);
  // cartão flutuante
  $('wfTitle').textContent = w<1 ? 'Pré-início' : `Semana ${w}`;
  $('wfSub').textContent = `${fmtShort(wkStart)} – ${fmtShort(addDays(wkStart,6))}`;
  countTo($('wfPct'), w<1?0:(w>12?100:pct));
  $('wfCap').textContent = w>12 ? 'ciclo base concluído' : `do ciclo base · ${doneCount}/5 na semana`;
  if(prevActive!==undefined && prevActive!==act) bumpCard('weekFloat');
  // sessão do dia selecionado
  const sw = Math.max(1, progWeek(selDate)), dow = new Date(ts(selDate)).getUTCDay(), kind = SCHEDULE[dow], S = session(kind, sw);
  $('sDay').textContent = (selDate===today?'Hoje · ':'') + `${DOW[dow]} ${fmtDate(selDate)}`;
  $('sTitle').textContent = S.title; $('sDur').textContent = S.dur; $('sIntro').textContent = S.intro;
  $('sBlocks').innerHTML = S.blocks.map(b=>`<div class="block-title">${esc(b.title)}</div>${b.items.map(it=>exRow(it,selDate)).join('')}`).join('');
  const canDone = kind!=='rest' && selDate<=today;
  $('doneBtn').classList.toggle('hidden', !canDone);
  $('doneBtn').classList.toggle('isdone', isDone(selDate));
  $('startWorkoutBtn').classList.toggle('hidden', !((kind==='forcaA'||kind==='forcaB') && selDate<=today));
  $('startWorkoutBtn').dataset.kind = kind; $('startWorkoutBtn').dataset.date = selDate;
  $('doneBtn').textContent = isDone(selDate) ? '✓ Sessão feita — toque para desfazer' : '✓ Marcar sessão como feita';
  // teste
  const isTestWeek = w>=1 && (w-1)%4===0;
  $('testCard').classList.toggle('hidden', !isTestWeek);
  if(isTestWeek) $('testList').innerHTML = TESTS.map(it=>exRow(it, selDate<=today?selDate:today)).join('');
  // datas-chave
  $('keyDates').innerHTML = keyDates();
  // missão
  const mi = Math.max(1, Math.floor((Math.max(1,w)-1)/4)+1), M = MISSIONS[Math.min(mi,MISSIONS.length)-1];
  $('mNum').textContent = mi; $('mTitle').textContent = M[0]; $('mText').textContent = M[1];
  $('mDone').textContent = isDone('m'+mi) ? '✓ Concluída' : 'Concluir'; $('mDone').dataset.m = 'm'+mi;
  $('mDone').className = 'btn small dark' + (isDone('m'+mi) ? ' on' : '');
  if(document.activeElement!==$('startEdit')) $('startEdit').value = state.program.start;
}
$('startBtn').addEventListener('click', ()=>{ const v=$('startDate').value||startDefault(); state.program={start:v,t:Date.now()}; weekOffset=0; selDate=null; commit([]); toast('Programa ATLAS iniciado. Bora.'); });
$('startEditBtn').addEventListener('click', ()=>{ const v=$('startEdit').value; if(!v) return; state.program={start:v,t:Date.now()}; weekOffset=0; selDate=null; commit([]); toast('Início do programa atualizado.'); });
$('wkPrev').addEventListener('click', ()=>{ weekOffset--; selDate=null; renderPlan(); });
$('wkNext').addEventListener('click', ()=>{ weekOffset++; selDate=null; renderPlan(); });
$('wkToday').addEventListener('click', ()=>{ weekOffset=0; selDate=null; renderPlan(); });
bindDeck($('weekStrip'), i=>{ const f=$('weekStrip').children[i]; if(f){ selDate=f.dataset.key; renderPlan(); } });
$('weekStrip').addEventListener('folder-open', ()=>{ $('sessionCard').scrollIntoView({behavior:reduceMotion?'auto':'smooth', block:'start'}); });
$('startWorkoutBtn').addEventListener('click', e=>{ const b=e.currentTarget; if(mods.treino) mods.treino.iniciarAtlas(b.dataset.kind, b.dataset.date); });
$('doneBtn').addEventListener('click', ()=>{ const was=isDone(selDate); toggleDone(selDate); if(!was) toast('Sessão concluída. Mais um tijolo no ATLAS.'); });
$('mDone').addEventListener('click', e=>{ const k=e.currentTarget.dataset.m; const was=isDone(k); toggleDone(k); if(!was) toast('Missão cumprida!'); });

/* ---------- render ---------- */
let areaFilter = '', histFilter = '', histSearch = '', openKey = null;
const AREA_ICON = {'Força':'k-forca','Cardiorrespiratório':'k-rua','Trilha / outdoor':'k-trilha','Mobilidade':'k-mob','Corpo':'i-people','Natação (opcional)':'i-cloud','Outro':'i-tag'};
function renderAreaDeck(gs){
  const list = ['', ...AREAS];
  const items = list.map(a=>{ const sub=gs.filter(g=>!a||g.category===a); const n=state.entries.filter(e=>!a||e.category===a).length;
    return {key:a||'*', name:a?a.replace(' (opcional)',''):'Todas', icon:a?AREA_ICON[a]:'i-folder', count:sub.length, meta:`${n} ${n===1?'medição':'medições'}`, label:`${a||'Todas as áreas'}: ${sub.length} indicadores`}; });
  const act = Math.max(0, list.indexOf(areaFilter));
  const prev = $('areaDeck')._active;
  renderDeck($('areaDeck'), items, act);
  const sub = gs.filter(g=>!areaFilter||g.category===areaFilter);
  const elig = sub.filter(g=>g.arr.length>1 && g.meta.direction!=='neutral');
  const up = elig.filter(g=>quality(g.last.value-g.first.value,g.meta.direction)==='positive').length;
  const ents = state.entries.filter(e=>!areaFilter||e.category===areaFilter).map(e=>e.date).sort();
  $('afTitle').textContent = areaFilter ? areaFilter.replace(' (opcional)','') : 'Todas as áreas';
  $('afSub').textContent = ents.length ? `${fmtShort(ents[0])} – ${fmtShort(ents.at(-1))}` : 'sem medições';
  countTo($('afPct'), elig.length ? up/elig.length*100 : 0);
  $('afCap').textContent = elig.length ? `${up} de ${elig.length} indicadores evoluindo` : sub.length ? 'precisa de 2 medições p/ comparar' : 'registre a linha de base';
  if(prev!==undefined && prev!==act) bumpCard('areaFloat');
}
bindDeck($('areaDeck'), i=>{ areaFilter = i===0 ? '' : AREAS[i-1]; render(); });
$('areaDeck').addEventListener('folder-open', ()=>{ $('metricList').scrollIntoView({behavior:reduceMotion?'auto':'smooth', block:'center'}); });

function render(){
  const map = groups(); const gs=[...map.values()];
  const totalPR = gs.reduce((n,g)=>n+g.prIds.size,0);
  $('stMetrics').textContent = gs.length; $('stEntries').textContent = state.entries.length; $('stPRs').textContent = totalPR;
  const lastDate = state.entries.map(e=>e.date).sort().at(-1);
  $('stLast').textContent = lastDate ? fmtDate(lastDate) : '—'; $('stLastAgo').textContent = lastDate ? agoText(daysAgo(lastDate)) : ' ';

  // resumo do mês
  const ym = todayISO().slice(0,7), monthStart = ym+'-01';
  $('reviewTitle').textContent = 'Resumo de ' + monthName(ym);
  $('rvEntries').textContent = state.entries.filter(e=>e.date.startsWith(ym)).length;
  let improved=0, prsMonth=0;
  gs.forEach(g=>{
    g.arr.forEach(e=>{ if(g.prIds.has(e.id) && e.date.startsWith(ym)) prsMonth++; });
    if(g.meta.direction==='neutral' || !g.last.date.startsWith(ym)) return;
    let base=null; for(const e of g.arr){ if(e.date<monthStart) base=e; }
    if(base && quality(g.last.value-base.value, g.meta.direction)==='positive') improved++;
  });
  $('rvImproved').textContent=improved; $('rvPRs').textContent=prsMonth; $('rvStreak').textContent=streak();
  const stale = gs.filter(g=>daysAgo(g.last.date)>30).sort((a,b)=>a.last.date.localeCompare(b.last.date));
  $('staleWrap').classList.toggle('hidden', !stale.length);
  $('staleList').innerHTML = stale.slice(0,6).map(g=>`<li><span><b>${esc(g.name)}</b> <span class="muted">· ${agoText(daysAgo(g.last.date))}</span></span><button class="btn secondary small" data-quick="${encodeURIComponent(g.key)}">Medir</button></li>`).join('');
  const bd = state.lastBackup ? daysAgo(state.lastBackup.slice(0,10)) : null;
  const nag = state.entries.length>=5 && (bd===null || bd>30);
  $('backupNag').classList.toggle('hidden', !nag);
  $('backupNag').innerHTML = nag ? `${ico('i-download')} ${bd===null?'Você ainda não fez nenhum backup.':`Último backup ${agoText(bd)}.`} <a href="#" class="lnk" data-goto="dados">Fazer agora</a>` : '';
  $('reviewPanel').classList.toggle('hidden', !state.entries.length);

  // chips + pastas 3D de área
  const present = AREAS.filter(a=>gs.some(g=>g.category===a));
  if(areaFilter && !AREAS.includes(areaFilter)) areaFilter='';
  $('areaChips').innerHTML = present.length>1 ? [['','Todas'],...present.map(a=>[a,a])].map(([v,l])=>`<button class="chip" data-area="${esc(v)}" aria-pressed="${areaFilter===v}">${esc(l)}</button>`).join('') : '';
  renderAreaDeck(gs);

  // cartões
  const shown = gs.filter(g=>!areaFilter||g.category===areaFilter)
    .sort((a,b)=>AREAS.indexOf(a.category)-AREAS.indexOf(b.category) || a.name.localeCompare(b.name,'pt-BR'));
  $('metricList').innerHTML = shown.length ? shown.map(g=>{
    const d=g.last.value-g.first.value, q=quality(d,g.meta.direction), gp=goalProgress(g), dd=daysAgo(g.last.date);
    const pr = g.prIds.has(g.last.id) ? `<span class="badge">${ico('i-trophy')}recorde</span>` : dd>30 ? '<span class="badge stale">parado</span>' : '';
    return `<article class="card" data-open="${encodeURIComponent(g.key)}" tabindex="0">
      <div class="top"><div class="mw0"><div class="mname">${esc(g.name)}</div>
        <div class="meta"><span class="tag">${esc(g.category)}</span> · ${g.arr.length} ${g.arr.length>1?'medições':'medição'}</div></div>
        <div class="cur"><strong>${fmt(g.last.value)}</strong> <span class="muted">${esc(unitLabel(g.unit))}</span>
        <div class="delta ${g.arr.length>1?q:'muted'}">${g.arr.length>1?deltaText(g.first.value,g.last.value,g.unit):'linha de base'}</div></div></div>
      ${spark(g)}
      ${gp?`<div class="bar"><i data-w="${gp.pct.toFixed(0)}"></i></div><div class="goalline"><span>${gp.done?'✓ meta atingida':`${gp.pct.toFixed(0)}% da meta`}</span><span>meta ${fmt(gp.goal)} ${esc(unitLabel(g.unit))}</span></div>`:''}
      <div class="bottom mt6"><span>${agoText(dd)} ${pr}</span><button class="btn secondary small" data-quick="${encodeURIComponent(g.key)}">＋ Registrar</button></div>
    </article>`;
  }).join('') : areaFilter && state.entries.length ? `<div class="empty wide">Nenhum indicador em <b>${esc(areaFilter)}</b> ainda.<div class="actions center"><button class="btn primary" data-goto="registrar">Registrar medição</button></div></div>` : `<div class="empty wide">Ainda não há medições.<br>Comece pela linha de base: peso corporal e as cargas atuais.<div class="actions center"><button class="btn primary" data-goto="registrar">Registrar primeira medição</button></div></div>`;

  $('metricList').querySelectorAll('[data-w]').forEach(i=>{ i.style.width = Math.max(0,Math.min(100,Number(i.dataset.w)||0))+'%'; });

  // sugestões e recentes
  const names = new Map(); gs.forEach(g=>names.set(g.name,[g.category,g.unit])); Object.entries(SUGGEST).forEach(([n,v])=>{ if(![...names.keys()].some(k=>k.toLowerCase()===n.toLowerCase())) names.set(n,v); });
  $('suggestions').innerHTML = [...names.keys()].map(n=>`<option value="${esc(n)}"></option>`).join('');
  const recent = gs.slice().sort((a,b)=>b.last.date.localeCompare(a.last.date)||b.last.createdAt-a.last.createdAt).slice(0,8);
  $('recentWrap').classList.toggle('hidden', !recent.length || !!editingId);
  $('recentChips').innerHTML = recent.map(g=>`<button type="button" class="chip" data-fill="${encodeURIComponent(g.key)}">${esc(g.name)} <span class="muted">${esc(unitLabel(g.unit))}</span></button>`).join('');

  // histórico
  const opts = gs.slice().sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
  if(histFilter && !map.has(histFilter)) histFilter='';
  $('filter').innerHTML = '<option value="">Todos os indicadores</option>' + opts.map(g=>`<option value="${esc(g.key)}">${esc(g.name)} (${esc(unitLabel(g.unit))})</option>`).join('');
  $('filter').value = histFilter;
  const q = histSearch.trim().toLowerCase();
  const rows = state.entries.filter(e=>(!histFilter||keyOf(e.name,e.unit)===histFilter) && (!q || `${e.name} ${e.category} ${e.notes}`.toLowerCase().includes(q)))
    .sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt-a.createdAt);
  let html='', curM='';
  rows.forEach(e=>{
    const m=e.date.slice(0,7); if(m!==curM){ curM=m; html+=`<div class="month">${monthName(m)}</div>`; }
    const g=map.get(keyOf(e.name,e.unit)); const pr = g && g.prIds.has(e.id);
    const det=[e.sets?`${e.sets} séries`:'', e.reps?`${e.reps} rep.`:'', e.notes].filter(Boolean).join(' · ');
    html+=`<div class="hrow"><div class="l"><div class="t">${pr?ico('i-trophy','pr')+' ':''}${esc(e.name)}</div><div class="s">${fmtDate(e.date)} · ${esc(e.category)}${det?' · '+esc(det):''}</div></div>
      <div class="r"><div class="val">${fmt(e.value)} ${esc(unitLabel(e.unit))}</div><div class="acts"><button class="btn secondary small" data-edit="${esc(e.id)}">Editar</button><button class="btn danger small" data-del="${esc(e.id)}">Excluir</button></div></div></div>`;
  });
  $('historyList').innerHTML = html || `<div class="empty">${state.entries.length?'Nada encontrado com esse filtro.':'Nenhum registro ainda.'}</div>`;

  countTo($('dsEntries'), state.entries.length); countTo($('dsMetrics'), gs.length);
  try{ $('dsSize').textContent = (new Blob([JSON.stringify(state)]).size/1024).toFixed(1).replace('.',','); }catch{}
  $('lastBackupText').textContent = state.lastBackup ? `Último backup baixado/copiado: ${fmtDate(state.lastBackup.slice(0,10))} (${agoText(daysAgo(state.lastBackup.slice(0,10)))}).` : 'Nenhum backup feito ainda.';
  if(!localOK) setPill('nostore');
  if(openKey) renderDetail(map);
  renderPlan();
  updateCtx();
  renderModules();
}

/* sessões de força do ciclo ATLAS (semana atual) no formato dos modelos de treino */
function atlasSessoes(){
  const w = Math.max(1, state.program ? progWeek(todayISO()) : 1);
  return ['forcaA','forcaB'].map(k=>{
    const S = session(k, w);
    const items = S.blocks.flatMap(b=>b.items).filter(it=>it.log && it.sets && ['kg','reps','s'].includes(it.unit));
    return { nome:S.title, exercicios:items.map(it=>({ nome:it.name, unit:it.unit, series:Number(it.sets)||3, reps:(String(it.rx).split('×')[1]||String(it.rx)).trim(), descanso_s:75 })) };
  });
}

/* ---------- módulos (cada tela nova é um arquivo em js/) ---------- */
const mods = {};
function addEntry(o){ const e = sanitizeEntry({...o, id:uid(), createdAt:Date.now(), updatedAt:Date.now()}); if(e) state.entries.push(e); return e; }
/* peso: no máximo uma medição por dia; repetir no mesmo dia substitui e avisa (lógica em shared/peso.js) */
function registrarPeso(valor, data, notes){
  const pl = AtlasPeso.planejar(state.entries, valor, data);
  if(pl.acao==='criar') addEntry({ name:'Peso corporal', category:'Corpo', unit:'kg', value:pl.valor, date:data, ...(notes?{notes}:{}) });
  else if(pl.acao==='substituir'){ pl.alvo.value = pl.valor; pl.alvo.updatedAt = Date.now(); }
  return pl;
}
function initModules(){
  const ctx = { $, esc, fmt, fmtDate, fmtShort, todayISO, ts, addDays, daysAgo, ico, SEC, uid, toast, ask, go, showOv,
    getState:()=>state, save:()=>commit(), saveQuiet:()=>saveLocal(), addEntry, registrarPeso, atlasSessoes, mods };
  (window.AtlasModules||[]).forEach(f=>{ try{ const m=f(ctx); if(m) mods[f.name]=m; }catch(err){ console.error('módulo falhou:', f.name, err); } });
}
function renderModules(){ Object.values(mods).forEach(m=>{ try{ m.render && m.render(); }catch(err){ console.error(err); } }); }

/* ---------- detalhe ---------- */
function openDetail(k){ openKey=k; render(); showOv('detailOv',true); }
function renderDetail(map){
  const g = (map||groups()).get(openKey); if(!g){ closeDetail(); return; }
  $('dArea').textContent=g.category; $('dTitle').textContent=g.name; $('dGoalUnit').textContent=unitLabel(g.unit);
  $('dChart').innerHTML = bigChart(g);
  const d=g.last.value-g.first.value, q=quality(d,g.meta.direction);
  const ref = valueAt(g, new Date(ts(todayISO())-30*DAY).toISOString().slice(0,10));
  const d30 = ref && ref.id!==g.last.id ? g.last.value-ref.value : null;
  const avg = g.arr.reduce((s,e)=>s+e.value,0)/g.arr.length;
  const rm = e1rm(g.last), rmBest = Math.max(0,...g.arr.map(e=>e1rm(e)||0));
  const gp=goalProgress(g);
  const cells = [
    ['Inicial', `${fmt(g.first.value)} ${esc(unitLabel(g.unit))}`, fmtDate(g.first.date)],
    ['Atual', `${fmt(g.last.value)} ${esc(unitLabel(g.unit))}`, fmtDate(g.last.date)],
    ['Variação total', `<span class="${g.arr.length>1?q:''}">${g.arr.length>1?deltaText(g.first.value,g.last.value,g.unit):'—'}</span>`, g.arr.length>1?`em ${Math.max(1,Math.round((ts(g.last.date)-ts(g.first.date))/DAY))} dias`:'precisa de 2 medições'],
    ['Últimos 30 dias', d30===null?'—':`<span class="${quality(d30,g.meta.direction)}">${sign(d30)}${absFmt(d30)} ${esc(unitLabel(g.unit))}</span>`, d30===null?'sem comparação':'vs. há 30 dias'],
    g.best!==null ? ['Melhor marca', `${fmt(g.best)} ${esc(unitLabel(g.unit))}`, `${g.prIds.size} recorde${g.prIds.size===1?'':'s'}`] : ['Média', `${fmt(avg)} ${esc(unitLabel(g.unit))}`, `${g.arr.length} medições`],
    gp ? ['Meta', gp.done?'✓ atingida':`${gp.pct.toFixed(0)}%`, `faltam ${absFmt(gp.goal-g.last.value)} ${esc(unitLabel(g.unit))}`] : ['Medições', String(g.arr.length), `última ${agoText(daysAgo(g.last.date))}`]
  ];
  if(rmBest>0) cells.push(['1RM estimado', `${fmt(Math.round((rm||rmBest)*10)/10)} kg`, rm?`melhor: ${fmt(Math.round(rmBest*10)/10)} kg`:'da melhor série']);
  $('dStats').innerHTML = cells.map(([k,v,dd])=>`<div class="stat"><div class="k">${k}</div><div class="v v-sm">${v}</div><div class="d">${dd}</div></div>`).join('');
  $('dDir').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed', b.dataset.dir===g.meta.direction));
  if(document.activeElement!==$('dGoal')) $('dGoal').value = g.meta.goal===null ? '' : g.meta.goal;
  $('dList').innerHTML = g.arr.slice().reverse().map(e=>{
    const det=[e.sets?`${e.sets}×${e.reps||'?'}`:'', e.notes].filter(Boolean).join(' · ');
    return `<div class="hrow"><div class="l"><div class="t">${g.prIds.has(e.id)?ico('i-trophy','pr')+' ':''}${fmt(e.value)} ${esc(unitLabel(e.unit))}</div><div class="s">${fmtDate(e.date)}${det?' · '+esc(det):''}</div></div>
    <div class="r"><div class="acts flush"><button class="btn secondary small" data-edit="${esc(e.id)}">Editar</button><button class="btn danger small" data-del="${esc(e.id)}">Excluir</button></div></div></div>`;
  }).join('');
}
function closeDetail(){ openKey=null; showOv('detailOv',false); }
function showOv(id,on){ $(id).classList.toggle('on',on); $(id).setAttribute('aria-hidden',!on); document.body.style.overflow = document.querySelector('.overlay.on') ? 'hidden' : ''; }

/* ---------- formulário ---------- */
let editingId = null;
function fillCategories(){ $('category').innerHTML = AREAS.map(a=>`<option>${a}</option>`).join(''); }
function setUnit(u){ const known=KNOWN_UNITS.includes(u); $('unit').value = known?u:'outro'; $('customUnit').value = known?'':u; $('customUnitWrap').classList.toggle('hidden',known); }
function currentUnit(){ return $('unit').value==='outro' ? $('customUnit').value.trim() : $('unit').value; }
function resetForm(){
  $('entryForm').reset(); $('date').value=todayISO(); $('date').max=todayISO(); setUnit('kg'); $('category').value='Força';
  $('formTitle').textContent='Nova medição'; $('saveBtn').textContent='Salvar medição'; $('cancelEdit').classList.add('hidden'); editingId=null; updateCtx();
}
function prefill(k){
  const g = groups().get(k); if(!g) return;
  resetForm(); $('name').value=g.name; setUnit(g.unit); $('category').value=g.category;
  if(g.last.sets) $('sets').value=g.last.sets; if(g.last.reps) $('reps').value=g.last.reps;
  $('value').placeholder = `Último: ${fmt(g.last.value)}`; updateCtx();
}
let returnTab = null;
function prefillSpec(p){
  const g = groups().get(keyOf(p.n,p.u));
  resetForm(); $('name').value=p.n; setUnit(p.u); $('category').value = g ? g.category : (AREAS.includes(p.c)?p.c:'Outro');
  if(p.d && p.d<=todayISO()) $('date').value=p.d;
  if(p.s) $('sets').value=p.s; if(p.r) $('reps').value=p.r;
  $('value').placeholder = g ? `Último: ${fmt(g.last.value)}` : 'Primeira medição';
  updateCtx();
}
function updateCtx(){
  const name=$('name').value, unit=currentUnit(); const el=$('ctxLine');
  if(!name.trim() || !unit){ el.textContent=''; return; }
  const g = groups().get(keyOf(name,unit));
  if(!g){ el.innerHTML = state.entries.length ? '✨ Indicador novo — esta será a linha de base.' : ''; return; }
  const v=Number($('value').value);
  let extra='';
  if($('value').value!=='' && Number.isFinite(v) && g.meta.direction!=='neutral' && !editingId){
    const better = g.meta.direction==='up' ? v>g.best : v<g.best;
    if(better) extra = ' · <b>isso seria um recorde!</b>';
  }
  el.innerHTML = `Último: <b>${fmt(g.last.value)} ${esc(unitLabel(g.unit))}</b> em ${fmtDate(g.last.date)}${g.best!==null?` · melhor: <b>${fmt(g.best)}</b>`:''}${extra}`;
}
function autoFromName(){
  const n=norm($('name').value); if(!n) return;
  const g=[...groups().values()].find(x=>x.name.toLowerCase()===n.toLowerCase());
  const s=Object.entries(SUGGEST).find(([k])=>k.toLowerCase()===n.toLowerCase());
  if(g){ setUnit(g.unit); $('category').value=g.category; if(!$('value').value) $('value').placeholder=`Último: ${fmt(g.last.value)}`; }
  else if(s){ $('category').value=s[1][0]; setUnit(s[1][1]); }
  updateCtx();
}
$('entryForm').addEventListener('submit', ev=>{
  ev.preventDefault();
  const name=norm($('name').value), value=Number($('value').value), unit=currentUnit(), date=$('date').value;
  if(!name){ toast('Diga o que você está medindo.'); return; }
  if($('value').value==='' || !Number.isFinite(value) || value<0){ toast('Confira o resultado.'); return; }
  if(!unit){ toast('Digite a unidade.'); return; }
  if(!date){ toast('Informe a data.'); return; }
  if(date>todayISO()){ toast('A data não pode estar no futuro.'); return; }
  const now=Date.now(); const k=keyOf(name,unit);
  const g=groups().get(k); const wasPR = g && !editingId && g.meta.direction!=='neutral' && (g.meta.direction==='up'?value>g.best:value<g.best);
  const base={date,name,unit,value,category:$('category').value,sets:$('sets').value?Number($('sets').value):'',reps:$('reps').value?Number($('reps').value):'',notes:$('notes').value.trim(),updatedAt:now};
  const years=new Set([date.slice(0,4)]);
  if(editingId){
    state.entries = state.entries.map(e=>{ if(e.id!==editingId) return e; years.add(e.date.slice(0,4)); return {...e,...base}; });
  } else state.entries.push({id:uid(),createdAt:now,...base});
  const wasEditing=!!editingId; resetForm(); commit([...years]);
  toast(wasEditing ? 'Medição atualizada.' : wasPR ? 'Novo recorde pessoal!' : 'Medição salva.');
  if(!wasEditing && !openKey){ go(returnTab || 'painel'); }
  returnTab = null;
});
$('cancelEdit').addEventListener('click', resetForm);
$('unit').addEventListener('change', ()=>{ $('customUnitWrap').classList.toggle('hidden',$('unit').value!=='outro'); updateCtx(); });
$('name').addEventListener('change', autoFromName);
$('name').addEventListener('input', updateCtx);
$('value').addEventListener('input', updateCtx);
$('customUnit').addEventListener('input', updateCtx);

function startEdit(id){
  const e=state.entries.find(x=>x.id===id); if(!e) return;
  closeDetail(); go('registrar');
  editingId=e.id; $('date').value=e.date; $('category').value=e.category; $('name').value=e.name; $('value').value=e.value; setUnit(e.unit);
  $('sets').value=e.sets; $('reps').value=e.reps; $('notes').value=e.notes;
  $('formTitle').textContent='Editar medição'; $('saveBtn').textContent='Salvar alterações'; $('cancelEdit').classList.remove('hidden');
  $('recentWrap').classList.add('hidden'); updateCtx();
}
function deleteEntry(id){
  const e=state.entries.find(x=>x.id===id); if(!e) return;
  state.entries=state.entries.filter(x=>x.id!==id); state.deleted.push(id); commit([e.date.slice(0,4)]);
  toast('Medição excluída.', ()=>{ state.deleted=state.deleted.filter(x=>x!==id); state.entries.push({...e,updatedAt:Date.now()}); commit([e.date.slice(0,4)]); toast('Restaurada.'); });
}

/* ---------- navegação e eventos ---------- */
let curTab = 'hoje';
function moveTabInd(){
  const t=document.querySelector('.tab[aria-selected="true"]'), ind=document.querySelector('.tab-ind'); if(!ind) return;
  ind.classList.toggle('off', !t); if(!t) return;
  ind.style.width = t.offsetWidth+'px'; ind.style.transform = `translateX(${t.offsetLeft}px)`;
}
function go(tab){
  curTab = tab;
  document.querySelectorAll('.tab').forEach(t=>t.setAttribute('aria-selected', t.dataset.tab===tab));
  document.querySelectorAll('.view').forEach(v=>v.classList.toggle('on', v.id==='v-'+tab));
  moveTabInd(); showOv('menuOv',false);
  try{ history.replaceState(null,'','#'+tab); }catch{}
  window.scrollTo({top:0,behavior:reduceMotion?'auto':'smooth'});
  requestAnimationFrame(()=>{ document.querySelectorAll('#v-'+tab+' .deck').forEach(d=>{ if(d._count) layoutDeck(d,d._active); }); revealIn('#v-'+tab); });
  if(tab==='registrar' && !editingId) setTimeout(()=>{ if(!$('name').value) $('name').focus({preventScroll:true}); },250);
}
/* entrada suave dos painéis */
const io = 'IntersectionObserver' in window && !reduceMotion ? new IntersectionObserver(es=>es.forEach(en=>{ if(en.isIntersecting){ en.target.classList.add('in'); io.unobserve(en.target); } }),{rootMargin:'0px 0px -40px 0px'}) : null;
function revealIn(sel){ if(!io) return; document.querySelectorAll(sel+' .panel:not(.in)').forEach((p,i)=>{ p.classList.add('reveal'); p.style.transitionDelay=Math.min(i*60,240)+'ms'; io.observe(p); }); }
/* brilho que segue o mouse nos cartões */
document.addEventListener('pointermove', e=>{ const c=e.target.closest && e.target.closest('.card'); if(c){ const r=c.getBoundingClientRect(); c.style.setProperty('--mx', ((e.clientX-r.left)/r.width*100).toFixed(1)+'%'); } }, {passive:true});
/* atalhos */
function openSearch(){ showOv('menuOv',false); go('historico'); setTimeout(()=>$('search').focus(),300); }
$('searchBtn').addEventListener('click', openSearch);
$('menuSearch').addEventListener('click', openSearch);
$('menuBtn').addEventListener('click', ()=>showOv('menuOv',true));
$('menuOv').addEventListener('click', e=>{ if(e.target===$('menuOv') || e.target.closest('[data-close-menu]')) showOv('menuOv',false); });
document.addEventListener('keydown', e=>{
  if(e.ctrlKey||e.metaKey||e.altKey) return;
  const tag=(e.target.tagName||'').toLowerCase(); if(tag==='input'||tag==='textarea'||tag==='select'||e.target.isContentEditable) return;
  if(document.querySelector('.overlay.on:not(#menuOv)')) return;
  const map={'1':'hoje','2':'diario','3':'treino','4':'painel','5':'perfil','6':'historico','7':'dados','8':'plano','9':'corpo','n':'registrar','N':'registrar'};
  if(map[e.key]){ e.preventDefault(); go(map[e.key]); }
  else if(e.key==='/'){ e.preventDefault(); openSearch(); }
  else if(e.key==='?'){ e.preventDefault(); showOv('menuOv',true); }
});
document.querySelector('.tabs').addEventListener('click', e=>{ const t=e.target.closest('.tab'); if(t){ if(editingId && t.dataset.tab!=='registrar') resetForm(); go(t.dataset.tab); } });
document.addEventListener('click', e=>{
  const t=e.target.closest('[data-plan],[data-quick],[data-open],[data-area],[data-fill],[data-edit],[data-del],[data-goto],[data-close]'); if(!t) return;
  if(t.dataset.plan){ const p=JSON.parse(t.dataset.plan); prefillSpec(p); returnTab='plano'; go('registrar'); setTimeout(()=>$('value').focus(),250); return; }
  if(t.dataset.goto){ e.preventDefault(); closeDetail(); go(t.dataset.goto); return; }
  if(t.hasAttribute('data-close')){ closeDetail(); return; }
  if(t.dataset.quick){ e.stopPropagation(); const k=decodeURIComponent(t.dataset.quick); closeDetail(); prefill(k); go('registrar'); setTimeout(()=>$('value').focus(),250); return; }
  if(t.dataset.fill){ prefill(decodeURIComponent(t.dataset.fill)); $('value').focus(); return; }
  if(t.dataset.area!==undefined && t.classList.contains('chip')){ areaFilter=t.dataset.area; render(); return; }
  if(t.dataset.edit){ startEdit(t.dataset.edit); return; }
  if(t.dataset.del){ const id=t.dataset.del; ask('Excluir medição?','Você poderá desfazer logo em seguida.','Excluir').then(ok=>{ if(ok) deleteEntry(id); }); return; }
  if(t.dataset.open){ openDetail(decodeURIComponent(t.dataset.open)); }
});
document.addEventListener('keydown', e=>{
  if(e.key==='Escape'){ if($('confirmOv').classList.contains('on')) $('cfNo').click(); else if($('menuOv').classList.contains('on')) showOv('menuOv',false); else if(openKey) closeDetail(); }
  if(e.key==='Enter' && e.target.classList && e.target.classList.contains('card')) openDetail(decodeURIComponent(e.target.dataset.open));
});
$('detailOv').addEventListener('click', e=>{ if(e.target===$('detailOv')) closeDetail(); });
$('dDir').addEventListener('click', e=>{ const b=e.target.closest('[data-dir]'); if(b && openKey) setMeta(openKey,{direction:b.dataset.dir}); });
$('dGoalSave').addEventListener('click', ()=>{ const v=$('dGoal').value; if(v===''||!Number.isFinite(Number(v))){ toast('Digite um número para a meta.'); return; } setMeta(openKey,{goal:Number(v)}); $('dGoal').blur(); toast('Meta salva.'); });
$('dGoalClear').addEventListener('click', ()=>{ setMeta(openKey,{goal:null}); $('dGoal').value=''; toast('Meta removida.'); });
$('dAdd').addEventListener('click', ()=>{ const k=openKey; closeDetail(); prefill(k); go('registrar'); setTimeout(()=>$('value').focus(),250); });
$('filter').addEventListener('change', e=>{ histFilter=e.target.value; render(); });
let st; $('search').addEventListener('input', e=>{ clearTimeout(st); st=setTimeout(()=>{ histSearch=e.target.value; render(); },150); });

/* ---------- confirmação e toast ---------- */
function ask(title,text,yes='Confirmar'){
  return new Promise(res=>{
    $('cfTitle').textContent=title; $('cfText').textContent=text; $('cfYes').textContent=yes; showOv('confirmOv',true);
    const done=v=>{ showOv('confirmOv',false); $('cfYes').onclick=$('cfNo').onclick=null; res(v); };
    $('cfYes').onclick=()=>done(true); $('cfNo').onclick=()=>done(false);
  });
}
let tt; function toast(msg, undo){
  $('toastMsg').textContent=msg; const b=$('toastBtn'); b.classList.toggle('hidden',!undo);
  b.onclick = undo ? ()=>{ $('toast').classList.remove('show'); undo(); } : null;
  $('toast').classList.add('show'); clearTimeout(tt); tt=setTimeout(()=>$('toast').classList.remove('show'), undo?5000:2400);
}

/* ---------- backup ---------- */
function backupJSON(){ return JSON.stringify({app:'Projeto ATLAS — Diário de evolução',version:3,exportedAt:new Date().toISOString(),entries:state.entries,metrics:state.metrics,perfil:state.perfil,refeicoes:state.refeicoes,alimentos:state.alimentos,combos:state.combos,agua:state.agua,metasHist:state.metasHist,modelos:state.modelos,treinos:state.treinos,hotspots:state.hotspots},null,2); }
async function download(filename, text, type){
  try{
  }catch(err){ if(err && /declin|cancel|reject/i.test(String(err.code||err.message||''))) return false; }
  try{ const url=URL.createObjectURL(new Blob([text],{type})); const a=document.createElement('a'); a.href=url; a.download=filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1500); return true; }
  catch{ toast('Download bloqueado aqui — use “Copiar backup”.'); return false; }
}
function markBackup(){ state.lastBackup=new Date().toISOString(); commit([]); }
$('exportBtn').addEventListener('click', async ()=>{ if(!state.entries.length && !state.refeicoes.length){ toast('Ainda não há dados.'); return; } if(await download(`atlas-backup-${todayISO()}.json`, backupJSON(), 'application/json')){ markBackup(); toast('Backup gerado.'); } });
$('csvBtn').addEventListener('click', async ()=>{
  if(!state.entries.length){ toast('Ainda não há dados.'); return; }
  const q=SEC.csvCell;
  const lines=[['data','indicador','area','resultado','unidade','series','repeticoes','observacoes'].join(';'),
    ...state.entries.slice().sort((a,b)=>a.date.localeCompare(b.date)).map(e=>[e.date,e.name,e.category,String(e.value).replace('.',','),e.unit,e.sets,e.reps,e.notes].map(q).join(';'))];
  if(await download(`atlas-evolucao-${todayISO()}.csv`, '﻿'+lines.join('\r\n'), 'text/csv;charset=utf-8')) toast('Planilha gerada.');
});
$('copyBtn').addEventListener('click', async ()=>{
  if(!state.entries.length && !state.refeicoes.length){ toast('Ainda não há dados.'); return; }
  try{ await navigator.clipboard.writeText(backupJSON()); markBackup(); toast('Backup copiado. Cole num e-mail ou nota.'); }
  catch{ $('pasteWrap').classList.remove('hidden'); $('pasteArea').value=backupJSON(); $('pasteArea').select(); toast('Selecionei o texto — copie manualmente.'); }
});
function importText(text){
  let data; try{ data=SEC.safeParse(text); }catch(err){ toast(err && err.message==='too_large' ? 'Arquivo grande demais (máx. 5 MB).' : 'Arquivo inválido: não é um JSON.'); return; }
  const list = Array.isArray(data)?data:(data && Array.isArray(data.entries) ? data.entries : []);
  if(list.length > SEC.LIMITS.importEntries){ toast('Backup com medições demais para importar.'); return; }
  const incoming = list.map(sanitizeEntry).filter(Boolean);
  const mealsIn = data && !Array.isArray(data) ? SEC.sanitizeRefeicoes(data.refeicoes) : [];
  if(!incoming.length && !mealsIn.length){ toast('Nenhuma medição ou refeição válida encontrada.'); return; }
  const ids=new Set(state.entries.map(e=>e.id)); const sig=e=>`${e.date}|${keyOf(e.name,e.unit)}|${e.value}`; const sigs=new Set(state.entries.map(sig));
  const fresh = incoming.filter(e=>!ids.has(e.id) && !sigs.has(sig(e)));
  const dup = incoming.length-fresh.length;
  ask('Importar backup?', `${fresh.length} medição(ões) nova(s)${mealsIn.length?` · ${mealsIn.length} refeição(ões)`:''}${dup?` · ${dup} repetida(s) serão ignoradas`:''}. Seus registros atuais são mantidos.`, 'Importar').then(ok=>{
    if(!ok) return;
    const del=new Set(fresh.map(e=>e.id)); state.deleted=state.deleted.filter(x=>!del.has(x));
    state.entries.push(...fresh);
    if(data && !Array.isArray(data)){ const ids2=new Set(state.refeicoes.map(m=>m.id)); SEC.sanitizeRefeicoes(data.refeicoes).forEach(m=>{ if(!ids2.has(m.id)) state.refeicoes.push(m); }); const nomes=new Set(state.alimentos.map(a=>a.nome.toLowerCase())); SEC.sanitizeAlimentos(data.alimentos).forEach(a=>{ if(!nomes.has(a.nome.toLowerCase())) state.alimentos.push(a); }); const cn=new Set(state.combos.map(c=>c.nome.toLowerCase())); SEC.sanitizeCombos(data.combos).forEach(c=>{ if(!cn.has(c.nome.toLowerCase())) state.combos.push(c); }); const mh=new Set(state.metasHist.map(h=>h.desde)); SEC.sanitizeMetasHist(data.metasHist).forEach(h=>{ if(!mh.has(h.desde)) state.metasHist.push(h); }); state.metasHist=SEC.sanitizeMetasHist(state.metasHist); const ag=SEC.sanitizeAgua(data.agua); for(const d of Object.keys(ag)) if(!(d in state.agua)) state.agua[d]=ag[d]; }
    if(data && !Array.isArray(data) && !state.perfil){ const pf=SEC.sanitizePerfil(data.perfil); if(pf) state.perfil=pf; }
    if(data && !Array.isArray(data)) Object.entries(SEC.sanitizeMetrics(data.metrics)).forEach(([k,v])=>{ if(!state.metrics[k]) state.metrics[k]=v; });
    commit([...new Set(fresh.map(e=>e.date.slice(0,4)))]); $('pasteArea').value=''; $('pasteWrap').classList.add('hidden');
    toast(`${fresh.length} medição(ões) importada(s).`);
  });
}
$('importFile').addEventListener('change', async ev=>{ const f=ev.target.files[0]; ev.target.value=''; if(!f) return; if(f.size>SEC.LIMITS.importBytes){ toast('Arquivo grande demais (máx. 5 MB).'); return; } importText(await f.text()); });
$('pasteToggle').addEventListener('click', ()=>$('pasteWrap').classList.toggle('hidden'));
$('pasteImport').addEventListener('click', ()=>{ const t=$('pasteArea').value.trim(); if(t) importText(t); });
$('exampleBtn').addEventListener('click', async ()=>{
  if(state.entries.length && !(await ask('Adicionar exemplos?','Serão somados aos seus dados atuais.','Adicionar'))) return;
  const d=n=>new Date(ts(todayISO())-n*DAY).toISOString().slice(0,10); const now=Date.now();
  const S=[['Peso corporal','Corpo','kg',[63,63.8,64.5,65]],['Leg press','Força','kg',[40,50,60,70],3,10],['Barra simples','Força','kg',[20,22,26,30],3,10],['Caminhada','Cardiorrespiratório','min',[20,25,32,40]],['Prancha','Mobilidade','s',[20,30,45,60]],['Trilha','Trilha / outdoor','km',[1,2,3.5,5]]];
  S.forEach(([name,category,unit,vals,sets,reps])=>vals.forEach((v,i)=>state.entries.push({id:uid(),date:d((3-i)*20),name,category,unit,value:v,sets:sets||'',reps:reps||'',notes:'Exemplo fictício — exclua quando começar.',createdAt:now+i,updatedAt:now})));
  commit([...new Set(state.entries.map(e=>e.date.slice(0,4)))]); go('painel'); toast('Exemplos adicionados.');
});
$('deleteAllBtn').addEventListener('click', async ()=>{
  if(!state.entries.length){ toast('Não há dados para apagar.'); return; }
  if(!(await ask('Apagar tudo?','Todas as medições e metas serão removidas deste aparelho. Baixe um backup antes se quiser guardá-las.','Apagar tudo'))) return;
  const years=[...new Set(state.entries.map(e=>e.date.slice(0,4)))];
  state.deleted.push(...state.entries.map(e=>e.id)); state.entries=[]; state.metrics={}; resetForm(); commit(years); toast('Todos os dados foram apagados.');
});

$('logoutBtn').addEventListener('click', async ()=>{ try{ await fetch('/api/logout',{method:'POST',credentials:'same-origin'}); }catch{} location.replace('/login.html'); });

/* ---------- início ---------- */
state = loadLocal();
initModules(); fillCategories(); resetForm(); setPill(localOK?'local':'nostore'); render();
const startTab = (location.hash||'').slice(1); go(['hoje','plano','diario','treino','corpo','painel','registrar','perfil','historico','dados'].includes(startTab) ? startTab : 'hoje');
if(document.fonts && document.fonts.ready) document.fonts.ready.then(moveTabInd);
})();
