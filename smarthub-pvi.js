/* Smarthub · PVI (Prévia de Valores de Importação) e RFI (Relatório Final de Importação)
 * Um motor só para o painel (módulo de Importações) e para o portal do cliente.
 *   SmarthubPVI.calcular(d)            → números do relatório (todas as contas aqui)
 *   SmarthubPVI.pdf(jsPDF, d, opcoes)  → documento jsPDF no modelo novo
 *   SmarthubPVI.novo(processo, cliente)→ PVI em branco, já com o que o processo tem
 *   SmarthubPVI.paraRFI(pvi)           → cópia do PVI para virar o RFI
 * Sem dado nenhum aqui dentro: os valores vêm do banco depois do login.
 */
(function (raiz) {
  'use strict';
  const n = v => { if (v == null || v === '') return 0; if (typeof v === 'number') return isFinite(v) ? v : 0;
    const s = String(v).trim().replace(/\s/g, ''); const t = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s; const x = Number(t); return isFinite(x) ? x : 0; };
  const tem = v => v != null && v !== '' && !(typeof v === 'number' && !isFinite(v));
  const r2 = v => Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 100) / 100;   // arredonda no centavo
  const tr2 = v => Math.floor(v * 100 + 1e-7) / 100;                         // tributos: a DUIMP trunca os centavos
  const IMPOSTOS = [['ii', 'II'], ['ipi', 'IPI'], ['pis', 'PIS'], ['cofins', 'COFINS'], ['icms', 'ICMS']];
  const REGIMES = { real: 'Lucro Real', presumido: 'Lucro Presumido', simples: 'Simples Nacional' };

  // linhas padrão de cada área (k = linha com regra própria: siscomex e afrmm entram na base do ICMS)
  const LINHAS = {
    portuario: [['siscomex', 'Taxa de utilização SISCOMEX'], ['sdas', 'SDAS'], ['darf', 'DARF'], ['afrmm', 'AFRMM'], ['armazenagem', 'Armazenagem'],
      ['liberacao', 'Liberação de BL / capatazias'], ['madeira', 'Inspeção de madeira'], ['anuentes', 'Taxa Anvisa / Inmetro / Exército / DECEX'],
      ['acompanhamento', 'Acompanhamento no porto'], ['destination', 'Destination charges']],
    servicos: [['comissao', 'Comissão de intermediação'], ['emissao', 'Emissão DI / DUIMP'], ['despachante', 'Despesas do despachante'],
      ['simples', 'Simples (R$)'], ['motoboy', 'Motoboy'], ['tarifa', 'Tarifa TED/PIX']],
    frete_nac: [['rodoviario', 'Transporte rodoviário']],
  };
  const AREAS = [
    { k: 'merc', num: 1, nome: 'Mercadoria', cor: '#33668a' },
    { k: 'frete', num: 2, nome: 'Frete internacional', cor: '#80b5d6' },
    { k: 'impostos', num: 5, nome: 'Impostos', cor: '#e06119' },
    { k: 'portuario', num: 6, nome: 'Custo portuário', cor: '#e5a629' },
    { k: 'servicos', num: 7, nome: 'Custo serviços nacionais', cor: '#709973' },
    { k: 'frete_nac', num: 8, nome: 'Frete nacional', cor: '#a1828c' },
  ];

  function novo(p, cli) {
    p = p || {}; cli = cli || {};
    const iso = v => v ? String(v).slice(0, 10) : '';
    const linhas = g => LINHAS[g].map(([k, nome]) => ({ k, nome, valor: '' }));
    const br = v => v == null || v === '' ? '' : String(v).replace('.', ',');
    return {
      versao: 1,
      data: new Date().toISOString().slice(0, 10),
      importador: { nome: cli.razao_social || cli.nome || p.cliente || '', cnpj: cli.cnpj || '', endereco: cli.endereco || '' },
      regime: cli.regime || 'real',
      exportador: p.fornecedor || '', equipamento: p.tipo_container || '', volumes: '', peso: '', cbm: '',
      origem: p.porto_origem || '', destino: p.porto_destino || '',
      etd: iso(p.cp_embarque_ef || p.cp_embarque_prev), eta: iso(p.cp_chegada_ef || p.cp_chegada_prev || p.previsao_chegada),
      incoterm: 'Free On Board (FOB)', bl: p.bl || '', duimp: p.di || '',
      fob_usd: br(p.fob_usd), sinal_pct: 100,
      tx_sinal: '', ok_sinal: false, tx_saldo: '', ok_saldo: false,
      frete_usd: br(p.frete_usd), tx_frete: '', ok_frete: false, seguro_usd: '',
      tx_duimp: br(p.cambio_di), ok_duimp: !!p.cambio_di, data_duimp: iso(p.data_di),
      ncms: [{ ncm: '', fob_usd: '', pct: '', ii: '', ipi: '', pis: '2,1', cofins: '9,65', icms: '18', real: {} }],
      frete_extra: [],
      portuario: linhas('portuario'), servicos: linhas('servicos'), frete_nac: linhas('frete_nac'),
      obs: '',
    };
  }
  // o RFI nasce como cópia do PVI; depois troca-se pelos valores reais
  function paraRFI(pvi) {
    const d = JSON.parse(JSON.stringify(pvi || novo()));
    d.data = new Date().toISOString().slice(0, 10);
    for (const k of ['sinal', 'saldo', 'frete', 'duimp']) d['ok_' + k] = true;
    return d;
  }

  function calcular(d) {
    d = d || {};
    const avisos = [];
    const fob = n(d.fob_usd);
    const pct = tem(d.sinal_pct) ? n(d.sinal_pct) / 100 : 1;
    const sinalUSD = tem(d.sinal_usd) ? r2(n(d.sinal_usd)) : r2(fob * pct), saldoUSD = r2(fob - sinalUSD);
    const pctEf = fob ? sinalUSD / fob : 1;
    const txD = n(d.tx_duimp);
    const txS = n(d.tx_sinal) || txD, txSa = n(d.tx_saldo) || txD, txF = n(d.tx_frete) || txD;
    if (!n(d.tx_sinal) && sinalUSD) avisos.push('Sem câmbio do sinal: usei o câmbio da DUIMP.');
    if (!n(d.tx_saldo) && saldoUSD) avisos.push('Sem câmbio do saldo: usei o câmbio da DUIMP.');
    if (!txD) avisos.push('Informe o câmbio da DUIMP: é a base dos impostos.');
    const mercBRL = tem(d.merc_brl) ? r2(n(d.merc_brl)) : r2(sinalUSD * txS + saldoUSD * txSa);   // R$ do documento, quando informado
    const freteUSD = n(d.frete_usd), seguroUSD = n(d.seguro_usd);
    const freteBRL = tem(d.frete_brl) ? r2(n(d.frete_brl)) : r2(freteUSD * txF), seguroBRL = r2(seguroUSD * txF);
    const freteLinhas = [{ nome: 'Frete internacional', valor: freteBRL, auto: true }];
    if (seguroBRL) freteLinhas.push({ nome: 'Seguro internacional', valor: seguroBRL, auto: true });
    for (const x of d.frete_extra || []) if (n(x.valor)) freteLinhas.push({ nome: x.nome || 'Outros', valor: r2(n(x.valor)) });
    const freteTotal = r2(freteLinhas.reduce((s, x) => s + x.valor, 0));

    // áreas de despesa
    const grupo = g => (d[g] || []).map(x => ({ k: x.k || '', nome: x.nome || '', valor: r2(n(x.valor)) }));
    const portuario = grupo('portuario'), servicos = grupo('servicos'), freteNac = grupo('frete_nac');
    const soma = l => r2(l.reduce((s, x) => s + x.valor, 0));
    const siscomex = soma(portuario.filter(x => x.k === 'siscomex')), afrmm = soma(portuario.filter(x => x.k === 'afrmm'));

    // impostos por NCM (valor aduaneiro = FOB + frete + seguro, pelo câmbio da DUIMP)
    const cifReal = tem(d.cif_real);   // valor aduaneiro da DUIMP, quando diferente do calculado
    const cif = cifReal ? r2(n(d.cif_real)) : r2((fob + freteUSD + seguroUSD) * txD);
    const ncms0 = (d.ncms || []).filter(x => (x.ncm && String(x.ncm).trim()) || n(x.fob_usd) || n(x.pct));
    const porFob = ncms0.length > 0 && ncms0.every(x => n(x.fob_usd) > 0);
    const somaFob = ncms0.reduce((s, x) => s + n(x.fob_usd), 0);
    if (porFob && fob && Math.abs(somaFob - fob) > 0.009) avisos.push(`A soma do FOB das NCMs (US$ ${fmt(somaFob, 2)}) é diferente do FOB da mercadoria (US$ ${fmt(fob, 2)}).`);
    const somaPct = ncms0.reduce((s, x) => s + n(x.pct), 0);
    if (!porFob && ncms0.length && !(ncms0.length === 1 && !n(ncms0[0].pct)) && Math.abs(somaPct - 100) > 0.00005) avisos.push(`Os % das NCMs somam ${fmt(somaPct, 4)}%, e não 100%.`);
    if (!ncms0.length) avisos.push('Informe pelo menos uma NCM.');
    const ncms = ncms0.map(x => {
      const parte = porFob ? (somaFob ? n(x.fob_usd) / somaFob : 0) : (ncms0.length === 1 && !n(x.pct) ? 1 : n(x.pct) / 100);
      const al = Object.fromEntries(IMPOSTOS.map(([k]) => [k, n(x[k]) / 100]));
      const base = r2(cif * parte);
      const c = {};
      c.ii = tr2(base * al.ii);
      c.ipi = tr2((base + c.ii) * al.ipi);
      c.pis = tr2(base * al.pis);
      c.cofins = tr2(base * al.cofins);
      // ICMS "por dentro": base + II + IPI + PIS + COFINS + Siscomex + AFRMM (rateados pela parte da NCM), dividido por (1 − alíquota)
      const desp = (siscomex + afrmm) * parte;
      c.icms = al.icms > 0 && al.icms < 1 ? tr2((base + c.ii + c.ipi + c.pis + c.cofins + desp) / (1 - al.icms) * al.icms) : 0;
      const real = x.real || {}, v = {}, ajustado = {};
      for (const [k] of IMPOSTOS) { if (tem(real[k])) { v[k] = r2(n(real[k])); ajustado[k] = true; } else v[k] = c[k]; }
      v.total = r2(IMPOSTOS.reduce((s, [k]) => s + v[k], 0));
      return { ncm: String(x.ncm || '').trim() || '—', parte, base, al, calc: c, v, ajustado };
    });
    const tot = { base: r2(ncms.reduce((s, x) => s + x.base, 0)) };
    for (const [k] of [...IMPOSTOS, ['total']]) tot[k] = r2(ncms.reduce((s, x) => s + x.v[k], 0));
    tot.parte = ncms.reduce((s, x) => s + x.parte, 0);

    const areas = { merc: mercBRL, frete: freteTotal, impostos: tot.total, portuario: soma(portuario), servicos: soma(servicos), frete_nac: soma(freteNac) };
    const total = r2(Object.values(areas).reduce((s, v) => s + v, 0));
    const regime = REGIMES[d.regime] ? d.regime : 'real';
    const creditos = regime === 'real' ? tot.ipi + tot.pis + tot.cofins + tot.icms : regime === 'presumido' ? tot.ipi + tot.icms : 0;
    return {
      fob, sinalUSD, saldoUSD, pct: pctEf, cifReal, txS, txSa, txF, txD, mercBRL, freteUSD, seguroUSD, freteBRL, freteLinhas, cif, ncms, tot, porFob,
      portuario, servicos, freteNac, areas, total, regime, creditos: r2(creditos),
      fator: fob ? total / fob : null, fatorCred: fob && regime !== 'simples' ? (total - creditos) / fob : null, avisos,
    };
  }

  // ---------- formatação ----------
  function fmt(v, dec) { return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v || 0); }
  const R = v => 'R$ ' + fmt(v, 2), U = v => 'US$ ' + fmt(v, 2), TX = v => v ? fmt(v, 4) : '—', PC = (v, dec = 1) => fmt(v * 100, dec) + '%';
  const pcLimpo = v => fmt(v * 100, 2).replace(/,00$/, '').replace(/(,\d)0$/, '$1') + '%';
  const pcNcm = v => { const s = fmt(v * 100, 4).replace(/0+$/, '').replace(/,$/, ''); return (s.includes(',') ? s : s) + '%'; };
  const dmy = iso => { if (!iso) return '—'; const [a, m, d] = String(iso).slice(0, 10).split('-'); return d ? `${d}/${m}/${a}` : iso; };
  const dm = iso => { if (!iso) return '—'; const [, m, d] = String(iso).slice(0, 10).split('-'); return d ? `${d}/${m}` : iso; };

  // ---------- PDF ----------
  const TEMAS = {
    pvi: { cor: '#1f5e8c', claro: '#e3edf5', sigla: 'PVI', titulo: 'Prévia de Valores Importação', rodape: 'SmartHub · PVI · Prévia de Valores de Importação' },
    rfi: { cor: '#2e7d4f', claro: '#e4f2e9', sigla: 'RFI', titulo: 'Relatório Final de Importação', rodape: 'SmartHub · RFI · Relatório Final de Importação' },
  };
  const C = { texto: '#2e2926', cinza: '#6b6560', linha: '#cfd6d9', borda: '#dfe3e5', escuro: '#524c47', verm: '#b3261e', verde: '#2e7d4f',
    okBg: '#e3f2e8', okTx: '#1e6b3a', estBg: '#fcf0db', estTx: '#8a5a00' };

  function pdf(jsPDF, d, op) {
    op = op || {};
    const tipo = op.tipo === 'rfi' ? 'rfi' : 'pvi', T = TEMAS[tipo];
    const r = calcular(d), prev = tipo === 'rfi' && op.previa ? calcular(op.previa) : null;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 30, CW = W - 2 * M;
    const cor = c => doc.setTextColor(c), fill = c => doc.setFillColor(c), draw = c => doc.setDrawColor(c);
    const fonte = (tam, est = 'normal') => { doc.setFont('helvetica', est); doc.setFontSize(tam); };
    const txt = (s, x, y, o) => doc.text(Array.isArray(s) ? s : String(s), x, y, o || {});
    const imp = d.importador || {};

    function cabecalho(pag1) {
      fill(T.cor); doc.rect(0, 0, W, 5, 'F');
      if (op.logo) doc.addImage(op.logo, 'JPEG', M, 22, pag1 ? 158 : 122, pag1 ? 25.8 : 19.9);
      fonte(pag1 ? 13.5 : 10, 'bold'); cor(C.texto);
      const tit = pag1 ? T.titulo : (imp.nome || ''), tw = doc.getTextWidth(tit);
      txt(tit, W - M, pag1 ? 36 : 32, { align: 'right' });
      fonte(8.5); cor(C.cinza); txt('Data do relatório: ' + dmy(d.data), W - M, pag1 ? 50 : 46, { align: 'right' });
      const bw = pag1 ? 58 : 42, bh = pag1 ? 36 : 26, bx = W - M - Math.max(tw, doc.getTextWidth('Data do relatório: ' + dmy(d.data))) - bw - 8;
      fill(T.cor); doc.roundedRect(bx, pag1 ? 22 : 22, bw, bh, 4, 4, 'F');
      fonte(pag1 ? 20 : 14, 'bold'); cor('#ffffff'); txt(T.sigla, bx + bw / 2, (pag1 ? 22 : 22) + bh / 2 + (pag1 ? 7 : 5), { align: 'center' });
    }
    let pagina = 1;
    function novaPagina() { doc.addPage(); pagina++; cabecalho(false); return 62; }
    const caixa = (x, y, w, h, rot, val) => {
      draw(C.borda); doc.setLineWidth(0.8); fill('#ffffff'); doc.roundedRect(x, y, w, h, 5, 5, 'FD');
      fonte(8.5); cor(C.cinza); txt(rot, x + 9, y + 13);
      let tam = 9.5; fonte(tam, 'bold'); while (tam > 8.25 && doc.getTextWidth(String(val || '—')) > w - 18) fonte(tam -= 0.25, 'bold');
      cor(C.texto);
      if (doc.getTextWidth(String(val || '—')) <= w - 18) txt(String(val || '—'), x + 9, y + 28);
      else { fonte(7.5, 'bold'); const ls = doc.splitTextToSize(String(val), w - 18); txt(ls[0], x + 9, y + 24); txt(ls.length > 2 ? ls[1].replace(/.{2}$/, '…') : (ls[1] || ''), x + 9, y + 32.5); }
    };
    const circulo = (x, y, num, c) => { fill(c); doc.circle(x, y, 8.5, 'F'); fonte(9, 'bold'); cor('#ffffff'); txt(String(num), x, y + 3.2, { align: 'center' }); };
    // card de área: título, subtítulo, total e linhas (rótulo | valor). Devolve a altura usada.
    function card(x, y, w, a, sub, total, linhas, opc) {
      opc = opc || {};
      fonte(7.8); const subL = doc.splitTextToSize(sub, total != null ? w - 140 : w - 60);
      const topo = 24 + subL.length * 9.5 + 10, h = topo + linhas.length * 16.5 + 10;
      if (opc.so_medir) return h;
      draw(C.borda); doc.setLineWidth(0.8); fill('#ffffff'); doc.roundedRect(x, y, w, h, 5, 5, 'FD');
      fill(a.cor); doc.rect(x, y + 2, 3.5, h - 4, 'F');
      circulo(x + 22, y + 21, a.num, a.cor);
      fonte(10, 'bold'); cor(C.texto); txt(a.nome, x + 39, y + 16);
      fonte(7.8); cor(C.cinza); subL.forEach((l, i) => txt(l, x + 39, y + 27 + i * 9.5));
      if (total != null) {
        fonte(10, 'bold'); cor(C.texto); txt(R(total), x + w - 10, y + 16, { align: 'right' });
        fonte(7.8); cor(C.cinza); txt(PC(r.total ? total / r.total : 0) + ' do total', x + w - 10, y + 27, { align: 'right' });
      }
      let yy = y + topo;
      for (const l of linhas) {
        fonte(8.5); cor(C.cinza); txt(l[0], x + 13, yy + 9);
        if (l.length > 2 && Array.isArray(l[1])) {     // tabela com colunas
          l[1].forEach((v, i) => { fonte(8.5, l[2] && l[2][i] ? 'bold' : 'normal'); cor(C.texto); txt(v, l[3][i], yy + 9, { align: 'right' }); });
        } else if (l.tag) {
          fonte(8.5); cor(C.texto); txt(l[1], x + w - 82, yy + 9, { align: 'right' });
          const tw2 = 56; fill(l.tag === 'ok' ? C.okBg : l.tag === 'est' ? C.estBg : '#ffffff'); if (l.tag !== 'sem') doc.roundedRect(x + w - 10 - tw2, yy - 1, tw2, 13, 6, 6, 'F');
          fonte(7.8, l.tag === 'sem' ? 'normal' : 'bold'); cor(l.tag === 'ok' ? C.okTx : l.tag === 'est' ? C.estTx : C.texto);
          txt(l.tag === 'ok' ? 'Realizado' : l.tag === 'est' ? 'Estimado' : 'Sem saldo', x + w - 10 - (l.tag === 'sem' ? 0 : tw2 / 2), yy + 8.5, { align: l.tag === 'sem' ? 'right' : 'center' });
        } else { const des = tipo === 'rfi' && opc.destaque; fonte(8.5, des ? 'bold' : 'normal'); cor(des ? T.cor : C.texto); txt(l[1], x + w - 10, yy + 9, { align: 'right' }); }
        draw(C.linha); doc.setLineWidth(0.5); doc.line(x + 13, yy + 14, x + w - 10, yy + 14);
        yy += 16.5;
      }
      return h;
    }

    // ===== página 1 =====
    cabecalho(true);
    const bw = (CW - 9) / 2;
    caixa(M, 72, bw, 38, 'Importador', [imp.nome, imp.cnpj].filter(Boolean).join(' · '));
    caixa(M + bw + 9, 72, bw, 38, 'Exportador', d.exportador);
    caixa(M, 117, bw, 38, 'Carga', [d.equipamento, d.volumes ? d.volumes + ' vol.' : '', d.peso ? (/kg/i.test(String(d.peso)) ? d.peso : d.peso + ' KG') : '', d.cbm ? d.cbm + (/cbm|m3/i.test(String(d.cbm)) ? '' : ' CBM') : ''].filter(Boolean).join(' · '));
    caixa(M + bw + 9, 117, bw, 38, 'Rota e prazos', `${d.origem || '—'} para ${d.destino || '—'} · ${tipo === 'rfi' ? 'Embarque' : 'ETD'} ${dm(d.etd)} · ${tipo === 'rfi' ? 'Chegada' : 'ETA'} ${dm(d.eta)}`);
    let y = 172;
    fonte(8.5); cor(C.texto); const re = 'Endereço do importador: '; txt(re, M, y);
    fonte(8.5, 'bold'); txt(doc.splitTextToSize(imp.endereco || '—', CW - doc.getTextWidth(re) - 4)[0], M + (fonte(8.5), doc.getTextWidth(re)) + 2, y);
    const docs = [d.bl ? 'BL ' + d.bl : '', d.duimp ? 'DUIMP ' + d.duimp : ''].filter(Boolean).join(' · ');
    if (docs) { y += 12; fonte(8.5); cor(C.texto); txt('Documentos: ', M, y); fonte(8.5, 'bold'); txt(docs, M + (fonte(8.5), doc.getTextWidth('Documentos: ')) + 2, y); }
    y += 14;

    // composição do custo (pizza) + fator
    const cw1 = 330, hc = 176;
    draw(C.borda); doc.setLineWidth(0.8); fill('#ffffff'); doc.roundedRect(M, y, cw1, hc, 6, 6, 'FD');
    fonte(9, 'bold'); cor(T.cor); txt('COMPOSIÇÃO DO CUSTO', M + 15, y + 20);
    const cx = M + 78, cy = y + 104, raio = 63;
    let ang = -Math.PI / 2;
    for (const a of AREAS) {
      const v = r.areas[a.k]; if (!(v > 0) || !r.total) continue;
      const fr = v / r.total, a2 = ang + fr * 2 * Math.PI, passos = Math.max(2, Math.ceil(fr * 120));
      const pts = [[cx, cy]]; for (let i = 0; i <= passos; i++) { const t = ang + (a2 - ang) * i / passos; pts.push([cx + raio * Math.cos(t), cy + raio * Math.sin(t)]); }
      const seg = pts.slice(1).map((p, i) => [p[0] - pts[i][0], p[1] - pts[i][1]]);
      fill(a.cor); draw('#ffffff'); doc.setLineWidth(1); doc.lines(seg, cx, cy, [1, 1], 'FD', true);
      if (fr > 0.08) { const m = (ang + a2) / 2; fonte(9, 'bold'); cor(a.k === 'merc' ? '#ffffff' : C.texto); txt(PC(fr), cx + raio * 0.6 * Math.cos(m), cy + raio * 0.6 * Math.sin(m) + 3, { align: 'center' }); }
      ang = a2;
    }
    let ly = y + 40;
    for (const a of AREAS) {
      const v = r.areas[a.k];
      fill(a.cor); doc.rect(M + 157, ly - 7, 7.5, 7.5, 'F');
      fonte(8.5); cor(C.cinza); txt(`${a.num} · ${a.nome}`, M + 170, ly);
      fonte(8.5, 'bold'); cor(C.texto); txt(`${R(v)} · ${PC(r.total ? v / r.total : 0)}`, M + 170, ly + 10);
      ly += 23;
    }
    const fx = M + cw1 + 12, fw = CW - cw1 - 12;
    fill(T.claro); doc.roundedRect(fx, y, fw, 83, 6, 6, 'F');
    fonte(9, 'bold'); cor(T.cor); txt('FATOR DE IMPORTAÇÃO', fx + 13, y + 20);
    fonte(25, 'bold'); txt(r.fator != null ? fmt(r.fator, 4) : '—', fx + 13, y + 49);
    fonte(7.8); cor(C.texto);
    if (prev && prev.fator != null) txt(`Na prévia: ${fmt(prev.fator, 4)} · diferença ${(r.fator - prev.fator >= 0 ? '+' : '') + fmt(r.fator - prev.fator, 4)}`, fx + 13, y + 63);
    txt(doc.splitTextToSize('Cada US$ 1,00 equivale a esse valor em R$', fw - 26), fx + 13, y + (prev ? 73 : 63));
    draw(C.borda); fill('#ffffff'); doc.roundedRect(fx, y + 93, fw, 83, 6, 6, 'FD');
    fonte(8.5); cor(C.cinza); txt(`Fator com créditos (${REGIMES[r.regime]})`, fx + 13, y + 113);
    fonte(17, 'bold'); cor(C.texto); txt(r.fatorCred != null ? fmt(r.fatorCred, 4) : '—', fx + 13, y + 138);
    fonte(7.5); cor(C.cinza);
    txt(doc.splitTextToSize(r.regime === 'real' ? 'Sem IPI, PIS, COFINS e ICMS recuperáveis' : r.regime === 'presumido' ? 'Sem IPI e ICMS recuperáveis' : 'Simples: sem crédito', 90), fx + 13, y + 150);
    y += hc + 11;

    // 1 a 4
    const A = k => AREAS.find(a => a.k === k);
    const cA = M, cB = M + bw + 9;
    const ncmsTxt = r.ncms.length + (r.ncms.length === 1 ? ' (' + r.ncms[0].ncm + ')' : ' (veja a área 5)');
    const l1 = [['Valor da mercadoria (US$)', U(r.fob)], ['Incoterm', d.incoterm || '—'], ['Valor da mercadoria (R$)', R(r.mercBRL)], ['NCMs na operação', ncmsTxt]];
    const l2 = [['Equipamento · volumes', [d.equipamento, d.volumes].filter(Boolean).join(' · ') || '—'], ['Valor do frete (US$)', U(r.freteUSD)], ['Câmbio do frete', TX(r.txF)],
      ...r.freteLinhas.map(x => [x.nome + (x.auto ? ' (R$)' : ''), R(x.valor)])];
    if (r.seguroUSD) l2.splice(2, 0, ['Seguro (US$)', U(r.seguroUSD)]);
    const h1 = Math.max(card(cA, y, bw, A('merc'), 'Valor da compra no exportador, em dólar e convertido em reais.', r.mercBRL, l1, { so_medir: true }),
      card(cB, y, bw, A('frete'), 'Transporte da origem até o porto de destino.', r.areas.frete, l2, { so_medir: true }));
    card(cA, y, bw, A('merc'), 'Valor da compra no exportador, em dólar e convertido em reais.', r.mercBRL, l1, { destaque: true });
    card(cB, y, bw, A('frete'), 'Transporte da origem até o porto de destino.', r.areas.frete, l2, { destaque: true });
    y += h1 + 10;
    const xs = [cA + bw - 118, cA + bw - 10];
    const l3 = [['', ['Sinal', 'Saldo'], [true, true], xs], ['Percentual', [pcLimpo(r.pct), pcLimpo(1 - r.pct)], null, xs],
      ['Valor (US$)', [fmt(r.sinalUSD, 2), fmt(r.saldoUSD, 2)], null, xs], ['Câmbio', [TX(r.sinalUSD ? r.txS : 0), r.saldoUSD ? TX(r.txSa) : '—'], null, xs],
      ['Valor (R$)', [fmt(r.sinalUSD * r.txS, 2), r.saldoUSD ? fmt(r.saldoUSD * r.txSa, 2) : '—'], null, xs]];
    const sit = ok => ok ? 'ok' : 'est';
    const l4 = [Object.assign(['', '']), Object.assign(['Sinal', TX(r.txS)], { tag: sit(d.ok_sinal) }),
      Object.assign(['Saldo', r.saldoUSD ? TX(r.txSa) : '—'], { tag: r.saldoUSD ? sit(d.ok_saldo) : 'sem' }),
      Object.assign(['Frete internacional', TX(r.txF)], { tag: sit(d.ok_frete) }),
      Object.assign(['DUIMP' + (d.data_duimp ? ' · ' + dm(d.data_duimp) : ''), TX(r.txD)], { tag: sit(d.ok_duimp) })];
    l4[0] = ['', ['Câmbio', 'Situação'], [true, true], [cB + bw - 82, cB + bw - 10]];
    const a3 = { num: 3, nome: 'Forma de pagamento', cor: C.escuro }, a4 = { num: 4, nome: 'Taxa de câmbio', cor: C.escuro };
    const h2 = Math.max(card(cA, y, bw, a3, 'Quanto é pago de sinal e quanto fica para o saldo.', null, l3, { so_medir: true }),
      card(cB, y, bw, a4, 'Taxa usada em cada etapa, estimada ou já realizada.', null, l4, { so_medir: true }));
    card(cA, y, bw, a3, 'Quanto é pago de sinal e quanto fica para o saldo.', null, l3);
    card(cB, y, bw, a4, 'Taxa usada em cada etapa, estimada ou já realizada.', null, l4);
    y += h2;
    if (r.avisos.length && op.avisos === true) { y += 14; fonte(7.5); cor(C.verm); for (const a of r.avisos) { txt('• ' + a, M, y); y += 10; } }

    // ===== página 2 =====
    y = novaPagina();
    // 5 · impostos
    const RX = M + CW - 10, colsX = [M + 13, RX - 407, RX - 339, RX - 281, RX - 225, RX - 175, RX - 120, RX - 62, RX];
    const cabs = ['NCM', '% carga', 'Base (R$)', 'II', 'IPI', 'PIS', 'COFINS', 'ICMS', 'Total'];
    const hImp = 52 + 22 + (r.ncms.length + 1) * 19 + 26 + (tipo === 'rfi' && r.ncms.some(x => Object.keys(x.ajustado).length) ? 10 : 0);
    const a5 = A('impostos');
    draw(C.borda); doc.setLineWidth(0.8); fill('#ffffff'); doc.roundedRect(M, y, CW, hImp, 5, 5, 'FD');
    fill(a5.cor); doc.rect(M, y + 2, 3.5, hImp - 4, 'F'); circulo(M + 22, y + 21, 5, a5.cor);
    fonte(10, 'bold'); cor(C.texto); txt('Impostos de importação', M + 39, y + 16);
    fonte(7.8); cor(C.cinza); txt('Tributos calculados sobre o valor aduaneiro (CIF) de cada NCM.', M + 39, y + 27);
    fonte(10, 'bold'); cor(C.texto); txt(R(r.tot.total), M + CW - 10, y + 16, { align: 'right' });
    fonte(7.8); cor(C.cinza); txt(PC(r.total ? r.tot.total / r.total : 0) + ' do total', M + CW - 10, y + 27, { align: 'right' });
    let ty = y + 58;
    fonte(7.8, 'bold'); cor(C.texto); cabs.forEach((c, i) => txt(c, colsX[i], ty, { align: i ? 'right' : 'left' }));
    draw(C.texto); doc.setLineWidth(0.7); doc.line(M + 13, ty + 5, M + CW - 10, ty + 5); ty += 19;
    const linhaImp = (vals, forte, aj) => {
      vals.forEach((v, i) => { fonte(7.8, forte || (tipo === 'rfi' && i > 2) ? 'bold' : 'normal'); cor(tipo === 'rfi' && i > 2 ? T.cor : C.texto); txt(v, colsX[i], ty, { align: i ? 'right' : 'left' }); });
      draw(C.linha); doc.setLineWidth(0.5); doc.line(M + 13, ty + 6, M + CW - 10, ty + 6); ty += 19;
    };
    const cabeNcm = t => { fonte(7.8); if (doc.getTextWidth(t) <= colsX[1] - 48 - colsX[0]) return t; while (t.length > 3 && doc.getTextWidth(t + '…') > colsX[1] - 48 - colsX[0]) t = t.slice(0, -1); return t + '…'; };
    for (const x of r.ncms) linhaImp([cabeNcm(x.ncm), pcNcm(x.parte), fmt(x.base, 2), ...IMPOSTOS.map(([k]) => fmt(x.v[k], 2)), fmt(x.v.total, 2)], false,
      [false, false, false, ...IMPOSTOS.map(([k]) => !!x.ajustado[k]), false]);
    linhaImp(['Total', pcNcm(r.tot.parte), fmt(r.tot.base, 2), ...IMPOSTOS.map(([k]) => fmt(r.tot[k], 2)), fmt(r.tot.total, 2)], true);
    fonte(7.5); cor(C.cinza);
    txt(r.cifReal ? `Base de cálculo: valor aduaneiro de ${R(r.cif)}, conforme a DUIMP (câmbio ${TX(r.txD)}).`
      : `Base de cálculo: CIF de ${R(r.cif)} (câmbio DUIMP ${TX(r.txD)} sobre mercadoria, frete${r.seguroUSD ? ' e seguro' : ''}). ICMS por dentro, com Siscomex e AFRMM na base.`, M + 13, ty - 2);
    if (tipo === 'rfi' && r.ncms.some(x => Object.keys(x.ajustado).length)) txt('Valores finais conforme a DUIMP registrada.', M + 13, ty + 8);
    y += hImp + 11;

    // 6, 7 e 8 (só linhas com valor)
    const comValor = l => l.filter(x => x.valor).map(x => [x.nome, R(x.valor)]);
    const L6 = comValor(r.portuario), L7 = comValor(r.servicos), L8 = comValor(r.freteNac);
    const s6 = 'Taxas portuárias e aduaneiras, armazenagem e liberação.', s7 = 'Despachante, emissão da DUIMP e demais serviços no Brasil.', s8 = 'Transporte rodoviário do porto até o destino final.';
    const h6 = card(cA, y, bw, A('portuario'), s6, r.areas.portuario, L6.length ? L6 : [['Sem custos', '—']], { so_medir: true });
    const h7 = card(cB, y, bw, A('servicos'), s7, r.areas.servicos, L7.length ? L7 : [['Sem custos', '—']], { so_medir: true });
    const h8 = card(cB, y, bw, A('frete_nac'), s8, r.areas.frete_nac, L8.length ? L8 : [['Sem custos', '—']], { so_medir: true });
    if (y + Math.max(h6, h7 + 10 + h8) > H - 60) y = novaPagina();
    card(cA, y, bw, A('portuario'), s6, r.areas.portuario, L6.length ? L6 : [['Sem custos', '—']], { destaque: true });
    card(cB, y, bw, A('servicos'), s7, r.areas.servicos, L7.length ? L7 : [['Sem custos', '—']], { destaque: true });
    card(cB, y + h7 + 10, bw, A('frete_nac'), s8, r.areas.frete_nac, L8.length ? L8 : [['Sem custos', '—']], { destaque: true });
    y += Math.max(h6, h7 + 10 + h8) + 22;

    // resumo por área
    const hRes = 20 + AREAS.length * 18 + 70;
    if (y + hRes > H - 50) y = novaPagina();
    fonte(9, 'bold'); cor(T.cor); txt('RESUMO POR ÁREA', M, y);
    if (prev) {
      fonte(7.8, 'bold'); cor(C.cinza);
      txt('Final', M + CW - 245, y, { align: 'right' }); txt('Prévia (PVI)', M + CW - 150, y, { align: 'right' }); txt('Diferença', M + CW - 50, y, { align: 'right' }); txt('%', M + CW, y, { align: 'right' });
    }
    y += 8;
    for (const a of AREAS) {
      const v = r.areas[a.k]; y += 18;
      fill(a.cor); doc.rect(M, y - 7.5, 7.5, 7.5, 'F');
      fonte(8.5); cor(C.texto); txt(`${a.num} · ${a.nome}`, M + 15, y);
      if (prev) {
        const pv = prev.areas[a.k], dif = v - pv;
        fonte(8.5, 'bold'); cor(T.cor); txt(R(v), M + CW - 245, y, { align: 'right' });
        fonte(8.5); cor(C.cinza); txt(R(pv), M + CW - 150, y, { align: 'right' });
        cor(Math.abs(dif) < 0.005 ? C.cinza : dif > 0 ? C.verm : C.verde); txt(Math.abs(dif) < 0.005 ? '—' : (dif > 0 ? '+' : '') + fmt(dif, 2), M + CW - 50, y, { align: 'right' });
        txt(pv && Math.abs(dif) >= 0.005 ? (dif > 0 ? '+' : '') + fmt(dif / pv * 100, 1) + '%' : '', M + CW, y, { align: 'right' });
      } else {
        fonte(8.5, 'bold'); cor(C.texto); txt(R(v), M + CW - 60, y, { align: 'right' });
        fonte(8.5); cor(C.cinza); txt(PC(r.total ? v / r.total : 0), M + CW, y, { align: 'right' });
      }
      draw(C.linha); doc.setLineWidth(0.5); doc.line(M, y + 5, M + CW, y + 5);
    }
    y += 16;
    fill(T.claro); doc.roundedRect(M, y, CW, prev ? 52 : 36, 4, 4, 'F');
    fonte(10, 'bold'); cor(C.texto); txt('Valor total da operação', M + 12, y + 22);
    fonte(16, 'bold'); cor(T.cor); txt(R(r.total), M + CW - 12, y + 24, { align: 'right' });
    if (prev) {
      const dif = r.total - prev.total;
      fonte(8); cor(C.cinza);
      txt(`Prévia (PVI de ${dmy(op.previa.data)}): ${R(prev.total)} · diferença ${dif >= 0 ? '+' : '-'}${R(Math.abs(dif))}${prev.total ? ` (${dif >= 0 ? '+' : ''}${fmt(dif / prev.total * 100, 1)}%)` : ''}`, M + CW - 12, y + 42, { align: 'right' });
    }
    y += (prev ? 52 : 36) + 14;
    if (d.obs) { fonte(8.5, 'bold'); cor(C.texto); txt('Observações', M, y); fonte(8.5); cor(C.texto); const ls = doc.splitTextToSize(d.obs, CW); txt(ls, M, y + 12); }

    // rodapés
    const totalPag = doc.getNumberOfPages();
    for (let i = 1; i <= totalPag; i++) {
      doc.setPage(i); fonte(7.5); cor(C.texto);
      txt(T.rodape, M, H - 22); txt(`Página ${i} de ${totalPag}`, W - M, H - 22, { align: 'right' });
    }
    return doc;
  }

  function nomeArquivo(d, tipo) {
    const imp = ((d && d.importador && d.importador.nome) || 'cliente').replace(/[\\/:*?"<>|]+/g, ' ').trim().replace(/\s+/g, '_');
    return `${tipo === 'rfi' ? 'RFI' : 'PVI'}_${imp}_${(d && d.data) || ''}.pdf`;
  }

  const api = { calcular, pdf, novo, paraRFI, nomeArquivo, LINHAS, AREAS, IMPOSTOS, REGIMES, num: n, fmt };
  if (typeof module === 'object' && module.exports) module.exports = api; else raiz.SmarthubPVI = api;
})(typeof window !== 'undefined' ? window : this);
