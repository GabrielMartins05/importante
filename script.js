(function () {
    'use strict';

    const STORAGE_KEY = 'painel_dados';
    const STORAGE_KEY_CONCLUIDOS = 'painel_mostrar_concluidos';
    // No app de celular (Capacitor) os avisos chegam como notificação; no site, só ao abrir o painel.
    const NATIVO = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    const PLUGINS = NATIVO ? window.Capacitor.Plugins : {};
    const HORA_AVISO = 9;

    const ICONE = {
        check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
        mais: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.500" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="18.500" cy="12" r="2"/></svg>',
        x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
        sino: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
        repete: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11a7 7 0 0 1 12.5-4.3L19 9M20 13a7 7 0 0 1-12.5 4.3L5 15"/><path d="M19 4.5V9h-4.5M5 19.5V15h4.5"/></svg>',
        calendario: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
    };

    const $ = (id) => document.getElementById(id);

    // As 8 cores prontas (as mesmas de antes). cor = tom forte (barra), cor2 = tom claro (topo e letras).
    const CORES = [
        { cor: '#454c60', cor2: '#a8a394' }, { cor: '#7148ad', cor2: '#b094dc' }, { cor: '#4d4fd8', cor2: '#9698f0' }, { cor: '#5e6340', cor2: '#a8ab78' },
        { cor: '#8c4085', cor2: '#d394cb' }, { cor: '#2d58ad', cor2: '#8fbde6' }, { cor: '#7a4f28', cor2: '#d3a667' }, { cor: '#8e4c5a', cor2: '#d795a5' },
    ];

    function hexParaHsl(hex) {
        const n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
        let h = 0, sat = 0;
        if (d) {
            sat = d / (1 - Math.abs(2 * l - 1));
            h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
            h *= 60;
            if (h < 0) h += 360;
        }
        return [h, sat * 100, l * 100];
    }

    // Cor livre: o tom claro fica sempre legível nas letras sobre a lista preta e no título preto do topo.
    function corLivre(hex) {
        const [h, sat, l] = hexParaHsl(hex);
        const claro = Math.min(82, Math.max(62, l));
        return { cor: `hsl(${h.toFixed(0)} ${Math.min(sat, 70).toFixed(0)}% ${Math.min(45, claro - 22).toFixed(0)}%)`, cor2: `hsl(${h.toFixed(0)} ${Math.min(sat, 75).toFixed(0)}% ${claro.toFixed(0)}%)` };
    }

    function coresDoTopico(topicoId) {
        const t = typeof topicoId === 'object' ? topicoId : estado.topicos.find((x) => x.id === topicoId);
        if (!t) return CORES[0];
        if (typeof t.cor === 'string' && /^#[0-9a-f]{6}$/i.test(t.cor)) return corLivre(t.cor);
        if (Number.isInteger(t.cor) && CORES[t.cor]) return CORES[t.cor];
        return CORES[t.id % 8]; // Categorias antigas, sem cor escolhida, ficam como sempre foram.
    }

    function estiloCor(topicoId) {
        const c = coresDoTopico(topicoId);
        return `--cor: ${c.cor}; --cor2: ${c.cor2};`;
    }

    function estadoPadrao() {
        return { topicos: [], itens: [], agenda: [], proximoTopicoId: 1, proximoItemId: 1, proximoAgendaId: 1 };
    }

    function ler(chave) {
        try { return localStorage.getItem(chave); } catch (e) { return null; }
    }

    function carregarEstado() {
        try {
            const bruto = ler(STORAGE_KEY);
            if (bruto) return Object.assign(estadoPadrao(), JSON.parse(bruto));
        } catch (e) { /* dado ilegível: começa do que houver abaixo */ }
        return window.PAINEL_INICIAL ? JSON.parse(JSON.stringify(window.PAINEL_INICIAL)) : estadoPadrao();
    }

    let estado = carregarEstado();
    let mostrarConcluidos = ler(STORAGE_KEY_CONCLUIDOS) === '1';
    let avisouFalha = false;

    function salvarEstado() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(estado));
            if (NATIVO) reagendarAvisos();
        } catch (e) {
            if (!avisouFalha) {
                avisouFalha = true;
                avisar('Não consegui salvar neste navegador. Libere espaço e tente de novo.');
            }
        }
    }

    function isoDe(d) {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function hojeISO() {
        return isoDe(new Date());
    }

    function dataDe(iso) {
        const [a, m, d] = iso.split('-').map(Number);
        return new Date(a, m - 1, d);
    }

    function somarDias(iso, n) {
        const d = dataDe(iso);
        d.setDate(d.getDate() + n);
        return isoDe(d);
    }

    const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

    // A data é só para organizar: nunca aparece como atrasada.
    function textoData(iso) {
        const hoje = hojeISO();
        if (iso === hoje) return 'Hoje';
        if (iso === somarDias(hoje, 1)) return 'Amanhã';
        if (iso === somarDias(hoje, -1)) return 'Ontem';
        const d = dataDe(iso);
        const ano = d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : '';
        return `${d.getDate()} ${MESES[d.getMonth()]}${ano}`;
    }

    function textoDiaLongo(iso) {
        const t = dataDe(iso).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
        return t.charAt(0).toUpperCase() + t.slice(1);
    }

    let timerAviso = null;
    let copiaDesfazer = null;

    function avisar(texto, podeDesfazer) {
        $('aviso-texto').textContent = texto;
        $('aviso-desfazer').hidden = !podeDesfazer;
        $('aviso').hidden = false;
        clearTimeout(timerAviso);
        timerAviso = setTimeout(() => { $('aviso').hidden = true; copiaDesfazer = null; }, podeDesfazer ? 6000 : 3500);
    }

    function guardarCopia() {
        copiaDesfazer = JSON.stringify(estado);
    }

    let animar = null; // { id, classe } do item que anima no próximo desenho da lista.

    function sairDaLista(item) {
        const texto = $(`item-${item.id}`), linha = texto && texto.closest('.item');
        if (!linha || matchMedia('(prefers-reduced-motion: reduce)').matches) { atualizarCartao(item.topico_id); return; }
        linha.classList.add('saindo');
        setTimeout(() => atualizarCartao(item.topico_id), 260);
    }

    function itensDoTopico(topicoId) {
        return estado.itens.filter((i) => i.topico_id === topicoId);
    }

    function itensVisiveis(topicoId) {
        return itensDoTopico(topicoId)
            .filter((i) => mostrarConcluidos || !i.concluido)
            .sort((a, b) => (a.concluido - b.concluido) || (b.id - a.id));
    }

    function criarItem(topicoId, titulo, data) {
        const item = { id: estado.proximoItemId++, topico_id: topicoId, titulo, concluido: 0, criado_em: hojeISO() };
        if (data) item.data = data;
        estado.itens.push(item);
        animar = { id: item.id, classe: 'entrando' };
        salvarEstado();
        atualizarCartao(topicoId);
        redesenharCalendario();
    }

    // Um só seletor de data nativo serve o painel todo; ele abre perto do botão tocado.
    let aoEscolherData = null;
    function escolherData(atual, ancora, aoEscolher) {
        const seletor = $('seletor-data'), r = ancora.getBoundingClientRect();
        aoEscolherData = aoEscolher;
        seletor.value = atual || '';
        seletor.style.left = `${Math.round(r.left)}px`;
        seletor.style.top = `${Math.round(r.bottom)}px`;
        try { seletor.showPicker(); } catch (e) { seletor.focus(); seletor.click(); }
    }
    $('seletor-data').addEventListener('change', () => {
        if (aoEscolherData) aoEscolherData($('seletor-data').value || null);
    });

    function mudarData(item, ancora) {
        escolherData(item.data, ancora, (nova) => {
            if (!nova || nova === item.data) return; // A data só sai junto com o item, quando ele é excluído.
            item.data = nova;
            salvarEstado();
            atualizarCartao(item.topico_id);
            redesenharCalendario();
        });
    }

    function alternarItem(item) {
        guardarCopia();
        item.concluido = item.concluido ? 0 : 1;
        salvarEstado();
        if (item.concluido && !mostrarConcluidos) sairDaLista(item);
        else {
            animar = { id: item.id, classe: 'marcando' };
            atualizarCartao(item.topico_id);
        }
        if (item.concluido) avisar(`Concluído: ${item.titulo}`, true);
        else { copiaDesfazer = null; $('aviso').hidden = true; }
        redesenharCalendario();
    }

    function apagarItem(item) {
        guardarCopia();
        estado.itens = estado.itens.filter((i) => i.id !== item.id);
        salvarEstado();
        sairDaLista(item);
        avisar(`Excluído: ${item.titulo}`, true);
        redesenharCalendario();
    }

    function el(tag, props, filhos) {
        const elemento = document.createElement(tag);
        Object.entries(props || {}).forEach(([chave, valor]) => {
            if (chave === 'class') elemento.className = valor;
            else if (chave === 'text') elemento.textContent = valor;
            else if (chave === 'html') elemento.innerHTML = valor;
            else elemento.setAttribute(chave, valor);
        });
        (filhos || []).forEach((filho) => filho && elemento.appendChild(filho));
        return elemento;
    }

    function ajustarAltura(area) {
        if (!area.isConnected || !area.clientWidth) return; // escondido: mede quando aparecer
        area.style.height = 'auto';
        area.style.height = `${area.scrollHeight}px`;
    }

    // Remede o texto sempre que a largura dele muda (aba que volta a aparecer, cartão que muda de tamanho, giro do celular)
    const larguras = new WeakMap();
    const observarLargura = 'ResizeObserver' in window ? new ResizeObserver((entradas) => {
        entradas.forEach(({ target }) => {
            const largura = target.clientWidth;
            if (largura && larguras.get(target) !== largura) {
                larguras.set(target, largura);
                ajustarAltura(target);
            }
        });
    }) : null;

    function linhaItem(item, noCalendario) {
        const marcar = el('button', {
            type: 'button',
            class: 'marcar',
            role: 'checkbox',
            'aria-checked': String(!!item.concluido),
            'aria-label': `Concluir ${item.titulo}`,
        }, [el('span', { html: ICONE.check })]);
        marcar.addEventListener('click', () => alternarItem(item));

        const texto = el('textarea', { id: `${noCalendario ? 'cal-' : ''}item-${item.id}`, class: 'item-texto', rows: '1', 'aria-label': 'Texto do item' });
        texto.value = item.titulo;
        texto.addEventListener('input', () => ajustarAltura(texto));
        if (observarLargura) observarLargura.observe(texto);
        texto.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); texto.blur(); }
        });
        texto.addEventListener('blur', () => {
            const novo = texto.value.replace(/\s+/g, ' ').trim();
            if (novo && novo !== item.titulo) {
                item.titulo = novo;
                salvarEstado();
            }
            texto.value = item.titulo;
            ajustarAltura(texto);
        });

        const excluir = el('button', { type: 'button', class: 'btn-icone', 'aria-label': `Excluir ${item.titulo}`, html: ICONE.x });
        excluir.addEventListener('click', () => apagarItem(item));

        const corpo = el('div', { class: 'item-corpo' }, [texto]);
        let porData = null;
        if (noCalendario) {
            const topico = estado.topicos.find((t) => t.id === item.topico_id);
            corpo.appendChild(el('span', { class: 'item-categoria', text: topico ? topico.nome : '' }));
            porData = el('button', { type: 'button', class: 'btn-icone btn-data', 'aria-label': `Mudar a data de ${item.titulo}`, html: ICONE.calendario });
            porData.addEventListener('click', () => mudarData(item, porData));
        } else if (item.data) {
            const etiqueta = el('button', { type: 'button', class: 'item-data', 'aria-label': `Data: ${textoDiaLongo(item.data)}. Toque para mudar` }, [
                el('span', { html: ICONE.calendario }), el('span', { text: textoData(item.data) }),
            ]);
            etiqueta.addEventListener('click', () => mudarData(item, etiqueta));
            corpo.appendChild(etiqueta);
        } else {
            porData = el('button', { type: 'button', class: 'btn-icone btn-data', 'aria-label': `Pôr uma data em ${item.titulo}`, html: ICONE.calendario });
            porData.addEventListener('click', () => mudarData(item, porData));
        }

        const extra = animar && animar.id === item.id ? ` ${animar.classe}` : '';
        const cor = '';
        const propsLinha = { class: `item${item.concluido ? ' feito' : ''}${extra}${cor}` };
        if (noCalendario) propsLinha.style = estiloCor(item.topico_id);
        return el('li', propsLinha, [marcar, corpo, porData, excluir]);
    }

    function textoContagem(topicoId) {
        const todos = itensDoTopico(topicoId), feitos = todos.filter((i) => i.concluido).length, faltam = todos.length - feitos;
        if (!todos.length) return '0 a fazer';
        if (!feitos) return faltam === 1 ? '1 a fazer' : `${faltam} a fazer`;
        return `${feitos} de ${todos.length} ${todos.length === 1 ? 'feito' : 'feitos'}`;
    }

    function atualizarResumo() {
        const faltam = estado.itens.filter((i) => !i.concluido).length, cats = estado.topicos.length;
        const parte1 = faltam === 1 ? '1 coisa esperando' : `${faltam} coisas esperando`;
        $('resumo').textContent = cats ? `${parte1} em ${cats} ${cats === 1 ? 'categoria' : 'categorias'}` : 'Crie sua primeira categoria';
    }

    function atualizarCartao(topicoId) {
        const cartao = document.querySelector(`[data-topico="${topicoId}"]`);
        if (!cartao) return;
        const todos = itensDoTopico(topicoId), feitos = todos.filter((i) => i.concluido).length;
        cartao.querySelector('.contagem').textContent = textoContagem(topicoId);

        const barra = cartao.querySelector('.progresso');
        barra.hidden = !feitos;
        barra.firstChild.style.width = `${todos.length ? Math.round(feitos / todos.length * 100) : 0}%`;

        const lista = cartao.querySelector('.lista');
        lista.innerHTML = '';
        const visiveis = itensVisiveis(topicoId);
        if (visiveis.length) visiveis.forEach((item) => lista.appendChild(linhaItem(item)));
        else lista.appendChild(el('li', { class: 'vazio', text: todos.length ? 'Tudo feito por aqui.' : 'Nada aqui ainda.' }));
        lista.querySelectorAll('.item-texto').forEach(ajustarAltura);
        animar = null;
        atualizarResumo();
    }

    function cartaoTopico(topico) {
        const editar = el('button', { type: 'button', class: 'btn-icone', 'aria-label': `Editar ${topico.nome}`, html: ICONE.mais });
        editar.addEventListener('click', () => abrirCategoria(topico));

        const campo = el('input', { type: 'text', id: `novo-${topico.id}`, placeholder: 'Adicionar item', 'aria-label': `Adicionar item em ${topico.nome}`, autocomplete: 'off' });
        let dataNova = null;
        const botaoData = el('button', { type: 'button', class: 'adicionar-data' });
        const mostrarDataNova = () => {
            botaoData.innerHTML = ICONE.calendario + (dataNova ? `<span>${textoData(dataNova)}</span>` : '');
            botaoData.classList.toggle('com-data', !!dataNova);
            botaoData.setAttribute('aria-label', dataNova ? `Data do novo item: ${textoDiaLongo(dataNova)}. Toque para mudar` : 'Pôr uma data no novo item');
        };
        mostrarDataNova();
        botaoData.addEventListener('click', () => escolherData(dataNova, botaoData, (nova) => { dataNova = nova; mostrarDataNova(); campo.focus(); }));
        const form = el('form', { class: 'adicionar' }, [el('button', { type: 'submit', 'aria-label': 'Adicionar' }, [el('span', { text: '+' })]), campo, botaoData]);
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const titulo = campo.value.trim();
            if (titulo) {
                criarItem(topico.id, titulo, dataNova);
                dataNova = null;
                mostrarDataNova();
            }
            campo.value = '';
            campo.focus(); // O campo fica pronto para o próximo item.
        });

        return el('section', { class: 'cartao', 'data-topico': topico.id, style: `--ordem: ${estado.topicos.indexOf(topico)}; ${estiloCor(topico)}` }, [
            el('div', { class: 'cartao-topo' }, [
                el('div', { class: 'cartao-titulo' }, [el('h2', { text: topico.nome }), el('p', { class: 'contagem' })]),
                editar,
            ]),
            el('div', { class: 'progresso' }, [el('i')]),
            el('div', { class: 'caixa' }, [el('ul', { class: 'lista' }), form]),
        ]);
    }

    function renderizar() {
        const grid = $('grid-topicos');
        grid.innerHTML = '';
        if (!estado.topicos.length) grid.appendChild(el('p', { class: 'sem-categorias', text: 'Crie uma categoria, como Comprar ou Filmes, para começar.' }));
        estado.topicos.forEach((topico) => {
            grid.appendChild(cartaoTopico(topico));
            atualizarCartao(topico.id);
        });
        atualizarResumo();
        $('btn-toggle-concluidos').setAttribute('aria-checked', String(mostrarConcluidos));
        redesenharCalendario();
    }

    // ---------- Calendário ----------
    let vendoCalendario = false;
    let calModo = 'geral'; // geral: tudo; dia, semana, mes: só o que se repete daquele jeito
    let calMes = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    let calDia = hojeISO();

    function redesenharCalendario() {
        if (vendoCalendario) desenharCalendario();
    }

    function mostrarAba(calendario) {
        if (organizando) sairOrganizar();
        vendoCalendario = calendario;
        $('aba-listas').setAttribute('aria-selected', String(!calendario));
        $('aba-calendario').setAttribute('aria-selected', String(calendario));
        $('abas').classList.toggle('no-calendario', calendario);
        $('grid-topicos').hidden = calendario;
        $('calendario').hidden = !calendario;
        $('btn-toggle-concluidos').hidden = calendario;
        if (calendario) {
            desenharCalendario();
            $('calendario').classList.remove('abrindo');
            void $('calendario').offsetWidth;
            $('calendario').classList.add('abrindo');
        } else renderizar();
        window.scrollTo({ top: 0 });
    }

    function itensComData() {
        const porDia = new Map();
        estado.itens.forEach((i) => {
            if (!i.data) return;
            if (!porDia.has(i.data)) porDia.set(i.data, []);
            porDia.get(i.data).push(i);
        });
        porDia.forEach((lista) => lista.sort((a, b) => (a.concluido - b.concluido) || (a.id - b.id)));
        return porDia;
    }

    // ---------- Agenda: coisas para lembrar, de um dia só ou que se repetem ----------
    // Cada uma é guardada uma vez só, com a regra: repete (nao, dia, semana, mes, ano) e intervalo (a cada N).
    // Os dias são calculados, e cada jeito de repetir que existir vira um filtro do calendário sozinho.
    const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
    const ORDEM_REPETE = { nao: 0, ano: 1, mes: 2, semana: 3, dia: 4 };
    const UNIDADE = { dia: ['dia', 'dias'], semana: ['semana', 'semanas'], mes: ['mês', 'meses'], ano: ['ano', 'anos'] };
    const CORES_FILTRO = ['#8fd8c4', '#8fbde6', '#f0c27b', '#f29bb5', '#c7a7f2', '#a8d98a', '#f2a97c', '#7fd0e0'];

    function agenda() {
        if (!Array.isArray(estado.agenda)) estado.agenda = [];
        if (!estado.proximoAgendaId) estado.proximoAgendaId = 1;
        return estado.agenda;
    }

    const intervalo = (a) => Math.max(1, a.intervalo || 1);
    const tipoDe = (a) => (a.repete === 'nao' ? 'nao' : `${a.repete}-${intervalo(a)}`);
    const diasEntre = (de, ate) => Math.round((dataDe(ate) - dataDe(de)) / 864e5);

    function ocorre(a, iso) {
        if (iso < a.data) return false;
        const d = dataDe(iso), ini = dataDe(a.data), n = intervalo(a);
        const ultimoDoMes = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
        if (a.repete === 'dia') return diasEntre(a.data, iso) % n === 0;
        if (a.repete === 'semana') {
            const semanas = Math.floor(diasEntre(somarDias(a.data, -ini.getDay()), iso) / 7); // semanas contadas de domingo a sábado
            return semanas % n === 0 && (a.dias || []).includes(d.getDay());
        }
        if (a.repete === 'mes') {
            const meses = (d.getFullYear() - ini.getFullYear()) * 12 + d.getMonth() - ini.getMonth();
            return meses % n === 0 && d.getDate() === Math.min(ini.getDate(), ultimoDoMes); // dia 31 cai no último dia dos meses curtos
        }
        if (a.repete === 'ano') {
            return (d.getFullYear() - ini.getFullYear()) % n === 0 && d.getMonth() === ini.getMonth() && d.getDate() === Math.min(ini.getDate(), ultimoDoMes);
        }
        return iso === a.data;
    }

    function agendaDoDia(iso) {
        return agenda().filter((a) => ocorre(a, iso)).sort((x, y) => (ORDEM_REPETE[x.repete] - ORDEM_REPETE[y.repete]) || (intervalo(x) - intervalo(y)) || (x.id - y.id));
    }

    function feitoEm(a, iso) {
        return (a.feitos || []).includes(iso);
    }

    // Nome do filtro de cada jeito de repetir.
    function nomeTipo(tipo) {
        const [r, num] = tipo.split('-'), n = Number(num);
        const especiais = { 'dia-1': 'Diário', 'semana-1': 'Semanal', 'semana-2': 'Quinzenal', 'mes-1': 'Mensal', 'mes-2': 'Bimestral', 'mes-3': 'Trimestral', 'mes-6': 'Semestral', 'ano-1': 'Anual' };
        return especiais[tipo] || `A cada ${n} ${UNIDADE[r][1]}`;
    }

    function textoDias(dias) {
        const lista = [...dias].sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7));
        if (lista.length === 7) return 'Todo dia';
        if (lista.length === 5 && [1, 2, 3, 4, 5].every((n) => lista.includes(n))) return 'Segunda a sexta';
        if (lista.length === 2 && lista.includes(0) && lista.includes(6)) return 'Fim de semana';
        if (lista.length === 1) return `${lista[0] === 0 || lista[0] === 6 ? 'Todo' : 'Toda'} ${SEMANA[lista[0]]}`;
        return lista.map((n) => SEMANA[n].slice(0, 3)).join(', ');
    }

    function textoRepete(a) {
        const n = intervalo(a), ini = dataDe(a.data);
        if (a.repete === 'dia') return n === 1 ? 'Todo dia' : `A cada ${n} dias`;
        if (a.repete === 'semana') {
            const dias = textoDias(a.dias || []);
            return n === 1 ? dias : `${dias.replace(/^Tod[oa] /, '')} · ${nomeTipo(tipoDe(a)).toLowerCase()}`;
        }
        if (a.repete === 'mes') return n === 1 ? `Todo dia ${ini.getDate()}` : `Dia ${ini.getDate()} · ${nomeTipo(tipoDe(a)).toLowerCase()}`;
        if (a.repete === 'ano') {
            const quando = `${ini.getDate()} de ${ini.toLocaleDateString('pt-BR', { month: 'long' })}`;
            return n === 1 ? `Todo ${quando}` : `${quando} · a cada ${n} anos`;
        }
        return textoData(a.data);
    }

    // Tipos que existem agora, na ordem: diário primeiro, depois do mais curto ao mais longo.
    function tiposExistentes() {
        const tipos = [...new Set(agenda().filter((a) => a.repete !== 'nao').map(tipoDe))];
        const dur = (t) => { const [r, n] = t.split('-'); return { dia: 1, semana: 7, mes: 30, ano: 365 }[r] * Number(n); };
        return tipos.sort((x, y) => dur(x) - dur(y));
    }

    // Cor de cada filtro: a escolhida (cores_agenda[tipo]) ou uma pronta. Clareada para o texto preto ler bem.
    function corDoTipo(tipo) {
        const escolhida = (estado.cores_agenda || {})[tipo];
        if (escolhida && /^#[0-9a-f]{6}$/i.test(escolhida)) return corLivre(escolhida).cor2;
        const fixas = { 'dia-1': 0, 'semana-1': 1, 'mes-1': 2, 'ano-1': 3 };
        if (tipo in fixas) return CORES_FILTRO[fixas[tipo]];
        let h = 0;
        for (const c of tipo) h = (h * 31 + c.charCodeAt(0)) % 997;
        return CORES_FILTRO[4 + (h % 4)];
    }

    function linhaAgenda(a, iso) {
        const feito = feitoEm(a, iso);
        const marcar = el('button', { type: 'button', class: 'marcar', role: 'checkbox', 'aria-checked': String(feito), 'aria-label': `Feito: ${a.titulo}` }, [el('span', { html: ICONE.check })]);
        marcar.addEventListener('click', () => {
            const feitos = (a.feitos || []).filter((x) => x !== iso && x >= somarDias(hojeISO(), -62)); // guarda só os últimos dois meses
            if (!feito) feitos.push(iso);
            a.feitos = feitos;
            salvarEstado();
            animar = { id: `ag-${a.id}`, classe: 'marcando' };
            desenharCalendario();
        });
        const abrir = el('button', { type: 'button', class: 'agenda-corpo', 'aria-label': `Editar ${a.titulo}` }, [
            el('span', { class: 'agenda-titulo', text: a.titulo }),
            el('span', { class: 'agenda-quando' }, [
                el('span', { html: a.repete === 'nao' ? ICONE.calendario : ICONE.repete }), el('span', { text: textoRepete(a) }),
                a.lembrar ? el('span', { class: 'agenda-sino', html: `${ICONE.sino}<span>avisa</span>` }) : null,
            ]),
        ]);
        abrir.addEventListener('click', () => abrirAgenda(a));
        const extra = animar && animar.id === `ag-${a.id}` ? ` ${animar.classe}` : '';
        const props = { class: `item agenda-item${feito ? ' feito' : ''}${extra}` };
        if (a.repete !== 'nao') props.style = `--cor: ${corDoTipo(tipoDe(a))}; --cor2: ${corDoTipo(tipoDe(a))};`;
        return el('li', props, [marcar, abrir]);
    }

    let agEditando = null, agRepete = 'nao', agIntervalo = 1, agDias = [], agLembrar = false, agExcluirArmado = false;

    function desenharFormAgenda() {
        document.querySelectorAll('#ag-repete [role="radio"]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.repete === agRepete)));
        const repete = agRepete !== 'nao';
        $('ag-cada').hidden = !repete;
        if (repete) {
            if (document.activeElement !== $('ag-cada-n')) $('ag-cada-n').value = String(agIntervalo); // não atrapalha quem está digitando
            $('ag-cada-unidade').textContent = UNIDADE[agRepete][agIntervalo === 1 ? 0 : 1];
            $('ag-menos').disabled = agIntervalo <= 1;
        }
        const dias = $('ag-dias');
        dias.hidden = agRepete !== 'semana';
        dias.innerHTML = '';
        [1, 2, 3, 4, 5, 6, 0].forEach((n) => {
            const b = el('button', { type: 'button', 'aria-pressed': String(agDias.includes(n)), 'aria-label': SEMANA[n], text: SEMANA[n].charAt(0).toUpperCase() });
            b.addEventListener('click', () => {
                agDias = agDias.includes(n) ? agDias.filter((x) => x !== n) : [...agDias, n];
                desenharFormAgenda();
            });
            dias.appendChild(b);
        });
        const data = $('ag-data').value;
        $('ag-data-nome').textContent = repete ? 'A partir de' : 'Dia';
        let explica = '';
        if (repete && data && !(agRepete === 'semana' && !agDias.length)) {
            const previa = { repete: agRepete, intervalo: agIntervalo, dias: agDias, data };
            explica = `${textoRepete(previa).replace(/^./, (c) => c.toUpperCase())}. Vai para o filtro "${nomeTipo(tipoDe(previa))}".`;
            if (agRepete === 'dia' && agIntervalo === 1) explica += ' Não marca o calendário, porque vale para todo dia.';
            if ((agRepete === 'mes' || agRepete === 'ano') && dataDe(data).getDate() > 28) explica += ' Nos meses mais curtos, cai no último dia.';
        } else if (agRepete === 'semana') explica = 'Escolha os dias da semana.';
        $('ag-explica').textContent = explica;
        $('ag-explica').hidden = !explica;
        $('ag-lembrar').setAttribute('aria-checked', String(agLembrar));
        $('ag-lembrar-explica').textContent = !agLembrar ? 'Só fica marcado no calendário, sem aviso.'
            : !repete ? `Avisa na véspera e no dia${NATIVO ? `, às ${HORA_AVISO}h` : ', quando você abrir o painel'}.`
                : `Avisa em cada dia em que acontecer${NATIVO ? `, às ${HORA_AVISO}h` : ', quando você abrir o painel'}.`;
    }

    function abrirAgenda(a, tituloNovo) {
        agEditando = a || null;
        const [rFiltro, nFiltro] = calModo === 'geral' ? ['nao', 1] : [calModo.split('-')[0], Number(calModo.split('-')[1])];
        agRepete = a ? a.repete : rFiltro;
        agIntervalo = a ? intervalo(a) : nFiltro;
        $('ag-data').value = a ? a.data : calDia;
        agDias = a && a.dias ? [...a.dias] : [dataDe($('ag-data').value).getDay()];
        agLembrar = a ? !!a.lembrar : false;
        agExcluirArmado = false;
        $('btn-excluir-agenda').textContent = 'Excluir da agenda';
        $('btn-excluir-agenda').classList.remove('armado');
        $('btn-excluir-agenda').hidden = !a;
        $('dlg-agenda-titulo').textContent = a ? 'Editar' : 'Na agenda';
        $('ag-titulo').value = a ? a.titulo : (tituloNovo || '');
        $('erro-agenda').hidden = true;
        desenharFormAgenda();
        $('dlg-agenda').showModal();
        if (!$('ag-titulo').value) $('ag-titulo').focus();
    }

    function erroAgenda(texto) {
        $('erro-agenda').textContent = texto;
        $('erro-agenda').hidden = false;
    }

    $('ag-repete').addEventListener('click', (e) => {
        const b = e.target.closest('[data-repete]');
        if (!b || b.dataset.repete === agRepete) return;
        agRepete = b.dataset.repete;
        agIntervalo = 1; // "20 dias" não vira "20 anos" ao trocar o tipo
        $('ag-cada-n').value = '1';
        desenharFormAgenda();
    });
    $('ag-menos').addEventListener('click', () => { agIntervalo = Math.max(1, agIntervalo - 1); $('ag-cada-n').value = String(agIntervalo); desenharFormAgenda(); });
    $('ag-mais').addEventListener('click', () => { agIntervalo = Math.min(999, agIntervalo + 1); $('ag-cada-n').value = String(agIntervalo); desenharFormAgenda(); });
    $('ag-cada-n').addEventListener('input', (e) => {
        const n = parseInt(e.target.value, 10);
        if (n >= 1) { agIntervalo = Math.min(999, n); desenharFormAgenda(); }
    });
    $('ag-cada-n').addEventListener('blur', (e) => { e.target.value = String(agIntervalo); }); // vazio ou 0 volta para o último número válido
    $('ag-cada-n').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
    $('ag-data').addEventListener('change', desenharFormAgenda);
    $('ag-lembrar').addEventListener('click', () => { agLembrar = !agLembrar; desenharFormAgenda(); });
    $('btn-cancelar-agenda').addEventListener('click', () => $('dlg-agenda').close());
    $('form-agenda').addEventListener('submit', (e) => {
        e.preventDefault();
        const titulo = $('ag-titulo').value.replace(/\s+/g, ' ').trim(), data = $('ag-data').value;
        if (!titulo) { erroAgenda('Escreva o que é.'); return; }
        if (!data) { erroAgenda('Escolha o dia.'); return; }
        if (agRepete === 'semana' && !agDias.length) { erroAgenda('Escolha pelo menos um dia da semana.'); return; }
        const a = agEditando || { id: estado.proximoAgendaId++, criado_em: hojeISO(), feitos: [] };
        const mudouQuando = agEditando && (a.data !== data || a.repete !== agRepete || intervalo(a) !== agIntervalo);
        Object.assign(a, { titulo, data, repete: agRepete, lembrar: agLembrar });
        if (agRepete !== 'nao' && agIntervalo > 1) a.intervalo = agIntervalo; else delete a.intervalo;
        if (agRepete === 'semana') a.dias = agDias; else delete a.dias;
        if (mudouQuando) { delete a.ciente; delete a.ciente_dia; }
        if (!agEditando) { agenda().push(a); animar = { id: `ag-${a.id}`, classe: 'entrando' }; }
        salvarEstado();
        $('dlg-agenda').close();
        if (!ocorre(a, calDia)) { calDia = agRepete === 'nao' ? data : calDia; calMes = new Date(dataDe(calDia).getFullYear(), dataDe(calDia).getMonth(), 1); }
        desenharCalendario();
        setTimeout(verLembretes, 400);
    });
    $('btn-excluir-agenda').addEventListener('click', () => {
        const b = $('btn-excluir-agenda');
        if (!agExcluirArmado) { agExcluirArmado = true; b.textContent = 'Confirmar exclusão'; b.classList.add('armado'); return; }
        guardarCopia();
        estado.agenda = agenda().filter((x) => x !== agEditando);
        salvarEstado();
        $('dlg-agenda').close();
        desenharCalendario();
        avisar(`Excluído: ${agEditando.titulo}`, true);
    });

    // Filtros: o Geral sempre; os outros nascem com o primeiro item daquele jeito e somem com o último.
    function desenharFiltros() {
        const tipos = tiposExistentes();
        if (calModo !== 'geral' && !tipos.includes(calModo)) calModo = 'geral';
        const barra = $('cal-modos');
        barra.innerHTML = '';
        barra.hidden = !tipos.length;
        ['geral', ...tipos].forEach((t) => {
            const b = el('button', { type: 'button', role: 'tab', 'data-modo': t, 'aria-selected': String(t === calModo), text: t === 'geral' ? 'Geral' : nomeTipo(t) });
            if (t !== 'geral') b.style.setProperty('--m', corDoTipo(t));
            barra.appendChild(b);
        });
        const cal = $('calendario');
        cal.classList.toggle('modo-geral', calModo === 'geral');
        cal.style.setProperty('--m', calModo === 'geral' ? '#b094dc' : corDoTipo(calModo));
        $('cal-cor').hidden = calModo === 'geral';
        if (calModo !== 'geral') $('cal-cor-input').value = (estado.cores_agenda || {})[calModo] || corDoTipo(calModo);

        const legenda = $('cal-legenda');
        legenda.innerHTML = '';
        const item = (classe, estilo, texto) => el('span', {}, [el('i', estilo ? { class: classe, style: estilo } : { class: classe }), el('span', { text: texto })]);
        if (calModo === 'geral') {
            legenda.appendChild(item('agenda', '', 'Um dia'));
            legenda.appendChild(item('', '', 'Lista'));
            tipos.filter((t) => t !== 'dia-1').forEach((t) => legenda.appendChild(item('', `background: ${corDoTipo(t)}`, nomeTipo(t))));
        } else if (calModo === 'dia-1') legenda.appendChild(el('span', { text: 'O diário vale para todos os dias, então não marca o calendário' }));
        else legenda.appendChild(item('', `background: ${corDoTipo(calModo)}`, `Dias com ${nomeTipo(calModo).toLowerCase()}`));
    }

    function desenharCalendario() {
        desenharFiltros();
        const ano = calMes.getFullYear(), mes = calMes.getMonth();
        const nomeMes = calMes.toLocaleDateString('pt-BR', { month: 'long' });
        $('cal-mes').textContent = `${nomeMes.charAt(0).toUpperCase()}${nomeMes.slice(1)} ${ano}`;

        const porDia = itensComData(), hoje = hojeISO();
        const recuo = new Date(ano, mes, 1).getDay(), diasNoMes = new Date(ano, mes + 1, 0).getDate();
        const semanas = Math.ceil((recuo + diasNoMes) / 7);
        const grade = $('cal-dias');
        grade.innerHTML = '';
        for (let n = 0; n < semanas * 7; n++) {
            const d = new Date(ano, mes, 1 - recuo + n), iso = isoDe(d), doDia = porDia.get(iso) || [];
            const classes = ['cal-dia'];
            if (d.getMonth() !== mes) classes.push('fora');
            if (iso === hoje) classes.push('hoje');
            if (iso === calDia) classes.push('escolhido');
            const pontos = el('span', { class: 'cal-pontos' });
            const marcas = marcasDoDia(iso, doDia);
            marcas.slice(0, 4).forEach((m) => pontos.appendChild(el('i', m.estilo ? { class: m.classe, style: m.estilo } : { class: m.classe })));
            if (marcas.length > 4) pontos.appendChild(el('b', { text: `+${marcas.length - 4}` }));
            const qtd = marcas.length ? `, ${marcas.length} ${marcas.length === 1 ? 'coisa' : 'coisas'}` : '';
            const botao = el('button', { type: 'button', class: classes.join(' '), 'aria-label': `${textoDiaLongo(iso)}${qtd}`, 'aria-pressed': String(iso === calDia) }, [
                el('span', { class: 'cal-numero', text: String(d.getDate()) }), pontos,
            ]);
            botao.addEventListener('click', () => {
                calDia = iso;
                if (d.getMonth() !== mes) calMes = new Date(d.getFullYear(), d.getMonth(), 1);
                desenharCalendario();
                if (celular.matches) $('cal-painel-dia').scrollIntoView({ behavior: movimentoReduzido.matches ? 'auto' : 'smooth', block: 'nearest' });
            });
            grade.appendChild(botao);
        }

        const prefixo = `${ano}-${String(mes + 1).padStart(2, '0')}`;
        if (calModo === 'geral') {
            let total = [...porDia.entries()].filter(([iso]) => iso.startsWith(prefixo)).reduce((t, [, l]) => t + l.length, 0);
            total += agenda().filter((a) => a.repete === 'nao' && a.data.startsWith(prefixo)).length;
            const repetem = agenda().filter((a) => a.repete !== 'nao').length;
            const partes = [total ? `${total} com data neste mês` : 'Nada com data neste mês'];
            if (repetem) partes.push(`${repetem} que se ${repetem === 1 ? 'repete' : 'repetem'}`);
            $('cal-resumo').textContent = partes.join(' · ');
        } else {
            const n = agenda().filter((a) => tipoDe(a) === calModo).length;
            $('cal-resumo').textContent = `${n} ${n === 1 ? 'coisa' : 'coisas'} · ${nomeTipo(calModo).toLowerCase()}`;
        }

        $('cal-dia-titulo').textContent = calDia === hoje ? `Hoje, ${textoDiaLongo(calDia).replace(/^[^,]+, /, '')}` : textoDiaLongo(calDia);
        const lista = $('cal-dia-lista'), doDia = porDia.get(calDia) || [], ag = agendaDoDia(calDia);
        lista.innerHTML = '';
        if (calModo === 'geral') {
            ag.filter((a) => a.repete === 'nao').forEach((a) => lista.appendChild(linhaAgenda(a, calDia)));
            doDia.forEach((item) => lista.appendChild(linhaItem(item, true)));
            ag.filter((a) => a.repete !== 'nao').forEach((a) => lista.appendChild(linhaAgenda(a, calDia)));
            if (!ag.length && !doDia.length) lista.appendChild(el('li', { class: 'vazio', text: 'Nada marcado para este dia.' }));
        } else {
            const doTipo = ag.filter((a) => tipoDe(a) === calModo);
            doTipo.forEach((a) => lista.appendChild(linhaAgenda(a, calDia)));
            if (!doTipo.length) lista.appendChild(el('li', { class: 'vazio', text: 'Nada deste filtro neste dia.' }));
        }
        $('cal-novo').placeholder = calModo === 'geral' ? 'Pôr neste dia' : `Novo: ${nomeTipo(calModo).toLowerCase()}`;
        lista.querySelectorAll('.item-texto').forEach(ajustarAltura);
        animar = null;
    }

    // Cada filtro marca só o seu tipo; o Geral marca tudo. O diário vale para todo dia e nunca vira marca.
    function marcasDoDia(iso, doDia) {
        const marca = (a) => (a.repete === 'nao'
            ? { classe: `agenda${feitoEm(a, iso) ? ' feito' : ''}` }
            : { classe: `tipo${feitoEm(a, iso) ? ' feito' : ''}`, estilo: `--m: ${corDoTipo(tipoDe(a))}` });
        const repetidas = (filtro) => agenda().filter((a) => a.repete !== 'nao' && tipoDe(a) !== 'dia-1' && filtro(a) && ocorre(a, iso)).map(marca);
        if (calModo !== 'geral') return repetidas((a) => tipoDe(a) === calModo);
        return [
            ...agenda().filter((a) => a.repete === 'nao' && a.data === iso).map(marca),
            ...doDia.map((i) => ({ classe: i.concluido ? 'feito' : '', estilo: estiloCor(i.topico_id) })),
            ...repetidas(() => true),
        ];
    }

    $('cal-modos').addEventListener('click', (e) => {
        const b = e.target.closest('[data-modo]');
        if (!b || b.dataset.modo === calModo) return;
        calModo = b.dataset.modo;
        desenharCalendario();
        b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    $('cal-cor-input').addEventListener('input', (e) => {
        if (calModo === 'geral') return;
        estado.cores_agenda = Object.assign({}, estado.cores_agenda, { [calModo]: e.target.value });
        desenharCalendario();
    });
    $('cal-cor-input').addEventListener('change', () => salvarEstado());

    function mudarMes(n) {
        calMes = new Date(calMes.getFullYear(), calMes.getMonth() + n, 1);
        desenharCalendario();
    }

    $('aba-listas').addEventListener('click', () => { if (vendoCalendario) mostrarAba(false); });
    $('aba-calendario').addEventListener('click', () => { if (!vendoCalendario) mostrarAba(true); });
    $('cal-anterior').addEventListener('click', () => mudarMes(-1));
    $('cal-proximo').addEventListener('click', () => mudarMes(1));
    $('cal-hoje').addEventListener('click', () => {
        calDia = hojeISO();
        calMes = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
        desenharCalendario();
    });
    $('cal-adicionar').addEventListener('submit', (e) => {
        e.preventDefault();
        const campo = $('cal-novo'), titulo = campo.value.trim();
        campo.value = '';
        campo.blur();
        abrirAgenda(null, titulo);
    });

    // No celular, deslizar o mês para o lado troca de mês.
    let deslize = null;
    $('cal-dias').addEventListener('touchstart', (e) => {
        const t = e.touches[0];
        deslize = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
    }, { passive: true });
    $('cal-dias').addEventListener('touchend', (e) => {
        if (!deslize) return;
        const t = e.changedTouches[0], dx = t.clientX - deslize.x, dy = t.clientY - deslize.y;
        deslize = null;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) mudarMes(dx < 0 ? 1 : -1);
    }, { passive: true });

    let emEdicao = null;
    let excluirArmado = false;

    function desarmarExclusao() {
        excluirArmado = false;
        const b = $('btn-excluir-categoria');
        b.textContent = 'Excluir';
        b.classList.remove('armado');
    }

    let corEscolhida = 0;

    function desenharCores() {
        const caixa = $('cores');
        caixa.innerHTML = '';
        CORES.forEach((c, n) => {
            const b = el('button', { type: 'button', class: 'cor-opcao', role: 'radio', 'aria-checked': String(corEscolhida === n), 'aria-label': `Cor ${n + 1}`, style: `--cor2: ${c.cor2}` });
            b.addEventListener('click', () => { corEscolhida = n; desenharCores(); });
            caixa.appendChild(b);
        });
        const livre = typeof corEscolhida === 'string';
        const outra = el('label', { class: `cor-opcao cor-livre${livre ? ' tem-cor' : ''}`, role: 'radio', 'aria-checked': String(livre), title: 'Escolher outra cor', style: livre ? `--cor2: ${corLivre(corEscolhida).cor2}` : '' }, [
            el('span', { class: 'cor-livre-mais', text: '+', 'aria-hidden': 'true' }),
        ]);
        const seletor = el('input', { type: 'color', 'aria-label': 'Escolher qualquer cor' });
        seletor.value = livre ? corEscolhida : '#5ec8a8';
        seletor.addEventListener('input', () => { corEscolhida = seletor.value; outra.style.setProperty('--cor2', corLivre(seletor.value).cor2); outra.classList.add('tem-cor'); caixa.querySelectorAll('[role="radio"]').forEach((r) => r.setAttribute('aria-checked', String(r === outra))); });
        seletor.addEventListener('change', desenharCores);
        outra.appendChild(seletor);
        caixa.appendChild(outra);
    }

    function abrirCategoria(topico) {
        emEdicao = topico || null;
        corEscolhida = topico ? (topico.cor !== undefined && topico.cor !== null ? topico.cor : topico.id % 8) : estado.proximoTopicoId % 8;
        desenharCores();
        desarmarExclusao();
        $('dlg-categoria-titulo').textContent = topico ? 'Editar categoria' : 'Nova categoria';
        $('input-nome-topico').value = topico ? topico.nome : '';
        $('btn-excluir-categoria').hidden = !topico;
        $('btn-organizar').hidden = !topico;
        $('erro-categoria').hidden = true;
        $('dlg-categoria').showModal();
    }

    function erroCategoria(texto) {
        $('erro-categoria').textContent = texto;
        $('erro-categoria').hidden = false;
    }

    $('form-categoria').addEventListener('submit', (e) => {
        e.preventDefault();
        const nome = $('input-nome-topico').value.trim();
        if (!nome) { erroCategoria('Dê um nome para a categoria.'); return; }
        if (emEdicao) { emEdicao.nome = nome; emEdicao.cor = corEscolhida; }
        else estado.topicos.push({ id: estado.proximoTopicoId++, nome, cor: corEscolhida, data_inicio: hojeISO(), data_limite: null });
        salvarEstado();
        $('dlg-categoria').close();
        renderizar();
    });

    $('btn-cancelar-categoria').addEventListener('click', () => $('dlg-categoria').close());

    $('btn-excluir-categoria').addEventListener('click', () => {
        const qtd = itensDoTopico(emEdicao.id).length, b = $('btn-excluir-categoria');
        if (!excluirArmado) {
            excluirArmado = true;
            b.textContent = qtd === 0 ? 'Confirmar exclusão' : qtd === 1 ? 'Excluir com 1 item' : `Excluir com ${qtd} itens`;
            b.classList.add('armado');
            return;
        }
        guardarCopia();
        const nome = emEdicao.nome, id = emEdicao.id;
        estado.topicos = estado.topicos.filter((t) => t.id !== id);
        estado.itens = estado.itens.filter((i) => i.topico_id !== id);
        salvarEstado();
        $('dlg-categoria').close();
        renderizar();
        avisar(`Categoria excluída: ${nome}`, true);
    });

    $('btn-exportar').addEventListener('click', () => {
        if (NATIVO && PLUGINS.Filesystem && PLUGINS.Share) {
            // No app não existe "baixar": salva o arquivo e abre o menu de compartilhar do celular.
            const nome = `apenas-comece-${hojeISO()}.json`;
            PLUGINS.Filesystem.writeFile({ path: nome, data: JSON.stringify({ app: 'apenas-comece', estado }), directory: 'CACHE', encoding: 'utf8' })
                .then((r) => PLUGINS.Share.share({ title: 'Backup do Apenas comece', url: r.uri, dialogTitle: 'Guardar o backup' }))
                .catch((err) => { if (!/cancel/i.test(String(err && err.message))) avisar('Não consegui exportar o backup.'); });
            return;
        }
        const blob = new Blob([JSON.stringify({ app: 'apenas-comece', estado })], { type: 'application/json' });
        const a = el('a', { href: URL.createObjectURL(blob), download: `apenas-comece-${hojeISO()}.json` });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    });

    let backupLido = null;
    $('btn-importar').addEventListener('click', () => $('input-backup').click());
    $('input-backup').addEventListener('change', (e) => {
        const arquivo = e.target.files[0];
        e.target.value = '';
        if (!arquivo) return;
        const leitor = new FileReader();
        leitor.onload = () => {
            let dados = null;
            try { dados = JSON.parse(leitor.result); } catch (err) { /* tratado abaixo */ }
            const novo = dados && dados.app === 'apenas-comece' && dados.estado;
            if (!novo || !Array.isArray(novo.topicos) || !Array.isArray(novo.itens)) {
                avisar('Esse arquivo não é um backup deste painel.');
                return;
            }
            backupLido = novo;
            $('dlg-confirmar-texto').textContent = `Ele tem ${novo.topicos.length} categorias e ${novo.itens.length} itens, e substitui o que está neste navegador.`;
            $('dlg-confirmar').showModal();
        };
        leitor.readAsText(arquivo);
    });
    $('btn-confirmar-nao').addEventListener('click', () => $('dlg-confirmar').close());
    $('btn-confirmar-sim').addEventListener('click', () => {
        guardarCopia();
        estado = Object.assign(estadoPadrao(), backupLido);
        salvarEstado();
        $('dlg-confirmar').close();
        renderizar();
        avisar('Backup importado.', true);
    });

    $('btn-nova-categoria').addEventListener('click', () => abrirCategoria(null));

    $('btn-toggle-concluidos').addEventListener('click', () => {
        mostrarConcluidos = !mostrarConcluidos;
        try { localStorage.setItem(STORAGE_KEY_CONCLUIDOS, mostrarConcluidos ? '1' : '0'); } catch (e) { /* só uma preferência */ }
        renderizar();
    });

    $('aviso-desfazer').addEventListener('click', () => {
        if (!copiaDesfazer) return;
        estado = JSON.parse(copiaDesfazer);
        copiaDesfazer = null;
        salvarEstado();
        renderizar();
        $('aviso').hidden = true;
    });

    window.addEventListener('resize', () => document.querySelectorAll('.item-texto').forEach(ajustarAltura));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => document.querySelectorAll('.item-texto').forEach(ajustarAltura));

    const celular = matchMedia('(max-width: 699px)');
    const movimentoReduzido = matchMedia('(prefers-reduced-motion: reduce)');
    let organizando = false;
    let toque = null;   // Dedo na tela, ainda sem arrastar.
    let arraste = null; // Categoria sendo carregada pelo dedo.
    let timerSegurar = null;

    function entrarOrganizar() {
        organizando = true;
        document.body.classList.add('organizando');
        $('barra-organizar').hidden = false;
        if (navigator.vibrate) navigator.vibrate(15);
    }

    function sairOrganizar() {
        organizando = false;
        document.body.classList.remove('organizando');
        $('barra-organizar').hidden = true;
    }

    const cartoes = () => [...$('grid-topicos').querySelectorAll('.cartao')];

    function guardarOrdem() {
        const ids = cartoes().map((c) => Number(c.dataset.topico));
        estado.topicos.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
        salvarEstado();
    }

    function posicionar() {
        const { el, y, pega } = arraste;
        el.style.transform = 'none';
        const base = el.getBoundingClientRect().top;
        el.style.transform = `translateY(${y - pega - base}px) scale(1.04)`;
    }

    function trocarLugar() {
        const { el, y } = arraste, outros = cartoes().filter((c) => c !== el);
        const proximo = outros.find((c) => { const r = c.getBoundingClientRect(); return y < r.top + r.height / 2; }) || null;
        if ((proximo ? proximo.previousElementSibling : $('grid-topicos').lastElementChild) === el) return;
        const antes = new Map(outros.map((c) => [c, c.getBoundingClientRect().top]));
        $('grid-topicos').insertBefore(el, proximo);
        outros.forEach((c) => {
            const d = antes.get(c) - c.getBoundingClientRect().top;
            if (d && !movimentoReduzido.matches) c.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.32, .72, 0, 1)' });
        });
        if (navigator.vibrate) navigator.vibrate(8);
    }

    function acompanhar() {
        if (!arraste) return;
        if (arraste.y < 90) window.scrollBy(0, -7);
        else if (arraste.y > innerHeight - 130) window.scrollBy(0, 7);
        trocarLugar();
        posicionar();
        requestAnimationFrame(acompanhar);
    }

    function levantar(cartao, y) {
        if (!organizando) entrarOrganizar();
        const r = cartao.getBoundingClientRect();
        if (r.top < 0 || r.bottom > innerHeight) cartao.scrollIntoView({ block: 'center' });
        arraste = { el: cartao, y, pega: cartao.offsetHeight / 2 };
        cartao.classList.add('levantado');
        acompanhar();
    }

    function soltar() {
        const { el } = arraste;
        arraste = null;
        el.classList.remove('levantado');
        el.style.transform = '';
        guardarOrdem();
    }

    function cancelarSegurar() {
        clearTimeout(timerSegurar);
        timerSegurar = null;
    }

    $('grid-topicos').addEventListener('touchstart', (e) => {
        if (!celular.matches || e.touches.length > 1) return;
        const t = e.touches[0], cartao = e.target.closest('.cartao');
        if (!cartao) return;
        if (organizando) { toque = { cartao, x: t.clientX, y: t.clientY }; return; }
        if (!e.target.closest('.cartao-topo') || e.target.closest('button')) return;
        toque = { cartao, x: t.clientX, y: t.clientY };
        cancelarSegurar();
        timerSegurar = setTimeout(() => { if (toque) levantar(toque.cartao, toque.y); }, 420);
    }, { passive: true });

    document.addEventListener('touchmove', (e) => {
        if (!toque && !arraste) return;
        const t = e.touches[0];
        if (arraste) {
            e.preventDefault();
            arraste.y = t.clientY;
            return;
        }
        const andou = Math.hypot(t.clientX - toque.x, t.clientY - toque.y);
        if (organizando) {
            e.preventDefault();
            if (andou > 4) levantar(toque.cartao, t.clientY);
        } else if (andou > 8) {
            cancelarSegurar();
            toque = null;
        }
    }, { passive: false });

    function fimDoToque() {
        cancelarSegurar();
        toque = null;
        if (arraste) soltar();
    }
    document.addEventListener('touchend', fimDoToque);
    document.addEventListener('touchcancel', fimDoToque);
    $('grid-topicos').addEventListener('contextmenu', (e) => { if (celular.matches && e.target.closest('.cartao-topo')) e.preventDefault(); });

    $('btn-fim-organizar').addEventListener('click', sairOrganizar);
    $('btn-organizar').addEventListener('click', () => {
        $('dlg-categoria').close();
        entrarOrganizar();
    });
    celular.addEventListener('change', (e) => { if (!e.matches && organizando) sairOrganizar(); });

    function iniciarFundo() {
        const tela = $('fundo');
        const gl = tela.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
        if (!gl) return; // Sem WebGL, fica o gradiente definido no CSS.

        const vertice = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';
        const fragmento = `
            precision highp float;
            uniform vec2 res;
            uniform float t;
            float acaso(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
            float ruido(vec2 p) {
                vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
                return mix(mix(acaso(i), acaso(i + vec2(1.0, 0.0)), u.x), mix(acaso(i + vec2(0.0, 1.0)), acaso(i + vec2(1.0, 1.0)), u.x), u.y);
            }
            float fbm(vec2 p) {
                float v = 0.0, a = 0.5;
                mat2 g = mat2(0.8, 0.6, -0.6, 0.8);
                for (int i = 0; i < 5; i++) { v += a * ruido(p); p = g * p * 2.02; a *= 0.5; }
                return v;
            }
            float estrelas(vec2 px, float tam, float limite, float raio) {
                vec2 g = px / tam, id = floor(g), c = fract(g) - 0.5;
                float n = acaso(id);
                if (n < limite) return 0.0;
                vec2 lugar = vec2(acaso(id + 3.1), acaso(id + 7.7)) * 0.7 - 0.35;
                float brilho = 0.65 + 0.35 * sin(t * (0.6 + n * 2.2) + n * 40.0);
                return smoothstep(raio / tam, 0.0, length(c - lugar)) * brilho;
            }
            void main() {
                vec2 p = gl_FragCoord.xy / max(res.x, res.y) * 1.7;
                vec2 q = vec2(fbm(p + t * 0.012), fbm(p + vec2(5.2, 1.3) - t * 0.009));
                vec2 r = vec2(fbm(p + 3.4 * q + vec2(1.7, 9.2) + t * 0.007), fbm(p + 3.4 * q + vec2(8.3, 2.8)));
                float f = fbm(p + 3.4 * r);
                float nuvem = smoothstep(0.34, 0.86, f);
                vec3 cor = vec3(0.010, 0.007, 0.035);
                cor += nuvem * mix(vec3(0.05, 0.11, 0.72), vec3(0.42, 0.05, 0.68), clamp(q.x * 1.7 - 0.25, 0.0, 1.0));
                cor += pow(nuvem, 2.6) * mix(vec3(0.95, 0.12, 0.55), vec3(0.50, 0.68, 1.0), clamp(r.y * 1.7 - 0.35, 0.0, 1.0)) * 0.85;
                float fio = pow(1.0 - abs(sin(f * 13.0 + length(q) * 3.0)), 7.0);
                cor += fio * (0.05 + nuvem) * mix(vec3(0.72, 0.80, 1.0), vec3(1.0, 0.25, 0.70), clamp(r.x * 1.6 - 0.3, 0.0, 1.0)) * 0.75;
                cor *= 0.68; // Nebulosa mais escura; as estrelas entram depois e continuam acesas.
                vec2 px = gl_FragCoord.xy;
                float e = estrelas(px, 26.0, 0.72, 1.1) * 0.6 + estrelas(px + 11.0, 60.0, 0.74, 1.5) + estrelas(px + 37.0, 130.0, 0.80, 2.2) * 1.3;
                cor += e * vec3(0.92, 0.95, 1.0) * (1.0 - nuvem * 0.45);
                gl_FragColor = vec4(cor, 1.0);
            }`;

        const compilar = (tipo, codigo) => {
            const s = gl.createShader(tipo);
            gl.shaderSource(s, codigo);
            gl.compileShader(s);
            return s;
        };
        const prog = gl.createProgram();
        gl.attachShader(prog, compilar(gl.VERTEX_SHADER, vertice));
        gl.attachShader(prog, compilar(gl.FRAGMENT_SHADER, fragmento));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
        gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const local = gl.getAttribLocation(prog, 'p');
        gl.enableVertexAttribArray(local);
        gl.vertexAttribPointer(local, 2, gl.FLOAT, false, 0, 0);
        const uRes = gl.getUniformLocation(prog, 'res'), uT = gl.getUniformLocation(prog, 't');

        const desenhar = (t) => {
            gl.uniform1f(uT, t);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        };
        let tempo = 40;
        const medir = () => {
            const k = Math.min(1, 1100 / Math.max(innerWidth, innerHeight));
            tela.width = Math.round(innerWidth * k);
            tela.height = Math.round(tela.offsetHeight * k);
            gl.viewport(0, 0, tela.width, tela.height);
            gl.uniform2f(uRes, tela.width, tela.height);
            desenhar(tempo);
        };
        medir();
        addEventListener('resize', medir);

        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        let ultimo = 0;
        const quadro = (agora) => {
            requestAnimationFrame(quadro);
            if (document.hidden || agora - ultimo < 83) return;
            tempo += (agora - ultimo) / 1000;
            ultimo = agora;
            desenhar(tempo);
        };
        requestAnimationFrame((agora) => { ultimo = agora; quadro(agora); });
    }

    // ---------- Lembretes: véspera e o próprio dia ----------
    // Avisam ao abrir o app. "Estou ciente" grava no item a data já avisada (ciente = véspera,
    // ciente_dia = no dia), então o aviso não volta, mas aparece de novo se a data do item mudar.
    let lembrete = null;
    function proximoLembrete() {
        const hoje = hojeISO(), amanha = somarDias(hoje, 1);
        const abertos = (dia, campo) => estado.itens.filter((i) => i.data === dia && !i.concluido && i[campo] !== dia);
        // Da agenda, só avisa o que tem "Me avisar"; o que se repete avisa só no próprio dia, nunca na véspera.
        const daAgenda = (dia, campo) => agenda().filter((a) => a.lembrar && ocorre(a, dia) && !feitoEm(a, dia) && a[campo] !== dia && (campo === 'ciente_dia' || a.repete === 'nao'));
        const deHoje = [...daAgenda(hoje, 'ciente_dia'), ...abertos(hoje, 'ciente_dia')];
        if (deHoje.length) return { itens: deHoje, dia: hoje, campo: 'ciente_dia', titulo: deHoje.length === 1 ? `${deHoje[0].titulo} é hoje` : `Há ${deHoje.length} coisas para hoje` };
        const deAmanha = [...daAgenda(amanha, 'ciente'), ...abertos(amanha, 'ciente')];
        if (deAmanha.length) return { itens: deAmanha, dia: amanha, campo: 'ciente', titulo: deAmanha.length === 1 ? `${deAmanha[0].titulo} amanhã` : `Há ${deAmanha.length} coisas para amanhã` };
        return null;
    }
    function verLembretes() {
        if (document.querySelector('dialog[open]')) return;
        lembrete = proximoLembrete();
        if (!lembrete) return;
        $('dlg-lembrete-titulo').textContent = lembrete.titulo;
        $('dlg-lembrete-dia').textContent = textoDiaLongo(lembrete.dia);
        $('dlg-lembrete').showModal();
    }
    function ciente() {
        if (lembrete) lembrete.itens.forEach((i) => { i[lembrete.campo] = lembrete.dia; });
        lembrete = null;
        salvarEstado();
        if ($('dlg-lembrete').open) $('dlg-lembrete').close();
        setTimeout(verLembretes, 400); // Se houver coisas hoje e amanhã, o segundo aviso vem logo depois.
    }
    $('btn-ciente').addEventListener('click', ciente);
    $('dlg-lembrete').addEventListener('cancel', (e) => e.preventDefault()); // Só fecha pelo "Estou ciente".
    document.addEventListener('visibilitychange', () => { if (!document.hidden) verLembretes(); });

    // ---------- App de celular: notificações agendadas no próprio aparelho ----------
    // Recalcula os avisos dos próximos 60 dias sempre que algo é salvo. Às 9h de cada dia sai uma
    // notificação com o que é hoje e o que é amanhã, seguindo as mesmas regras do aviso de dentro do app
    // (o "Estou ciente" e o concluído tiram o item da notificação). Funciona com o app fechado.
    var timerAvisos = null;
    function avisosDoDia(dia) {
        const amanha = somarDias(dia, 1);
        const itens = (d, campo) => estado.itens.filter((i) => i.data === d && !i.concluido && i[campo] !== d);
        const daAgenda = (d, campo) => agenda().filter((a) => a.lembrar && ocorre(a, d) && !feitoEm(a, d) && a[campo] !== d && (campo === 'ciente_dia' || a.repete === 'nao'));
        return { hoje: [...daAgenda(dia, 'ciente_dia'), ...itens(dia, 'ciente_dia')], amanha: [...daAgenda(amanha, 'ciente'), ...itens(amanha, 'ciente')] };
    }
    function reagendarAvisos() {
        clearTimeout(timerAvisos);
        timerAvisos = setTimeout(agendarAvisos, 600);
    }
    async function agendarAvisos() {
        const N = PLUGINS.LocalNotifications;
        if (!N) return;
        try {
            const pendentes = await N.getPending();
            if (pendentes.notifications.length) await N.cancel({ notifications: pendentes.notifications.map((n) => ({ id: n.id })) });
            const agora = new Date(), lista = [];
            for (let k = 0; k < 60; k++) {
                const dia = somarDias(hojeISO(), k), quando = dataDe(dia);
                quando.setHours(HORA_AVISO, 0, 0, 0);
                if (quando <= agora) continue;
                const { hoje, amanha } = avisosDoDia(dia);
                if (!hoje.length && !amanha.length) continue;
                const nomes = (l) => l.map((x) => x.titulo).join(', ');
                const titulo = hoje.length
                    ? (hoje.length === 1 ? `${hoje[0].titulo} é hoje` : `Há ${hoje.length} coisas para hoje`)
                    : (amanha.length === 1 ? `${amanha[0].titulo} amanhã` : `Há ${amanha.length} coisas para amanhã`);
                const corpo = [hoje.length > 1 ? `Hoje: ${nomes(hoje)}` : '', amanha.length && hoje.length ? `Amanhã: ${nomes(amanha)}` : '', !hoje.length && amanha.length > 1 ? nomes(amanha) : '']
                    .filter(Boolean).join('\n') || textoDiaLongo(hoje.length ? dia : somarDias(dia, 1));
                lista.push({ id: Number(dia.replace(/-/g, '')), title: titulo, body: corpo, largeBody: corpo, schedule: { at: quando, allowWhileIdle: true }, channelId: 'avisos', smallIcon: 'ic_stat_aviso', iconColor: '#8b5cf6' });
            }
            if (lista.length) await N.schedule({ notifications: lista });
        } catch (e) { /* sem permissão ou sem o plugin: fica só o aviso de dentro do app */ }
    }
    async function iniciarAvisos() {
        const N = PLUGINS.LocalNotifications;
        if (!N) return;
        try {
            await N.createChannel({ id: 'avisos', name: 'Avisos', description: 'O que é hoje e amanhã', importance: 4, visibility: 1 });
            let p = await N.checkPermissions();
            if (p.display !== 'granted') p = await N.requestPermissions();
        } catch (e) { /* segue sem notificação */ }
        agendarAvisos();
    }
    if (NATIVO) {
        iniciarAvisos();
        document.addEventListener('visibilitychange', () => { if (!document.hidden) reagendarAvisos(); });
        // Botão para testar: manda uma notificação daqui a 5 segundos (dá para fechar o app antes).
        const testar = el('button', { type: 'button', class: 'btn-texto', text: 'Testar notificação' });
        $('btn-exportar').parentNode.appendChild(testar);
        testar.addEventListener('click', async () => {
            const N = PLUGINS.LocalNotifications;
            try {
                const p = await N.checkPermissions();
                if (p.display !== 'granted' && (await N.requestPermissions()).display !== 'granted') { avisar('As notificações estão desligadas nas configurações do celular.'); return; }
                await N.schedule({ notifications: [{ id: 1, title: 'Notificação funcionando', body: 'Os avisos chegam às 9h, mesmo com o app fechado.', schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true }, channelId: 'avisos', smallIcon: 'ic_stat_aviso', iconColor: '#8b5cf6' }] });
                avisar('Chega em 5 segundos. Pode fechar o app para ver.');
            } catch (e) { avisar('Não consegui agendar a notificação.'); }
        });
        // Botão voltar do Android: fecha a janela aberta (menos o aviso, que só fecha no "Estou ciente"); senão, sai.
        if (PLUGINS.App) PLUGINS.App.addListener('backButton', () => {
            const aberta = document.querySelector('dialog[open]');
            if (aberta) { if (aberta.id !== 'dlg-lembrete') aberta.close(); return; }
            if (!$('aba-listas').matches('[aria-selected="true"]')) { $('aba-listas').click(); return; }
            PLUGINS.App.exitApp();
        });
    }

    renderizar();
    iniciarFundo();
    setTimeout(verLembretes, 700);
    $('grid-topicos').classList.add('abrindo');
    setTimeout(() => $('grid-topicos').classList.remove('abrindo'), 1500);
})();
