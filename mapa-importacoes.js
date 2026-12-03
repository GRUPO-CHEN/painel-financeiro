// Mapa das importações em PDF: cada processo em aberto posicionado pela etapa, mais a tabela por data de chegada.
// Carregado só quando alguém clica em "Mapa das importações (PDF)" (importacoes.html). Não grava nada.
//  • Em produção: na cidade do fornecedor · Saiu do fornecedor: no porto/aeroporto de origem
//  • Embarcou: em alto-mar (ou no ar), na rota até Santos (marítimo) ou Guarulhos (aéreo), proporcional ao tempo até a chegada prevista
//  • Chegou: no porto/aeroporto de destino · Nacionalizado (numerário pago): a caminho da Feromax · Entregue: na Feromax
// O desenho usa d3 + o contorno dos países (world-atlas), baixados na hora.
(function (g) {
'use strict';

const LIBS = {
  d3: 'https://cdnjs.cloudflare.com/ajax/libs/d3/7.9.0/d3.min.js',
  topo: 'https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/dist/topojson-client.min.js',
  jspdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  auto: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js',
  mundo: 'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json',
};
function script(src) {
  return new Promise((ok, erro) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => erro(new Error('não carregou ' + src)); document.head.appendChild(s); });
}
let MUNDO = null;
async function preparar(soDesenho) {
  if (!g.d3) await script(LIBS.d3);
  if (!g.topojson) await script(LIBS.topo);
  if (!soDesenho) {
    if (!g.jspdf) await script(LIBS.jspdf);
    if (!g.jspdf.jsPDF.API.autoTable) await script(LIBS.auto);
  }
  if (!MUNDO) { const t = await fetch(LIBS.mundo).then(r => { if (!r.ok) throw new Error('mapa do mundo indisponível'); return r.json(); }); MUNDO = g.topojson.feature(t, t.objects.countries); }
}

// ---------------- onde fica cada lugar (lat, lon) ----------------
const FEROMAX = { nome: 'Feromax · Rua Paraupava, 108', lat: -23.5565, lon: -46.5655 };
const LUGARES = {
  // China: portos, aeroportos e cidades industriais
  'shanghai': [31.23, 121.47], 'pvg': [31.15, 121.8], 'ningbo': [29.87, 121.54], 'zhoushan': [30.0, 122.1], 'shenzhen': [22.54, 114.06], 'yantian': [22.57, 114.27],
  'shekou': [22.48, 113.91], 'szx': [22.64, 113.81], 'guangzhou': [23.13, 113.26], 'can': [23.39, 113.3], 'nansha': [22.75, 113.6], 'huangpu': [23.1, 113.45], 'foshan': [23.02, 113.12],
  'dongguan': [23.02, 113.75], 'zhongshan': [22.52, 113.39], 'zhuhai': [22.27, 113.58], 'jiangmen': [22.58, 113.08], 'huizhou': [23.11, 114.42], 'shantou': [23.35, 116.68],
  'xiamen': [24.48, 118.09], 'xmn': [24.54, 118.13], 'fuzhou': [26.07, 119.3], 'quanzhou': [24.87, 118.68], 'jinjiang': [24.78, 118.55],
  'qingdao': [36.07, 120.38], 'tao': [36.36, 120.09], 'weifang': [36.71, 119.16], 'yantai': [37.46, 121.45], 'jinan': [36.65, 117.12], 'rizhao': [35.42, 119.53],
  'linyi': [35.1, 118.36], 'zibo': [36.81, 118.05], 'dezhou': [37.43, 116.36], 'liaocheng': [36.45, 115.98], 'weihai': [37.51, 122.12], 'binzhou': [37.38, 117.97],
  'tianjin': [39.13, 117.2], 'tsn': [39.12, 117.35], 'beijing': [39.9, 116.4], 'pek': [40.08, 116.6], 'pkx': [39.51, 116.41], 'dalian': [38.91, 121.6], 'shenyang': [41.8, 123.43],
  'hangzhou': [30.27, 120.15], 'hgh': [30.23, 120.43], 'yiwu': [29.31, 120.08], 'jinhua': [29.08, 119.65], 'yongkang': [28.89, 120.04], 'wenzhou': [28.0, 120.67],
  'taizhou': [28.66, 121.42], 'huangyan': [28.65, 121.26], 'cixi': [30.17, 121.27], 'yuyao': [30.04, 121.15], 'shaoxing': [30.0, 120.58], 'jiaxing': [30.75, 120.76],
  'huzhou': [30.89, 120.09], 'suzhou': [31.3, 120.62], 'kunshan': [31.38, 120.98], 'wuxi': [31.49, 120.31], 'changzhou': [31.81, 119.97], 'nanjing': [32.06, 118.8],
  'nantong': [31.98, 120.89], 'yangzhou': [32.39, 119.41], 'hefei': [31.82, 117.23], 'wuhan': [30.59, 114.3], 'changsha': [28.23, 112.94], 'zhengzhou': [34.75, 113.62],
  'xian': [34.34, 108.94], 'chengdu': [30.57, 104.07], 'ctu': [30.58, 103.95], 'chongqing': [29.56, 106.55], 'shijiazhuang': [38.04, 114.51], 'cangzhou': [38.3, 116.84],
  'baoding': [38.87, 115.46], 'hengshui': [37.74, 115.67], 'handan': [36.6, 114.49], 'tangshan': [39.63, 118.18], 'xingtai': [37.07, 114.5], 'langfang': [39.54, 116.68],
  'hong kong': [22.32, 114.17], 'hongkong': [22.32, 114.17], 'kowloon': [22.32, 114.18], 'ezhou': [30.39, 114.89], 'nanchang': [28.68, 115.86], 'hkg': [22.31, 113.92], 'macau': [22.2, 113.55],
  // províncias (quando só se sabe a província): a capital ou o polo industrial
  'zhejiang': [30.27, 120.15], 'guangdong': [23.13, 113.26], 'jiangsu': [32.06, 118.8], 'shandong': [36.65, 117.12], 'hebei': [38.04, 114.51], 'fujian': [26.07, 119.3],
  'henan': [34.75, 113.62], 'anhui': [31.82, 117.23], 'hubei': [30.59, 114.3], 'hunan': [28.23, 112.94], 'liaoning': [41.8, 123.43], 'sichuan': [30.57, 104.07],
  // Taiwan
  'taipei': [25.03, 121.56], 'new taipei': [25.01, 121.46], 'xinzhuang': [25.04, 121.45], 'hsinchuang': [25.04, 121.45], 'taoyuan': [24.99, 121.3], 'tpe': [25.08, 121.23],
  'keelung': [25.13, 121.74], 'hsinchu': [24.8, 120.97], 'taichung': [24.15, 120.67], 'changhua': [24.08, 120.54], 'tainan': [22.99, 120.21], 'kaohsiung': [22.62, 120.3], 'khh': [22.58, 120.35],
  // outros
  'tokyo': [35.68, 139.69], 'osaka': [34.69, 135.5], 'busan': [35.18, 129.08], 'seoul': [37.57, 126.98], 'incheon': [37.46, 126.44], 'singapore': [1.29, 103.85],
  'ho chi minh': [10.82, 106.63], 'hanoi': [21.03, 105.85], 'bangkok': [13.76, 100.5], 'mumbai': [19.08, 72.88], 'chennai': [13.08, 80.27], 'dubai': [25.2, 55.27],
  'istanbul': [41.01, 28.98], 'hamburg': [53.55, 9.99], 'rotterdam': [51.92, 4.48], 'antwerp': [51.22, 4.4], 'genova': [44.41, 8.93], 'genoa': [44.41, 8.93], 'milan': [45.46, 9.19],
  'milano': [45.46, 9.19], 'frankfurt': [50.11, 8.68], 'munich': [48.14, 11.58], 'new york': [40.71, -74.0], 'miami': [25.76, -80.19], 'houston': [29.76, -95.37], 'los angeles': [34.05, -118.24], 'los alamitos': [33.8, -118.07], 'long beach': [33.77, -118.19],
  // Brasil
  'santos': [-23.96, -46.3], 'guarulhos': [-23.43, -46.47], 'gru': [-23.43, -46.47], 'viracopos': [-23.0, -47.13], 'vcp': [-23.0, -47.13], 'campinas': [-23.0, -47.13],
  'sao paulo': [-23.55, -46.63], 'itajai': [-26.91, -48.66], 'navegantes': [-26.88, -48.65], 'paranagua': [-25.52, -48.51], 'rio de janeiro': [-22.9, -43.2], 'galeao': [-22.81, -43.25],
};
const PAISES = {
  'china': [31.0, 117.0], 'taiwan': [24.0, 120.9], 'hong kong': [22.32, 114.17], 'japao': [36, 138], 'japan': [36, 138], 'coreia': [36.5, 127.8], 'korea': [36.5, 127.8],
  'vietna': [16, 107], 'vietnam': [16, 107], 'india': [21, 78], 'alemanha': [51, 10], 'germany': [51, 10], 'italia': [43, 12], 'italy': [43, 12], 'espanha': [40, -4],
  'franca': [46.5, 2.5], 'estados unidos': [39, -98], 'eua': [39, -98], 'usa': [39, -98], 'turquia': [39, 35], 'tailandia': [15, 101], 'malasia': [3, 102], 'singapura': [1.29, 103.85], 'singapore': [1.29, 103.85],
};
// porto / aeroporto de saída quando o processo não diz
const SAIDA_PADRAO = { china: { m: 'shanghai', a: 'pvg' }, taiwan: { m: 'kaohsiung', a: 'tpe' }, 'hong kong': { m: 'hong kong', a: 'hkg' } };
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const CHAVES = Object.keys(LUGARES).sort((a, b) => b.length - a.length);
function achar(texto) {
  const t = ' ' + norm(texto) + ' ';
  if (t.trim().length < 3) return null;
  for (const k of CHAVES) if (t.includes(' ' + k + ' ')) return { lat: LUGARES[k][0], lon: LUGARES[k][1], nome: k };
  return null;
}
const pontoPais = pais => { const k = norm(pais); const v = PAISES[k]; return v ? { lat: v[0], lon: v[1], nome: pais, aprox: true } : null; };

// rota marítima da Ásia para o Brasil: Mar do Sul da China, Singapura, Índico, Cabo da Boa Esperança, Atlântico
const VIA_ASIA_MAR = [[10, 112], [1.2, 104.2], [-8, 88], [-28, 50], [-36, 20], [-30, -12]];
const VIA_EUROPA_MAR = [[36, -6.5], [25, -18], [0, -28]];
const VIA_ASIA_AR = [[25.25, 55.36], [10, 0]];
function rota(orig, dest, aereo) {
  const pts = [[orig.lat, orig.lon]];
  if (orig.lon > 60) pts.push(...(aereo ? VIA_ASIA_AR : VIA_ASIA_MAR));
  else if (orig.lon > -30 && orig.lat > 20 && !aereo) pts.push(...VIA_EUROPA_MAR);
  pts.push([dest.lat, dest.lon]);
  return pts;
}
// ponto a uma fração t do caminho (distância em graus, suficiente para o desenho)
function aoLongo(pts, t) {
  const seg = []; let tot = 0;
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); tot += d; }
  let alvo = tot * Math.max(0, Math.min(1, t));
  for (let i = 0; i < seg.length; i++) {
    if (alvo <= seg[i] || i === seg.length - 1) { const f = seg[i] ? Math.min(1, alvo / seg[i]) : 0; return { lat: pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, lon: pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f }; }
    alvo -= seg[i];
  }
  return { lat: pts[pts.length - 1][0], lon: pts[pts.length - 1][1] };
}
const diasEntre = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);

// ---------------- etapa e posição de cada processo ----------------
const ETAPAS = {
  producao: { nome: 'Em produção', cor: '#8a5cd1' },
  porto: { nome: 'No porto / aeroporto de origem', cor: '#d9971a' },
  transito: { nome: 'Embarcado (a caminho)', cor: '#2c6fbb' },
  chegou: { nome: 'Chegou · nacionalizando', cor: '#e2621b' },
  rota_sp: { nome: 'Nacionalizado · a caminho da Feromax', cor: '#2f8f5b' },
  entregue: { nome: 'Na Feromax (falta fechar)', cor: '#7a8394' },
};
// x = { p, forn: {pais, cidade}, numerarioPago: bool, hoje }
function posicionar(x) {
  const { p, forn, hoje } = x;
  const aereo = /a[eé]reo|courier|dhl|fedex|ups/i.test(p.modal || '');
  const paisK = norm(forn.pais);
  const fabrica = achar(forn.cidade) || achar(p.fornecedor) || achar(p.porto_origem) || pontoPais(forn.pais) || { lat: 31, lon: 117, aprox: true };
  const padrao = SAIDA_PADRAO[paisK] && SAIDA_PADRAO[paisK][aereo ? 'a' : 'm'];
  const saida = achar(p.porto_origem) || (aereo && achar(forn.cidade)) || (padrao && { ...achar(padrao) }) || fabrica;
  const dest = achar(p.porto_destino) || (aereo ? { lat: -23.43, lon: -46.47, nome: 'guarulhos' } : { lat: -23.96, lon: -46.3, nome: 'santos' });
  const eta = p.cp_chegada_ef || p.cp_chegada_prev || p.previsao_chegada || null;
  const emb = p.cp_embarque_ef;
  let k, pos, t = null, detalhe = '';
  if (p.cp_estoque_ef) { k = 'entregue'; pos = FEROMAX; detalhe = 'entregue em ' + p.cp_estoque_ef.split('-').reverse().join('/'); }
  else if ((p.cp_chegada_ef || p.data_di) && (p.cp_numerario_ef || x.numerarioPago)) {
    k = 'rota_sp';
    const ini = p.cp_numerario_ef || p.data_di || p.cp_chegada_ef, fim = p.cp_estoque_prev;
    t = fim && fim > ini ? Math.max(0.15, Math.min(0.9, diasEntre(ini, hoje) / Math.max(1, diasEntre(ini, fim)))) : 0.5;
    pos = { lat: dest.lat + (FEROMAX.lat - dest.lat) * t, lon: dest.lon + (FEROMAX.lon - dest.lon) * t };
    detalhe = fim ? 'entrega prevista ' + fim.split('-').reverse().join('/') : 'numerário pago';
  } else if (p.cp_chegada_ef || p.data_di) { k = 'chegou'; pos = dest; detalhe = p.data_di ? 'DUIMP ' + p.data_di.split('-').reverse().join('/') : 'aguardando DUIMP'; }
  else if (emb) {
    k = 'transito';
    const total = eta ? diasEntre(emb, eta) : 0;
    t = total > 0 ? diasEntre(emb, hoje) / total : 0.5;
    const atrasado = eta && hoje > eta;
    t = Math.max(0.04, Math.min(0.96, t));
    pos = aoLongo(rota(saida, dest, aereo), t);
    detalhe = eta ? (atrasado ? `chegada prevista ${eta.split('-').reverse().join('/')} · atrasado` : `faltam ${diasEntre(hoje, eta)} dia(s)`) : 'sem previsão de chegada';
  } else if (p.cp_saida_ef) { k = 'porto'; pos = saida; detalhe = p.cp_embarque_prev ? 'embarque previsto ' + p.cp_embarque_prev.split('-').reverse().join('/') : 'aguardando embarque'; }
  else { k = 'producao'; pos = fabrica; detalhe = p.cp_saida_prev ? 'saída prevista ' + p.cp_saida_prev.split('-').reverse().join('/') : (p.cp_embarque_prev ? 'embarque previsto ' + p.cp_embarque_prev.split('-').reverse().join('/') : ''); }
  return { k, pos, t, detalhe, aereo, saida, dest, fabrica, eta, aprox: !!(k === 'producao' && fabrica.aprox) };
}

// ---------------- desenho ----------------
// base(it) = ponto [x, y] no desenho; quem cai no mesmo lugar é espalhado em espiral para todos os números ficarem visíveis
function marcadores(ctx, itens, base, raio) {
  const ocup = [];
  for (const it of itens) {
    const [x0, y0] = base(it); let x = x0, y = y0;
    for (let n = 0, ang = 0, r = 0; ocup.some(o => Math.hypot(o[0] - x, o[1] - y) < raio * 2.05) && n < 80; n++) {
      if (n % 6 === 0) r += raio * 2.1; ang += Math.PI / 3 + 0.35;
      x = x0 + Math.cos(ang) * r; y = y0 + Math.sin(ang) * r;
    }
    ocup.push([x, y]); it.xy = [x, y];
  }
  for (const it of itens) {
    const [x, y] = it.xy;
    ctx.beginPath(); ctx.arc(x, y, raio, 0, Math.PI * 2); ctx.fillStyle = ETAPAS[it.k].cor; ctx.fill();
    ctx.lineWidth = raio * 0.18; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.round(raio * 1.05)}px Helvetica, Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(it.n), x, y + raio * 0.06);
  }
}
function rotulo(ctx, txt, x, y, tam, cor, alinhar, peso) {
  ctx.font = `${peso || 600} ${tam}px Helvetica, Arial, sans-serif`; ctx.textAlign = alinhar || 'left'; ctx.textBaseline = 'middle';
  ctx.lineWidth = tam * 0.28; ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.strokeText(txt, x, y); ctx.fillStyle = cor || '#333'; ctx.fillText(txt, x, y);
}
const bonito = s => String(s || '').replace(/\b\w/g, c => c.toUpperCase());
const NO_BRASIL = ['chegou', 'rota_sp', 'entregue'];
// três partes: São Paulo ampliado (esquerda) · travessia encurtada (meio) · China e Taiwan ampliados (direita)
function desenharMapa(itens) {
  const d3 = g.d3, W = 2600, H = 1300, ctx0 = document.createElement('canvas');
  ctx0.width = W; ctx0.height = H; const ctx = ctx0.getContext('2d');
  const BR = [0, 800], MAR = [800, 1330], CN = [1330, W];
  const MAR_COR = '#e3eef9', TERRA = '#f4f2ee', TERRA_DEST = '#dfe4ee', BORDA = '#b5bdca';
  ctx.fillStyle = MAR_COR; ctx.fillRect(0, 0, W, H);
  const painel = (faixa, proj, destaque) => {
    const path = d3.geoPath(proj, ctx);
    ctx.save(); ctx.beginPath(); ctx.rect(faixa[0], 0, faixa[1] - faixa[0], H); ctx.clip();
    for (const f of MUNDO.features) { ctx.beginPath(); path(f); ctx.fillStyle = destaque.has(String(f.id)) ? TERRA_DEST : TERRA; ctx.fill(); ctx.lineWidth = 1.4; ctx.strokeStyle = BORDA; ctx.stroke(); }
    ctx.restore();
  };
  const mp = (lon0, lat0, lon1, lat1) => ({ type: 'MultiPoint', coordinates: [[lon0, lat0], [lon1, lat1]] });
  const pCN = d3.geoMercator().fitExtent([[CN[0] + 30, 40], [CN[1] - 30, H - 40]], mp(104.5, 20.5, 123.5, 41.5));
  const pBR = d3.geoMercator().fitExtent([[BR[0] + 40, 110], [BR[1] - 40, H - 40]], mp(-47.05, -24.2, -45.95, -23.2));
  painel(CN, pCN, new Set(['156', '158', '344']));
  painel(BR, pBR, new Set(['076']));
  // faixa do meio: a travessia, encurtada
  const grad = ctx.createLinearGradient(MAR[0], 0, MAR[1], 0); grad.addColorStop(0, '#d6e6f6'); grad.addColorStop(0.5, '#cfe1f4'); grad.addColorStop(1, '#d6e6f6');
  ctx.fillStyle = grad; ctx.fillRect(MAR[0], 0, MAR[1] - MAR[0], H);
  ctx.strokeStyle = '#9fb6cf'; ctx.lineWidth = 2; ctx.setLineDash([]);
  for (const x of [MAR[0], MAR[1]]) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  rotulo(ctx, 'TRAVESSIA', (MAR[0] + MAR[1]) / 2, 52, 30, '#4d6d91', 'center', 700);
  rotulo(ctx, '(distância encurtada: vale a proporção das datas)', (MAR[0] + MAR[1]) / 2, 88, 19, '#5f7a99', 'center', 400);
  const PT = { santos: pBR([-46.3, -23.96]), gru: pBR([-46.47, -23.43]), fx: pBR([FEROMAX.lon, FEROMAX.lat]) };
  const raias = { aereo: { y: H * 0.34, nome: 'Aéreo / courier → Guarulhos', fim: PT.gru }, mar: { y: H * 0.66, nome: 'Marítimo (Cabo da Boa Esperança) → Santos', fim: PT.santos } };
  const L = MAR[1] - MAR[0], xDe = t => MAR[1] - 30 - t * (L - 60);
  for (const r of Object.values(raias)) {
    ctx.setLineDash([16, 11]); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(31,78,180,.55)';
    ctx.beginPath(); ctx.moveTo(MAR[1] + 60, r.y); ctx.lineTo(MAR[0], r.y); ctx.lineTo(r.fim[0], r.fim[1]); ctx.stroke(); ctx.setLineDash([]);
    rotulo(ctx, r.nome, (MAR[0] + MAR[1]) / 2, r.y - 46, 21, '#1f4eb4', 'center');
    for (const t of [0, 0.25, 0.5, 0.75, 1]) { const x = xDe(t); ctx.beginPath(); ctx.moveTo(x, r.y - 9); ctx.lineTo(x, r.y + 9); ctx.lineWidth = 2.5; ctx.strokeStyle = '#7f97b5'; ctx.stroke();
      rotulo(ctx, t === 0 ? 'embarque' : t === 1 ? 'chegada' : `${t * 100}%`, x, r.y + 32, 17, '#5f7a99', 'center', 500); }
  }
  // rótulos dos países e lugares
  rotulo(ctx, 'CHINA', ...pCN([111.5, 34.5]), 64, '#9aa3b2', 'center', 700);
  rotulo(ctx, 'TAIWAN', pCN([121, 23.6])[0] + 70, pCN([121, 23.6])[1], 30, '#9aa3b2', 'left', 700);
  rotulo(ctx, 'BRASIL · São Paulo', (BR[0] + BR[1]) / 2, 52, 38, '#7f8898', 'center', 700);
  for (const [k, nome, dx, dy, al] of [['santos', 'Porto de Santos', 26, 30, 'left'], ['gru', 'Aeroporto de Guarulhos', 26, -30, 'left'], ['fx', 'Feromax', -125, -14, 'right']]) {
    const [x, y] = PT[k]; ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.fillStyle = k === 'fx' ? '#1f4eb4' : '#55606f'; ctx.fill();
    rotulo(ctx, nome, x + dx, y + dy, 28, k === 'fx' ? '#1f4eb4' : '#333', al);
  }
  rotulo(ctx, 'Rua Paraupava, 108', PT.fx[0] - 125, PT.fx[1] + 16, 20, '#1f4eb4', 'right', 500);
  ctx.setLineDash([12, 9]); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(47,143,91,.5)';
  for (const o of [PT.santos, PT.gru]) { ctx.beginPath(); ctx.moveTo(...o); ctx.lineTo(...PT.fx); ctx.stroke(); }
  ctx.setLineDash([]);
  // cidades e portos da China / Taiwan usados pelos processos
  const dentroCN = p => p.lon > 100 && p.lon < 126 && p.lat > 17 && p.lat < 44;
  const lugares = new Map();
  for (const it of itens) if (['producao', 'porto'].includes(it.k)) { const l = it.k === 'porto' ? it.saida : it.fabrica; if (l && l.nome && dentroCN(l) && !l.aprox) lugares.set(l.nome, l); }
  for (const l of lugares.values()) { const [x, y] = pCN([l.lon, l.lat]); ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fillStyle = '#6b7485'; ctx.fill(); rotulo(ctx, bonito(l.nome), x - 34, y + 30, 22, '#4a5363', 'right', 600); }
  // fora da China/Taiwan (EUA, Europa…): um quadro no alto da travessia
  const fora = itens.filter(it => ['producao', 'porto'].includes(it.k) && !dentroCN(it.pos));
  if (fora.length) rotulo(ctx, 'Outros países: ' + [...new Set(fora.map(it => bonito((it.k === 'porto' ? it.saida : it.fabrica).nome || it.forn.pais || '')))].join(', '), (MAR[0] + MAR[1]) / 2, 140, 18, '#5f7a99', 'center', 500);
  // marcadores
  const ondeX = it => {
    if (NO_BRASIL.includes(it.k)) return pBR([it.pos.lon, it.pos.lat]);
    if (it.k === 'transito') { const r = it.aereo ? raias.aereo : raias.mar; return [xDe(it.t), r.y]; }
    if (!dentroCN(it.pos)) return [(MAR[0] + MAR[1]) / 2, 185];
    return pCN([it.pos.lon, it.pos.lat]);
  };
  marcadores(ctx, itens, ondeX, 21);
  return { cv: ctx0, w: W, h: H };
}

// processos numerados pela ordem de chegada, com etapa e posição
const chegadaDe = x => x.p.cp_chegada_ef || x.p.cp_chegada_prev || x.p.previsao_chegada || '9999';
function montarItens(lista, hoje) {
  const itens = lista.map(x => ({ ...x, ...posicionar({ ...x, hoje }) }))
    .sort((a, b) => chegadaDe(a).localeCompare(chegadaDe(b)) || a.p.id - b.p.id);
  itens.forEach((it, i) => { it.n = i + 1; });
  return itens;
}
// para a tela: devolve o desenho (canvas) e os itens com a posição de cada número (it.xy, em pixels do desenho)
async function tela(lista, hoje) {
  await preparar(true);
  const itens = montarItens(lista, hoje), m = desenharMapa(itens);
  return { canvas: m.cv, itens, raio: 21, w: m.w, h: m.h };
}

// ---------------- PDF ----------------
// lista: [{ p, forn, numerarioPago, empresa, cliente }] · op: { titulo, sub, logo (dataURL), hoje }
async function gerarPdf(lista, op) {
  await preparar();
  const hoje = op.hoje;
  const chegada = chegadaDe;
  const itens = montarItens(lista, hoje);
  const m = desenharMapa(itens), img = { url: m.cv.toDataURL('image/jpeg', 0.9), w: m.w, h: m.h };
  const doc = new g.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), AZUL = [31, 78, 180];
  const cab = () => {
    if (op.logo) doc.addImage(op.logo, 'PNG', 10, 7, 40, 7.2);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(20); doc.text(op.titulo, W - 10, 11, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(90); doc.text(op.sub, W - 10, 16, { align: 'right' });
    doc.setDrawColor(...AZUL); doc.setLineWidth(0.4); doc.line(10, 19, W - 10, 19);
  };
  cab();
  const mw = W - 20, mh = mw * img.h / img.w;
  doc.addImage(img.url, 'JPEG', 10, 22, mw, mh);
  doc.setDrawColor(200); doc.setLineWidth(0.2); doc.rect(10, 22, mw, mh);
  {   // legenda e contagem, embaixo do mapa
    let x = 10, y = 22 + mh + 6;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(30); doc.text('Onde está cada importação', x, y); y += 5;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    const et = Object.entries(ETAPAS).filter(([k]) => k !== 'entregue' || itens.some(i => i.k === k));
    et.forEach(([k, e], i) => {
      const n = itens.filter(it => it.k === k).length, cx = x + (i % 3) * 62, cy = y + Math.floor(i / 3) * 5;
      const c = e.cor.match(/\w\w/g).map(h => parseInt(h, 16)); doc.setFillColor(...c); doc.circle(cx + 1.5, cy - 1, 1.6, 'F');
      doc.setTextColor(40); doc.text(`${e.nome}: ${n}`, cx + 5, cy);
    });
    doc.setFontSize(7); doc.setTextColor(110);
    const notas = ['Número no mapa = linha da tabela (ordem de chegada). Na travessia, a posição é a proporção do tempo entre o embarque e a chegada prevista (a distância foi encurtada).',
      'Marítimo chega em Santos; aéreo e courier em Guarulhos (ou o destino informado no processo). Nacionalizado (numerário pago) = a caminho da Feromax.',
      itens.some(i => i.aprox) ? 'Fornecedor sem cidade cadastrada: aparece no centro do país (cadastre a cidade em "Editar dados" do processo).' : ''].filter(Boolean);
    doc.text(notas, x + 192, 22 + mh + 6, { maxWidth: W - 10 - (x + 192) });
  }
  doc.addPage(); cab();
  const dm = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(2, 4) : '—';
  const head = ['Nº', 'Chegada', 'Empresa', ...(lista.some(x => x.cliente) ? ['Cliente'] : []), 'Fornecedor', 'Origem', 'Pedido', 'Modal', 'Onde está', 'Situação', 'Embarque', 'DUIMP'];
  const temCli = head.includes('Cliente');
  const body = itens.map(it => {
    const p = it.p, ch = p.cp_chegada_ef ? dm(p.cp_chegada_ef) : (chegada(it) !== '9999' ? dm(chegada(it)) + ' prev.' : 'sem data');
    const origem = [it.forn.cidade, it.forn.pais].filter(Boolean).join(' · ') + (p.porto_origem ? ` (porto ${p.porto_origem})` : '');
    return [it.n, ch, it.empresa, ...(temCli ? [p.cliente || ''] : []), p.fornecedor, origem || '—', p.pedido || '—', p.modal || '—', ETAPAS[it.k].nome, it.detalhe,
      p.cp_embarque_ef ? dm(p.cp_embarque_ef) : (p.cp_embarque_prev ? dm(p.cp_embarque_prev) + ' prev.' : '—'), p.data_di ? dm(p.data_di) : '—'];
  });
  doc.autoTable({
    startY: 23, margin: { left: 10, right: 10, top: 23, bottom: 12 }, head: [head], body,
    styles: { font: 'helvetica', fontSize: 7.4, cellPadding: 1.1, lineColor: [225, 228, 235], lineWidth: 0.1, valign: 'middle' },
    headStyles: { fillColor: AZUL, textColor: 255, fontStyle: 'bold' },
    columnStyles: { 0: { halign: 'center', cellWidth: 8, fontStyle: 'bold', textColor: 255 } },
    didParseCell: d => { if (d.section === 'body' && d.column.index === 0) { const c = ETAPAS[itens[d.row.index].k].cor.match(/\w\w/g).map(h => parseInt(h, 16)); d.cell.styles.fillColor = c; } },
  });
  const nP = doc.getNumberOfPages(), quando = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  for (let i = 1; i <= nP; i++) { doc.setPage(i); doc.setFontSize(7); doc.setTextColor(140); doc.text(`Grupo Feromax · Mapa das importações · gerado em ${quando}`, 10, H - 5); doc.text(`Página ${i} de ${nP}`, W - 10, H - 5, { align: 'right' }); }
  return { doc, itens };
}

const API = { gerarPdf, tela, montarItens, posicionar, achar, rota, aoLongo, ETAPAS, LUGARES };
g.MapaImportacoes = API;
if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
