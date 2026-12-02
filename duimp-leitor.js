// Leitura automática dos documentos da DUIMP / DI (extrato) e do relatório de despesas do despachante, e rateio por processo.
// Carregado só quando alguém clica em "Ler documentos da DUIMP" (importacoes.html). Não guarda nada: devolve os valores para conferência.
//  • PDF com texto: pdf.js. PDF sem texto (extrato desenhado/escaneado): OCR com tesseract.js, no próprio navegador.
//  • Rateio (mesmo método da calculadora / planilha de validação da DUIMP):
//      II, IPI, PIS, COFINS: o valor de cada adição · Siscomex e AFRMM: pelo valor aduaneiro (VMLD)
//      ICMS: base de cada adição "por dentro" pela alíquota, ajustado ao total pago
//      frete internacional (+ liberação) e frete nacional: por peso líquido · SDAS, armazenagem, despachante e outras: pela base do ICMS
(function (g) {
'use strict';

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/';
const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const V = '(\\d{1,3}(?:\\.\\d{3})*,\\d{2,}|\\d+,\\d{2,})';
const num = s => s == null || s === '' ? null : Number(String(s).replace(/\s/g, '').replace(/\./g, '').replace(',', '.'));
const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;

// ---------------- leitura do PDF ----------------
function script(src) {
  return new Promise((ok, erro) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => erro(new Error('não carregou ' + src)); document.head.appendChild(s); });
}
async function pdfLib() {
  if (!g.pdfjsLib) await script(PDFJS + 'pdf.min.js');
  g.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
  return g.pdfjsLib;
}
let ocrWorker = null;
async function ocr(canvas, aviso) {
  if (!g.Tesseract) await script(TESS);
  if (!ocrWorker) {
    aviso && aviso('preparando a leitura de imagem (OCR)…');
    ocrWorker = await g.Tesseract.createWorker('por');
    await ocrWorker.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
  }
  const { data } = await ocrWorker.recognize(canvas);
  return data.text;
}
// linhas a partir dos itens de texto do pdf.js (agrupa pela altura); "esquerda" = só a coluna da esquerda
function linhasDosItens(itens, largura, altura) {
  const pts = itens.filter(i => i.str && i.str.trim()).map(i => ({ x: i.transform[4], y: altura - i.transform[5], s: i.str }));
  pts.sort((a, b) => a.y - b.y || a.x - b.x);
  const grupos = [];
  for (const p of pts) { const g0 = grupos[grupos.length - 1]; if (g0 && Math.abs(g0.y - p.y) <= 3) g0.it.push(p); else grupos.push({ y: p.y, it: [p] }); }
  const junta = l => l.sort((a, b) => a.x - b.x).map(p => p.s.trim()).join(' ').replace(/\s+/g, ' ').trim();
  return { linhas: grupos.map(x => junta(x.it)), esquerda: grupos.map(x => junta(x.it.filter(p => p.x < largura * 0.55))).filter(Boolean) };
}
async function lerPdf(arquivo, aviso) {
  const lib = await pdfLib();
  const doc = await lib.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) }).promise;
  const paginas = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pg = await doc.getPage(n), vp = pg.getViewport({ scale: 1 });
    const tc = await pg.getTextContent();
    const temTexto = tc.items.some(i => /\d/.test(i.str || ''));
    if (temTexto) { paginas.push({ ...linhasDosItens(tc.items, vp.width, vp.height), ocr: false }); continue; }
    aviso && aviso(`${arquivo.name}: lendo a página ${n} de ${doc.numPages} pela imagem (OCR)…`);
    const vs = pg.getViewport({ scale: 3.4 }), cv = document.createElement('canvas');
    cv.width = Math.floor(vs.width); cv.height = Math.floor(vs.height);
    await pg.render({ canvasContext: cv.getContext('2d'), viewport: vs }).promise;
    const txt = await ocr(cv, aviso);
    const linhas = txt.split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    paginas.push({ linhas, esquerda: linhas, ocr: true });
  }
  return { nome: arquivo.name, paginas };
}
function tipoDoc(texto) {
  // DHL (courier): demonstrativo de impostos / recibo de liberação alfandegária (impostos e despesas num documento só)
  if (/RECIBO DE LIBERA[ÇC][ÃA]O ALFANDEG|Duty Invoice/i.test(texto) || (/DHL/i.test(texto) && /IMPOSTO IMPORTA[ÇC][ÃA]O/i.test(texto) && /TOTAL DOCUMENTO/i.test(texto))) return 'dhl';
  // frete internacional pago à parte (demonstrativo de despesas do agente de carga, ex.: JF Logística)
  if (/Demonstrativo de Despesas/i.test(texto) && /Frete/i.test(texto) && !/DUIMP|Adi[çc][ãa]o:/i.test(texto)) return 'frete';
  if (/Total das Despesas|Saldo a Receber|Servi[çc]os Prestados|RD\s*n/i.test(texto)) return 'despesas';
  if (/Adi[çc][ãa]o:|EXTRATO DA DECLARA|Declara[çc][ãa]o:|DUIMP/i.test(texto)) return 'duimp';
  return null;
}

// ---------------- extrato da DI / DUIMP ----------------
function lerExtrato(texto) {
  // o extrato novo (Portal Único) escreve "US $" e "R $"
  const t = texto.replace(/[ \t]+/g, ' ').replace(/US \$/g, 'US$').replace(/R \$/g, 'R$');
  const m = (re, i = 1) => { const x = t.match(re); return x ? x[i] : null; };
  const d = {
    numero: m(/Declara[çc][ãa]o:?\s*(\d{2}\s*\/?\s*[\d.]{6,}\s*-\s*\d)/i),
    data: m(/Data do Registro:?\s*(\d{2}\/\d{2}\/\d{4})/i),
    taxa: num(m(new RegExp('FOB\\.*:?\\s*\\d*\\s*-?\\s*USD\\s*US\\$\\s*(\\d+,\\d{3,})', 'i'))),
    peso: num(m(new RegExp('Peso L[ií]quido:?\\s*' + V + '\\s*Kg', 'i'))),
    vmle_usd: num(m(new RegExp('VMLE\\.*:?[^\\n]*?US\\$\\s*' + V, 'i'))),
    vmle_brl: num(m(new RegExp('VMLE\\.*:?[^\\n]*?R\\$\\s*' + V, 'i'))),
    frete_usd: num(m(new RegExp('Frete Internacional\\.*:?[^\\n]*?US\\$\\s*' + V, 'i'))),
    frete_brl: num(m(new RegExp('Frete Internacional\\.*:?[^\\n]*?R\\$\\s*' + V, 'i'))),
    va_brl: num(m(new RegExp('Vr\\.?\\s*Aduaneiro\\.*:?[^\\n]*?R\\$\\s*' + V, 'i'))),
    afrmm: num(m(new RegExp('AFRMM:?\\s*R\\$\\s*' + V, 'i'))),
    siscomex: num(m(new RegExp('SISCOMEX\\.*:?\\s*R\\$\\s*' + V, 'i'))),
    icms: num(m(new RegExp('\\bICMS\\.*:?\\s*R\\$\\s*' + V, 'i'))),
    icms_base: num(m(new RegExp('BASE DE C[ÁA]LCULO:?\\s*' + V, 'i'))),
    adicoes: [],
  };
  if (d.frete_usd == null) d.frete_usd = num(m(new RegExp('\\nFrete:?\\s*DOLAR[^\\n]*?' + V, 'i')));
  // extrato novo da DUIMP (Portal Único): número, data do registro, peso e os tributos pagos (resumo do despachante)
  if (!d.numero) d.numero = m(/Extrato da DUIMP\s+(\d{2}BR\d{9,11}-\d)/i);
  if (!d.data) d.data = m(/(\d{2}\/\d{2}\/\d{4}),?\s*Declara[çc][ãa]o registrada/i);
  if (d.peso == null) d.peso = num(m(new RegExp('Peso L[ií]quido \\(kg\\):[^\\n]*\\n[^\\n]*?(\\d+,\\d{3,})', 'i')));
  d.pago = {};
  for (const [k, re] of [['ii', '\\nII'], ['ipi', '\\nIPI'], ['pis', '\\nPIS'], ['cofins', '\\nCOFINS']]) {
    const v = num(m(new RegExp(re + '\\.{2,}:?\\s*R\\$\\s*' + V, 'i'))); if (v != null) d.pago[k] = v;
  }
  if (d.numero) d.numero = d.numero.replace(/\s/g, '');
  // taxa do dólar: se o OCR não pegou a linha de moedas, sai do VMLE ou do frete (R$ ÷ US$)
  if (!d.taxa && d.vmle_usd && d.vmle_brl) d.taxa = Math.round(d.vmle_brl / d.vmle_usd * 10000) / 10000;
  if (!d.taxa && d.frete_usd && d.frete_brl) d.taxa = Math.round(d.frete_brl / d.frete_usd * 10000) / 10000;
  // adições: "Adição: 26/0955608-9 / 001"
  const partes = t.split(/Adi[çc][ãa]o:?\s*[\d\/.\s-]+?\/\s*(\d{3})\b/i);
  for (let i = 1; i < partes.length; i += 2) {
    const c = partes[i + 1] || '', mm = (re, k = 1) => { const x = c.match(re); return x ? x[k] : null; };
    const sec = (titulo, rotAliq) => {
      const x = c.match(new RegExp(titulo + '[\\s\\S]*?' + rotAliq + '[^\\n]*?' + V + '\\s*%[\\s\\S]*?Valor a Recolher:?\\s*R\\$\\s*' + V, 'i'));
      return x ? { aliq: num(x[1]) / 100, valor: num(x[2]) } : { aliq: null, valor: null };
    };
    const itens = [];
    const reIt = new RegExp('Qtde:?\\s*' + V + '[^\\n]*?VUCV:?\\s*' + V + '[^\\n]*\\n\\s*([^\\n]+)', 'gi');
    let x; while ((x = reIt.exec(c))) { const desc = x[3].trim(); itens.push({ qtd: num(x[1]), vucv: num(x[2]), codigo: desc.split(/\s+-\s+/)[0].trim(), descricao: desc }); }
    const ii = sec('Imposto de Importa', 'Al[ií]quota'), ipi = sec('Produtos Industrializados', 'Al[ií]quota'),
      pis = sec('Pis\\s*\\/\\s*Pasep', 'Al[ií]quota'), cof = sec('\\nCofins', 'Al[ií]quota');
    d.adicoes.push({
      n: partes[i], exportador: (mm(/Nome:?\s*([^\n]+)/i) || '').trim(), ncm: mm(/NCM\s*:?\s*([\d.]{8,10})/i),
      vcmv: num(mm(new RegExp('VCMV:?\\s*' + V, 'i'))), peso: num(mm(new RegExp('Peso L[ií]quido da Adi[çc][ãa]o:?\\s*' + V, 'i'))),
      va: num(mm(new RegExp('Base de C[áa]lculo:?\\s*R\\$\\s*' + V, 'i'))),
      ii: ii.valor, ipi: ipi.valor, pis: pis.valor, cofins: cof.valor, aliq: { ii: ii.aliq, ipi: ipi.aliq, pis: pis.aliq, cofins: cof.aliq }, itens,
    });
  }
  // extrato novo: não tem adição nem tributo por item. Cada item vira uma linha; o valor aduaneiro sai do VMLE (pelo valor)
  // + frete e seguro (pelo peso), e os tributos são repartidos depois pelas alíquotas da estimativa (ajustados ao total pago)
  if (!d.adicoes.length && /:\s*Item\s+\d{5}/i.test(t)) {
    d.novo = true;
    const blocos = t.split(/Extrato da Duimp[^\n]*?:\s*Item\s+(\d{5})/i);
    for (let i = 1; i < blocos.length; i += 2) {
      const c = blocos[i + 1] || '';
      const depois = (rot, k = 1) => { const x = c.match(new RegExp(rot + '[^\\n]*\\n([^\\n]+)', 'i')); return x ? x[k].trim() : ''; };
      const pq = depois('Peso l[ií]quido \\(kg\\):').match(new RegExp(V + '\\s+' + V)) || [];
      const vt = depois('Valor total na condi[çc][ãa]o de venda:').match(new RegExp(V));
      const det = depois('Detalhamento do Produto:'), cat = depois('C[óo]digo do produto:');
      const exp = depois('C[óo]digo do Exportador Estrangeiro:').replace(/^\S+\s+-\s+/, '').replace(/\s+\d+$/, '');
      const desc = det || cat.replace(/^\d+\s+-\s+/, '').replace(/\s+\d+$/, '');
      d.adicoes.push({ n: blocos[i], novo: true, exportador: exp, ncm: (depois('NCM:').match(/^[\d.]+/) || [''])[0],
        vcmv: vt ? num(vt[1]) : null, peso: pq[1] ? num(pq[1]) : null, va: null, ii: null, ipi: null, pis: null, cofins: null, aliq: {},
        itens: [{ qtd: pq[2] ? num(pq[2]) : null, codigo: desc.split(/\s+-\s+/)[0].trim(), descricao: desc }] });
    }
    const sv = d.adicoes.reduce((s, a) => s + (a.vcmv || 0), 0), sp = d.adicoes.reduce((s, a) => s + (a.peso || 0), 0);
    const vmle = d.vmle_brl || 0, fs = Math.max(0, (d.va_brl || 0) - vmle);   // frete + seguro em R$
    const pv = repartir(vmle, d.adicoes.map(a => a.vcmv || 0)), pf = repartir(fs, d.adicoes.map(a => sp ? (a.peso || 0) : (a.vcmv || 0)));
    d.adicoes.forEach((a, k) => { a.va = r2(pv[k] + pf[k]); });
    if (d.peso == null && sp) d.peso = r2(sp);
  }
  return d;
}

// ---------------- DHL (courier): demonstrativo de impostos / recibo de liberação alfandegária ----------------
// Regime simplificado: II (60%) + ICMS, pagos pela DHL, mais as despesas dela. O frete é pago à parte (agente de carga).
function lerDhl(texto) {
  const t = texto.replace(/[ \t]+/g, ' ');
  const m = (re, i = 1) => { const x = t.match(re); return x ? x[i] : null; };
  const rs = rot => num(m(new RegExp(rot + '[^\\n]*?R\\$\\s*' + V, 'i')));
  const us = rot => num(m(new RegExp(rot + '[^\\n]*?U\\$\\s*' + V, 'i')));
  const d = {
    dhl: true, numero: m(/WB:?\s*(\d{8,})/i), nd: m(/N\.?D\.?:?\s*(\d+)/i), data: m(/EMISS[ÃA]O:?\s*(\d{2}\/\d{2}\/\d{4})/i),
    vencimento: m(/VENCIMENTO:?\s*(\d{2}\/\d{2}\/\d{4})/i), exportador: (m(/NOME:?\s*([^\n]+?)\s+ORIG/i) || m(/NOME:?\s*([^\n]+)/i) || '').trim(),
    vmle_brl: rs('VALOR DECLARADO'), vmle_usd: us('VALOR DECLARADO'), frete_brl: rs('VALOR DE FRETE'), frete_usd: us('VALOR DE FRETE'),
    va_brl: rs('VALOR ADUANEIRO'), va_usd: us('VALOR ADUANEIRO'),
    ii: rs('IMPOSTO IMPORTA[ÇC][ÃA]O'), ii_aliq: num(m(/IMPOSTO IMPORTA[ÇC][ÃA]O\s*\(([\d.,]+)%\)/i)?.replace('.', ',')),
    icms: rs('ICMS\\s*\\/?\\s*GNRE') ?? rs('\\bICMS'), fecp: rs('DARJ\\s*\\/\\s*FECP'), adm: rs('SERVI[ÇC]OS ADMINISTRATIVOS'),
    multas: rs('MULTAS'), inspecao: rs('INSPE[ÇC][ÃA]O ALFANDEG'), armazenagem: rs('ARMAZENAGEM'), anvisa: rs('VALOR ANVISA'), gru: rs('VALOR GRU'),
    taxa: num(m(/C[ÂA]MBIO:?\s*(\d+[.,]\d{3,})/i)?.replace('.', ',')), total: rs('TOTAL DOCUMENTO'),
    peso: num(m(/PESO:?\s*\d+\s*\/\s*([\d.,]+)/i)?.replace('.', ',')),
  };
  if (d.ii_aliq != null) d.ii_aliq /= 100;
  if (d.numero) d.numero = 'AWB ' + d.numero;
  // uma "adição" só: a remessa inteira (ICMS e II como pagos)
  d.adicoes = [{ n: 'DHL', exportador: d.exportador, ncm: '', vcmv: d.vmle_usd, peso: d.peso, va: d.va_brl, ii: d.ii || 0, ipi: 0, pis: 0, cofins: 0,
    icms_valor: (d.icms || 0) + (d.fecp || 0), aliq: {}, itens: [] }];
  d.siscomex = 0; d.afrmm = 0;
  return d;
}

// ---------------- frete internacional pago à parte (demonstrativo do agente de carga) ----------------
function lerFrete(paginas) {
  const linhas = paginas.flatMap(p => p.linhas).map(l => l.replace(/(\d)\s+([,.])\s+(\d)/g, '$1$2$3'));   // "178 , 20" → "178,20"
  const todo = linhas.join('\n');
  const m = (re, i = 1) => { const x = todo.match(re); return x ? x[i] : null; };
  const itens = [];
  for (const l of linhas) {
    const x = l.match(new RegExp('^(.+?)\\s+(USD|EUR|BRL|R\\$)\\s+' + V + '\\s+(\\d+,\\d+)\\s+' + V + '$', 'i'));
    if (x) itens.push({ desc: x[1].trim(), moeda: x[2].toUpperCase(), valor: num(x[3]), taxa: num(x[4]), brl: num(x[5]) });
  }
  const fr = itens.filter(x => /frete|freight/i.test(x.desc) && x.moeda !== 'BRL');
  return {
    agente: (linhas.find(l => /Log[íi]stica|Logistics|Cargo/i.test(l)) || '').trim(), numero: m(/Demonstrativo de Despesas\s+(\S+)/i),
    referencia: m(/Refer[êe]ncia\s+(\S+)/i), data: m(/\bData\s+(\d{2}\/\d{2}\/\d{4})/i), vencimento: m(/Vencimento\s+(\d{2}\/\d{2}\/\d{4})/i),
    itens, frete_usd: fr.length ? r2(fr.reduce((s, x) => s + x.valor, 0)) : null, taxa: fr.length ? fr[0].taxa : null,
    total: num(m(new RegExp('Total\\s*(?:BRL|R\\$)\\s*' + V, 'i'))) ?? r2(itens.reduce((s, x) => s + (x.brl || 0), 0)),
  };
}

// ---------------- relatório de despesas do despachante ----------------
const ROT_DESP = [
  ['ii', /Imposto de Importa/i], ['ipi', /^I\.?\s?P\.?\s?I\b/i], ['pis', /^PIS\b/i], ['cofins', /^COFINS\b/i], ['siscomex', /SISCOMEX/i],
  ['icms', /^I\.?\s?C\.?\s?M\.?\s?S/i], ['sdas', /^SDAS\b/i], ['darf', /^DARF\b/i], ['afrmm', /^AFRMM\b/i], ['armazenagem', /Armazenagem/i],
  ['frete_lib', /libera[çc][ãa]o|Capatazia/i], ['frete_nacional', /Transporte Rodovi/i], ['madeira', /Inspe[çc][ãa]o de Madeira/i],
  ['anvisa', /Anvisa|Ex[ée]rcito|DECEX/i], ['motoboy', /Motoboy/i], ['ted', /Tarifa TED|PIX/i], ['emissao', /Emiss[ãa]o (da )?(DI|DUIMP)/i],
  ['adm', /Despesas Administrativas/i], ['total', /Total das Despesas/i], ['adiantamento', /^Adiantamento/i], ['saldo', /Saldo a Receber/i],
  ['cobranca', /Despesa com Cobran/i],
];
function lerDespesas(paginas) {
  const d = {};
  const linhas = paginas.flatMap(p => p.esquerda);
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i];
    const rot = ROT_DESP.find(([k, re]) => re.test(l) && d[k] == null);
    if (!rot) continue;
    let vs = l.match(new RegExp(V, 'g'));
    if (!vs && linhas[i + 1] && new RegExp('^' + V + '$').test(linhas[i + 1].trim())) vs = [linhas[i + 1].trim()];
    if (vs) d[rot[0]] = num(vs[vs.length - 1]);
  }
  const todo = paginas.flatMap(p => p.linhas).join('\n');
  const x = todo.match(/DUIMP\s*n?[°º.]?\s*(\d{2}\/?[\d.]{6,}-\d)/i); if (x) d.numero_duimp = x[1];
  const rd = todo.match(/RD\s*n?[°º.]?\s*(\d{3,})/i) || todo.match(/\n\s*(\d{5})\s*\n/); if (rd) d.rd = rd[1];
  const ven = todo.match(/VENCIMENTO[.\s]*(\d{2}\/\d{2}\/\d{4})/i); if (ven) d.vencimento = ven[1];
  return d;
}

// ---------------- quem é quem: adição → processo ----------------
const normCod = s => String(s || '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^A-Z0-9]/g, '');
function dist(a, b) {
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}
const mesmoCodigo = (a, b) => { a = normCod(a); b = normCod(b); return a.length >= 2 && b.length >= 2 && (a === b || (Math.min(a.length, b.length) >= 4 && dist(a, b) <= 1)); };
// procs: [{ id, fornecedor, fob_usd, itens: [{codigo, qtd, fob, aliq:{icms}}] }]
function casarAdicoes(adicoes, procs) {
  const nome = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return adicoes.map(a => {
    let melhor = null;
    for (const p of procs) {
      let pts = 0, itemRef = null;
      for (const ai of a.itens) { const it = p.itens.find(x => x.codigo && mesmoCodigo(x.codigo, ai.codigo)); if (it) { pts += 10; itemRef = itemRef || it; } }
      const perto = (x, y) => x && y && Math.abs(x - y) <= Math.max(0.5, y * 0.005);
      const itV = p.itens.find(x => perto(Number(x.qtd) * Number(x.fob), a.vcmv));
      if (itV) { pts += 5; itemRef = itemRef || itV; } else if (perto(Number(p.fob_usd), a.vcmv)) pts += 5;
      const np = nome(p.fornecedor), ne = nome(a.exportador);
      if (np.length >= 3 && (ne.includes(np) || np.includes(ne.slice(0, Math.max(3, np.length))))) pts += 1;
      if (!melhor || pts > melhor.pts) melhor = { proc: p.id, pts, itemRef };
    }
    const aliqs = melhor && procs.find(p => p.id === melhor.proc) ? procs.find(p => p.id === melhor.proc).itens.map(x => x.aliq && x.aliq.icms).filter(x => x != null) : [];
    const icms = melhor && melhor.itemRef && melhor.itemRef.aliq && melhor.itemRef.aliq.icms != null ? melhor.itemRef.aliq.icms
      : (aliqs.length ? aliqs.sort((x, y) => aliqs.filter(v => v === y).length - aliqs.filter(v => v === x).length)[0] : null);
    const aliq = melhor && melhor.itemRef && melhor.itemRef.aliq ? melhor.itemRef.aliq : null;
    return { proc: melhor ? melhor.proc : null, certeza: melhor ? melhor.pts : 0, icms, aliq };
  });
}

// ---------------- rateio ----------------
// reparte "total" pelos pesos, em centavos, sem perder centavo (maior resto)
function repartir(total, pesos) {
  const t = Math.round((total || 0) * 100), s = pesos.reduce((a, b) => a + b, 0);
  if (!t) return pesos.map(() => 0);
  if (!s) { const out = pesos.map(() => 0); out[0] = t / 100; return out; }
  const brutos = pesos.map(p => t * p / s), base = brutos.map(Math.floor);
  let falta = t - base.reduce((a, b) => a + b, 0);
  brutos.map((b, i) => [b - Math.floor(b), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (falta > 0) { base[i]++; falta--; } });
  return base.map(c => c / 100);
}
// ad: adições com { va, ii, ipi, pis, cofins, peso, vcmv, proc, icms } · tot: { ii, ipi, pis, cofins (pagos, opcionais), siscomex, afrmm, icms, sdas, armazenagem, frete_brl, frete_nacional, despachante, outras, frete_usd }
function ratear(ad, tot) {
  // tributos federais de cada adição pela alíquota × valor aduaneiro (IPI sobre VA + II), como na planilha de validação;
  // sem alíquota lida, fica o valor impresso na adição
  ad = ad.map(a => {
    const al = a.aliq || {}, va = a.va || 0, temAl = va && al.ii != null && al.pis != null && al.cofins != null && al.ipi != null;
    if (!temAl) return a;
    const ii = r2(al.ii * va);
    return { ...a, ii, pis: r2(al.pis * va), cofins: r2(al.cofins * va), ipi: r2(al.ipi * (va + ii)) };
  });
  const vas = ad.map(a => a.va || 0), pesoOk = ad.every(a => a.peso > 0);
  const pPeso = ad.map(a => pesoOk ? a.peso : (a.vcmv || a.va || 0));
  const sisc = repartir(tot.siscomex, vas), afr = repartir(tot.afrmm, vas);
  const bases = ad.map((a, i) => { const al = a.icms || 0; return al < 1 ? r2((a.va + a.ii + a.ipi + a.pis + a.cofins + sisc[i] + afr[i]) / (1 - al)) : 0; });
  const icmsCalc = ad.map((a, i) => bases[i] * (a.icms || 0));
  const somaCalc = icmsCalc.reduce((s, x) => s + x, 0);
  // ICMS de cada adição pela base "por dentro" (a conferência mostra a diferença para o pago); DHL: o ICMS pago, como veio
  const icms = icmsCalc.map((v, i) => ad[i].icms_valor != null ? r2(ad[i].icms_valor) : r2(v));
  const pBase = bases.some(x => x) ? bases : vas;
  const fed = Object.fromEntries(['ii', 'ipi', 'pis', 'cofins'].map(k => [k, ad.map(a => a[k] || 0)]));
  // extrato novo: o tributo por item é estimado (alíquota × VA); reparte o total pago na mesma proporção, sem perder centavo
  if (tot.ajustarAoPago) {
    for (const k of ['ii', 'ipi', 'pis', 'cofins']) if (tot[k] != null) { const pesos = fed[k].some(x => x) ? fed[k] : vas; fed[k] = repartir(tot[k], pesos); }
    if (tot.icms != null) { const v = repartir(tot.icms, icmsCalc.some(x => x) ? icmsCalc : vas); v.forEach((x, i) => { icms[i] = x; }); }
  }
  const lin = ad.map((a, i) => ({ proc: a.proc, ii: fed.ii[i], ipi: fed.ipi[i], pis: fed.pis[i], cofins: fed.cofins[i], siscomex: sisc[i], afrmm: afr[i], icms: icms[i], base_icms: bases[i] }));
  for (const [k, pesos] of [['sdas', pBase], ['armazenagem', pBase], ['despachante', pBase], ['outras', pBase], ['frete_brl', pPeso], ['frete_nacional', pPeso], ['frete_usd', pPeso]]) {
    const v = repartir(tot[k], pesos); lin.forEach((l, i) => { l[k] = v[i]; });
  }
  const porProc = {};
  for (const l of lin) {
    const p = porProc[l.proc] || (porProc[l.proc] = {});
    for (const k of Object.keys(l)) if (k !== 'proc') p[k] = r2((p[k] || 0) + (l[k] || 0));
  }
  return { linhas: lin, porProc, icmsCalculado: r2(somaCalc), basesIcms: bases };
}

const API = { lerPdf, linhasDosItens, tipoDoc, lerExtrato, lerDhl, lerFrete, lerDespesas, casarAdicoes, ratear, repartir, mesmoCodigo, num };
g.DuimpLeitor = API;
if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
