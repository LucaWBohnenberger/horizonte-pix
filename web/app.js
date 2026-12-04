import qrcode from 'qrcode-generator'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { acharAcesso, autorizar, criarAcesso, temBiometria } from './acesso.js'

const app = document.getElementById('app')
const PESSOAS = ['Ana, sua irmã', 'Beto, seu amigo', 'Carla, sua prima']
const I = {
  voltar: '<path d="M15 5l-7 7 7 7"/>', ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', mais: '<path d="M12 5v14M5 12h14"/>', sair: '<path d="M12 4v13M6 11l6 6 6-6M5 21h14"/>', chave: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18h2"/>',
  prova: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/>', olho: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', pessoa: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/>',
  digital: '<path d="M6 19c1-2 1-4 1-7a5 5 0 0 1 10 0c0 3 0 5-1 8M12 12c0 4 0 6-1 9M3.500 15c.5-1 .5-2 .5-3a8 8 0 0 1 14-5.300M20 12v3"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
}
const ico = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const dec = c => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const reais = c => 'R$\u00a0' + dec(c)
const cotas = c => { const n = (c / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 }); return `${n} ${c === 100 ? 'cota' : 'cotas'}` }
const dorme = ms => new Promise(r => setTimeout(r, ms))

const guardado = (() => { try { return JSON.parse(localStorage.getItem('horizonte')) ?? {} } catch { return {} } })()
const S = { acesso: null, conta: null, pessoas: [], historico: [], oculto: false, ...guardado, dados: null }
const salvar = () => { try { const { dados, ...resto } = S; localStorage.setItem('horizonte', JSON.stringify(resto)) } catch { /* navegação privada: segue sem guardar */ } }

async function api(caminho, corpo) {
  let r
  try { r = await fetch(caminho, corpo ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) } : {}) }
  catch { throw new Error('Sem internet agora. Confira sua conexão e tente de novo.') }
  const d = await r.json().catch(() => ({ mensagem: 'Algo deu errado. Tente de novo.' }))
  if (!r.ok) throw Object.assign(new Error(d.mensagem), { codigo: d.erro })
  return d
}

let relogios = []
const a_cada = (ms, f) => relogios.push(setInterval(f, ms))
function tela(html, classe = '') {
  relogios.forEach(clearInterval); relogios = []
  app.innerHTML = `<section class="tela ${classe}">${html}</section>`
  window.scrollTo(0, 0)
  const h = app.querySelector('h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }) }
}
const no = s => app.querySelector(s)
const ao = (s, f) => no(s)?.addEventListener('click', f)
const topo = '<div class="topo"><button class="voltar" id="voltar" aria-label="Voltar">' + ico('voltar') + '</button></div>'
function recado(m) { app.querySelector('.recado')?.remove(); const d = document.createElement('div'); d.className = 'recado'; d.role = 'alert'; d.textContent = m; app.append(d); setTimeout(() => d.remove(), 6000) }
const amigavel = e => e.name === 'NotAllowedError' ? 'A biometria foi cancelada. Nada aconteceu. Pode tentar de novo.' : e.message
async function ocupado(botao, texto, f) {
  const antes = botao.innerHTML; botao.disabled = true; botao.textContent = texto
  try { return await f() } catch (e) { if (botao.isConnected) { botao.disabled = false; botao.innerHTML = antes } recado(amigavel(e)) }
}

// ---------- cronômetro: começa no toque em "Entrar" (ou "Comprar") e termina com o recibo na tela ----------
let marca = null
const marcar = n => marca?.etapas.push([n, performance.now()])
const iniciarTempo = () => { marca = { inicio: performance.now(), etapas: [] } }

// ---------- entrar ----------
let contaPronta = null
async function entrada() {
  const bio = await temBiometria()
  tela(`<div class="capa"><div class="marca">Horizonte</div><svg viewBox="0 0 400 130" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><circle cx="200" cy="130" r="118"/></svg></div>
    <h1>Do Pix à sua cota em menos de um minuto.</h1><p>Entre, pague e pronto. Sem senha para decorar.</p>
    <div class="base">
      ${bio ? `<button class="botao" id="bio">${ico('digital')} Entrar com biometria</button><button class="botao claro" id="teste">Testar sem biometria</button>` : '<button class="botao" id="teste">Entrar</button>'}
      ${bio ? '<button class="atalho" id="volta">Já tenho conta</button>' : ''}
      <p class="pequeno">Ambiente de teste. Nenhum dinheiro é real.</p>
    </div>`, 'entrada')
  const novo = modo => async ev => {
    iniciarTempo()
    await ocupado(ev.currentTarget, 'Entrando…', async () => {
      const acesso = await criarAcesso(modo), pessoas = PESSOAS.map(nome => ({ nome, chave: generatePrivateKey() }))
      Object.assign(S, { acesso, pessoas, conta: null, historico: [], pendente: null }); marcar('Entrar')
      abrirConta(); valor()
    })
  }
  ao('#bio', novo('biometria')); ao('#teste', novo('teste'))
  ao('#volta', ev => ocupado(ev.currentTarget, 'Procurando…', async () => {
    const acesso = await acharAcesso(), d = await api('/api/conta?credencial=' + acesso.credencial)
    Object.assign(S, { acesso, conta: d.conta, dados: d, pessoas: [], historico: [] }); salvar(); inicio()
  }))
}
/** A conta nasce em segundo plano, enquanto a pessoa escolhe o valor. */
function abrirConta() {
  const pedir = () => api('/api/conta', { credencial: S.acesso.credencial, x: S.acesso.x, y: S.acesso.y, guardioes: S.pessoas.map(p => privateKeyToAccount(p.chave).address) })
  contaPronta = pedir().catch(async () => { await dorme(1500); return pedir() }).then(d => { S.conta = d.conta; S.dados = d; salvar(); return d })
  contaPronta.catch(() => {})
}
async function garantirConta() { if (S.conta) return; try { await contaPronta } catch { abrirConta(); await contaPronta } }

// ---------- início ----------
async function inicio() {
  const d = S.dados, v = t => S.oculto ? '••••' : t
  tela(`<div class="cabeca"><div class="linha"><span class="foto">${ico('pessoa')}</span><button class="olho" id="olho" aria-label="${S.oculto ? 'Mostrar' : 'Esconder'} valores" aria-pressed="${S.oculto}">${ico('olho')}</button></div><h2>Olá!</h2></div>
    <div class="saldo"><h1 class="pequeno suave">Minhas cotas</h1><div class="valor">${d ? v(reais(d.centavos)) : '…'}</div><p class="suave">${d ? v(cotas(d.cotas)) : 'Carregando'}</p></div>
    <nav class="atalhos"><button class="atalho" id="comprar"><span>${ico('mais')}</span>Comprar</button><button class="atalho" id="resgatar"><span>${ico('sair')}</span>Resgatar</button><button class="atalho" id="celular"><span>${ico('chave')}</span>Perdi o celular</button><a class="atalho" href="/provas"><span>${ico('prova')}</span>Provas</a></nav>
    ${d?.recuperacao ? '<div class="alerta"><strong>Pediram para trocar o celular da sua conta.</strong><p>Se não foi você, cancele agora.</p><button class="botao" id="cancelar">Cancelar a troca</button></div>' : ''}
    <div class="faixa"><h2>Histórico</h2>${S.historico.length ? `<ul class="lista">${S.historico.map(h => `<li><span class="bola">${ico(h.tipo === 'compra' ? 'mais' : 'sair')}</span><span class="meio"><strong>${h.tipo === 'compra' ? 'Compra' : 'Resgate'}</strong><span class="suave pequeno">${cotas(h.cotas)} · ${new Date(h.quando).toLocaleDateString('pt-BR')}</span></span><b>${v(reais(h.centavos))}</b></li>`).join('')}</ul>` : '<p class="suave">Suas compras aparecem aqui.</p>'}</div>
    <p class="suave pequeno base">Ambiente de teste. Nenhum dinheiro é real.</p>`)
  ao('#olho', () => { S.oculto = !S.oculto; salvar(); inicio() })
  ao('#comprar', () => { iniciarTempo(); valor() })
  ao('#resgatar', () => S.dados?.cotas ? resgatar() : recado('Você ainda não tem cotas para resgatar.'))
  ao('#celular', perdi)
  ao('#cancelar', ev => cancelarTroca(ev.currentTarget))
  if (!d) try { S.dados = await api('/api/conta?conta=' + S.conta); if (no('.saldo')) inicio() } catch (e) { recado(e.message) }
}
const atualizar = async () => { S.dados = await api('/api/conta?conta=' + S.conta).catch(() => null) }

// ---------- comprar ----------
function valor() {
  const preco = S.dados?.preco ?? 1000
  tela(`${S.historico.length ? topo : ''}<h1>Quanto você quer investir?</h1>
    <label class="campo"><span>R$</span><input id="v" inputmode="numeric" autocomplete="off" aria-label="Valor em reais" value="100"></label>
    <p class="aviso" id="aviso"></p><div class="fichas">${[50, 100, 500].map(n => `<button class="ficha" data-v="${n}">R$ ${n}</button>`).join('')}</div>
    <div class="base"><button class="botao" id="ok">Continuar</button></div>`)
  const campo = no('#v'), centavos = () => Number(campo.value.replace(/\D/g, '')) * 100
  const ver = () => {
    const c = centavos(), certo = c >= 1000 && c <= 500000 && c * 100 % preco === 0
    no('#aviso').innerHTML = certo ? `Você recebe <b>${cotas(c * 100 / preco)}</b>. Cada cota vale ${reais(preco)}.` : `<span class="erro">${c > 500000 ? 'O máximo por compra é R$ 5.000.' : `Use um valor múltiplo de ${reais(preco)}.`}</span>`
    no('#ok').disabled = !certo
    app.querySelectorAll('.ficha').forEach(f => f.setAttribute('aria-pressed', Number(f.dataset.v) * 100 === c))
  }
  campo.addEventListener('input', ver); campo.addEventListener('keydown', e => e.key === 'Enter' && !no('#ok').disabled && no('#ok').click())
  app.querySelectorAll('.ficha').forEach(f => f.addEventListener('click', () => { campo.value = f.dataset.v; ver() }))
  ver(); ao('#voltar', inicio)
  ao('#ok', ev => ocupado(ev.currentTarget, 'Preparando…', async () => { const c = centavos(); await garantirConta(); const cob = await api('/api/cobranca', { conta: S.conta, centavos: c }); marcar('Escolher o valor'); pix(cob) }))
}
function pix(cob) {
  const q = qrcode(0, 'M'); q.addData(cob.copiaECola); q.make()
  const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`
  tela(`${topo}<h1>Pague ${reais(cob.centavos)} com Pix</h1><p class="suave">Você recebe ${cotas(cob.cotas)} assim que o pagamento for confirmado.</p>
    <div class="qr"><svg viewBox="0 0 ${n} ${n}" role="img" aria-label="Código QR de teste, sem valor"><path d="${d}"/></svg></div><span class="etiqueta">Pix de teste, sem valor</span>
    <p class="suave pequeno" id="vence"></p><div class="base"><button class="botao" id="pagar">Simular pagamento</button></div>`)
  no('#vence').style.cssText = 'text-align:center;margin-top:12px'
  const conta = () => { const s = Math.max(0, cob.venceEm - Math.floor(Date.now() / 1000)); no('#vence').textContent = s ? `Vale por ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'Este código venceu. Volte e gere outro.'; no('#pagar').disabled = !s }
  conta(); a_cada(1000, conta)
  ao('#voltar', valor); ao('#pagar', () => { marcar('Pagar'); entregar({ selo: cob.selo, txid: cob.txid, centavos: cob.centavos, cotas: cob.cotas }) })
}
const passos = (titulo, itens) => `<h1>${titulo}</h1><ol class="passos">${itens.map(t => `<li><i>${ico('ok')}</i><span>${t}</span></li>`).join('')}</ol>`
const passo = n => app.querySelectorAll('.passos li').forEach((l, i) => { l.className = i < n ? 'feito' : i === n ? 'agora' : '' })

async function entregar(p) {
  S.pendente = p; salvar()
  tela(passos('Só um instante', ['Confirmando o pagamento', 'Entregando suas cotas', 'Preparando o recibo']) + '<p class="suave" id="nota"></p>'); passo(0)
  for (let i = 0; ; i++) {
    try {
      const r = await api('/banco/pagar', { selo: p.selo, comprovante: p.comprovante })
      p.comprovante = r.comprovante; salvar(); passo(1)
      if (r.entregue) {
        passo(2)
        const rec = await api('/api/recibo?txid=' + p.txid) // a tela de sucesso depende do registro, não desta página
        if (rec.pronto) { marcar('Receber as cotas'); S.pendente = null; S.historico.unshift({ tipo: 'compra', cotas: rec.cotas, centavos: rec.centavos, quando: rec.quando * 1000 }); salvar(); atualizar(); return recibo(rec, r) }
      }
    } catch (e) {
      if (e.codigo && !['rede_indisponivel', 'falha', 'muitas_tentativas'].includes(e.codigo)) { S.pendente = null; salvar(); return problema(e.message) }
    }
    if (!no('#nota')) return
    no('#nota').textContent = p.comprovante ? 'O pagamento foi recebido. A entrega está demorando mais que o normal e vamos continuar tentando. Você não vai pagar duas vezes.' : 'Ainda sem confirmação. Vamos tentar de novo.'
    await dorme(Math.min(3000 + i * 1000, 10000))
  }
}
function problema(m) { tela(`<h1>Não foi desta vez</h1><p class="suave">${esc(m)}</p><div class="base"><button class="botao" id="ok">Voltar ao início</button></div>`); ao('#ok', () => S.conta ? inicio() : entrada()) }

function recibo(r, extra) {
  const fim = performance.now(), seg = marca && ((fim - marca.inicio) / 1000)
  let ant = marca?.inicio
  const tempos = (marca?.etapas ?? []).map(([n, t]) => { const l = `<div><dt>${n}</dt><dd>${((t - ant) / 1000).toFixed(1).replace('.', ',')} s</dd></div>`; ant = t; return l }).join('')
  marca = null
  tela(`<div class="selo">${ico('ok')}</div><h1>${cotas(r.cotas)} ${r.cotas === 100 ? 'é sua' : 'são suas'}</h1>
    <dl><div><dt>Você pagou</dt><dd>${reais(r.centavos)}</dd></div><div><dt>Você recebeu</dt><dd>${cotas(r.cotas)}</dd></div><div><dt>Quando</dt><dd>${new Date(r.quando * 1000).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</dd></div>${seg ? `<div><dt>Tempo total</dt><dd id="tempo">${Math.round(seg)} segundos</dd></div>` : ''}</dl>
    <details><summary>Detalhes</summary><dl>${tempos}<div><dt>Pagamento</dt><dd>${esc(r.txid)}</dd></div><div><dt>Estado</dt><dd>Entregue e registrado</dd></div><div><dt>Registro</dt><dd>${esc(r.rede)}</dd></div>${extra.compra?.transacao ? `<div><dt>Transação</dt><dd>${esc(extra.compra.transacao)}</dd></div>` : ''}</dl></details>
    <div class="base"><button class="botao" id="ok">Ver minhas cotas</button><a class="botao claro" target="_blank" rel="noopener" href="${esc(extra.conferir ?? S.dados?.conferir ?? '/provas')}">Conferir no registro público</a></div>`)
  ao('#ok', inicio)
}

// ---------- resgatar: a decisão consciente ----------
function resgatar() {
  const d = S.dados, max = Math.min(d.cotas, Math.floor(d.disponivelHoje * 100 / d.preco)), meio = Math.max(100, Math.floor(max / 200) * 100)
  tela(`${topo}<h1>Quantas cotas quer resgatar?</h1><label class="campo"><input id="v" inputmode="decimal" autocomplete="off" aria-label="Quantidade de cotas" value="${dec(Math.min(meio, max)).replace(/,00$/, '')}"><span>cotas</span></label><p class="aviso" id="aviso"></p>
    <p class="suave pequeno">Você tem ${cotas(d.cotas)}. Hoje pode resgatar até ${reais(d.disponivelHoje)}.</p><div class="base"><button class="botao" id="ok">Continuar</button></div>`)
  const qtd = () => /^\d+([.,]\d{1,2})?$/.test(no('#v').value.trim()) ? Math.round(Number(no('#v').value.trim().replace(',', '.')) * 100) : 0
  const ver = () => { const q = qtd(), certo = q > 0 && q <= max; no('#aviso').innerHTML = certo ? `Você recebe <b>${reais(Math.floor(q * d.preco / 100))}</b>.` : `<span class="erro">${q > d.cotas ? 'Você não tem tantas cotas.' : q > max ? 'Isso passa do seu limite de hoje.' : 'Digite a quantidade.'}</span>`; no('#ok').disabled = !certo }
  no('#v').addEventListener('input', ver); ver(); ao('#voltar', inicio)
  ao('#ok', ev => ocupado(ev.currentTarget, 'Preparando…', async () => { const q = qtd(); confirmarResgate(q, await api(`/api/resgate?conta=${S.conta}&cotas=${q}`)) }))
}
function confirmarResgate(q, p) {
  tela(`${topo}<h1>Leia antes de autorizar</h1><p class="frase">${esc(p.frase)}</p><p class="suave">Só isso será autorizado, uma única vez. Se a frase não for o que você quer, volte.</p>
    <div class="base"><button class="botao" id="ok">${S.acesso.modo === 'teste' ? 'Autorizar' : ico('digital') + ' Autorizar com biometria'}</button><button class="botao claro" id="nao">Não autorizar</button></div>`)
  ao('#voltar', resgatar); ao('#nao', inicio)
  ao('#ok', ev => ocupado(ev.currentTarget, 'Autorizando…', async () => {
    const assinatura = await autorizar(S.acesso, { ...p, conta: S.conta })
    tela(passos('Só um instante', ['Registrando sua autorização', 'Conferindo o pedido', 'Pagando você'])); passo(0)
    try {
      const r = await api('/api/resgate', { conta: S.conta, cotas: q, prazo: p.prazo, assinatura }); passo(1)
      let pago; for (let i = 0; i < 4 && !pago; i++) { try { pago = await api('/custodia/pagar', { pedido: r.pedido }) } catch (e) { if (i === 3) throw e; await dorme(1500) } }
      passo(3); await atualizar()
      if (pago.estado !== 'pago') return problema('Seu pedido foi registrado, mas o pagamento ficou retido para conferência. Suas cotas estão reservadas.')
      S.historico.unshift({ tipo: 'resgate', cotas: pago.cotas, centavos: pago.centavos, quando: Date.now() }); salvar()
      tela(`<div class="selo">${ico('ok')}</div><h1>${reais(pago.centavos)} na sua conta de teste</h1><p class="suave">Antes de pagar, conferimos:</p><ul class="confere">${pago.conferencias.map(c => `<li class="${c.ok ? '' : 'nao'}">${ico(c.ok ? 'ok' : 'x')}<span>${esc(c.o_que)}</span></li>`).join('')}</ul>
        <details><summary>Detalhes</summary><dl>${pago.conferencias.map(c => `<div><dt>${esc(c.o_que)}</dt><dd>${esc(c.prova)}</dd></div>`).join('')}<div><dt>Ordem de pagamento</dt><dd>${esc(pago.ordem)}</dd></div></dl></details>
        <div class="base"><button class="botao" id="fim">Voltar ao início</button><a class="botao claro" target="_blank" rel="noopener" href="${esc(r.conferir ?? '/provas')}">Conferir no registro público</a></div>`)
      ao('#fim', inicio)
    } catch (e) { await atualizar(); problema(e.message) }
  }))
}

// ---------- perdi o celular ----------
function perdi() {
  if (!S.pessoas.length) return recado('As pessoas de confiança desta demonstração ficaram no navegador em que a conta foi criada.')
  tela(`${topo}<h1>Perdeu o celular?</h1><p class="suave">Duas das suas três pessoas de confiança confirmam que é você. Suas cotas continuam suas, e o celular antigo para de funcionar.</p>
    <ul class="lista">${S.pessoas.map(p => `<li><span class="bola">${ico('pessoa')}</span><strong>${esc(p.nome)}</strong></li>`).join('')}</ul><p class="suave pequeno">Nesta demonstração você faz o papel delas.</p>
    <div class="base"><button class="botao" id="ok">Simular celular novo</button></div>`)
  ao('#voltar', inicio)
  ao('#ok', ev => ocupado(ev.currentTarget, 'Preparando…', async () => {
    const novo = await criarAcesso(S.acesso.modo), q = `conta=${S.conta}&credencial=${novo.credencial}&x=${novo.x}&y=${novo.y}`
    confirmacoes(novo, (await api('/api/troca?' + q)).frase)
  }))
}
const cancelarTroca = b => ocupado(b, 'Cancelando…', async () => {
  const p = await api('/api/troca/cancelar?conta=' + S.conta), assinatura = await autorizar(S.acesso, { ...p, conta: S.conta })
  S.dados = await api('/api/troca/cancelar', { conta: S.conta, prazo: p.prazo, assinatura })
  tela(`<div class="selo">${ico('ok')}</div><h1>Troca cancelada</h1><p class="suave">Seu celular continua sendo o único que autoriza.</p><div class="base"><button class="botao" id="ok">Voltar ao início</button></div>`); ao('#ok', inicio)
})
function confirmacoes(novo, frase) {
  let votos = 0
  tela(`<h1>Peça duas confirmações</h1><p class="suave">Toque em duas pessoas para confirmar no lugar delas.</p><div class="base" id="gente">${S.pessoas.map((p, i) => `<button class="botao claro" data-i="${i}">${esc(p.nome)}</button>`).join('')}</div><p class="aviso suave" id="nota"></p><div class="base"><button class="botao claro" id="cancelar" hidden>Não fui eu. Cancelar a troca</button></div>`)
  no('#gente').style.marginTop = '0'
  app.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => ocupado(b, 'Confirmando…', async () => {
    const i = Number(b.dataset.i), assinatura = await privateKeyToAccount(S.pessoas[i].chave).signMessage({ message: frase })
    const d = await api('/api/troca/confirmar', { conta: S.conta, i, credencial: novo.credencial, x: novo.x, y: novo.y, assinatura })
    b.textContent = S.pessoas[i].nome + ' confirmou'; if (++votos < 2) return
    app.querySelectorAll('[data-i]').forEach(x => { x.disabled = true })
    const c = no('#cancelar'); c.hidden = false; let parou = false
    c.addEventListener('click', () => { parou = true; cancelarTroca(c) })
    for (let s = (d.recuperacao?.faltam ?? 15) + 2; s > 0; s--) { if (parou) return; no('#nota').textContent = `Liberando em ${s} segundos. Essa espera existe para você poder cancelar uma troca que não pediu. Fora do teste, seriam 2 dias.`; await dorme(1000) }
    if (parou) return; c.hidden = true
    for (let t = 0; ; t++) { try { S.dados = await api('/api/troca/concluir', { conta: S.conta }); break } catch (e) { if (t === 3) throw e; await dorme(2000) } }
    S.acesso = novo; salvar()
    tela(`<div class="selo">${ico('ok')}</div><h1>Celular novo pronto</h1><p class="suave">Suas ${cotas(S.dados.cotas)} continuam com você. O celular antigo não autoriza mais nada.</p><div class="base"><button class="botao" id="ok">Voltar ao início</button></div>`); ao('#ok', inicio)
  })))
}

if (S.pendente && S.conta) entregar(S.pendente)
else if (S.acesso && S.conta) inicio()
else entrada()
