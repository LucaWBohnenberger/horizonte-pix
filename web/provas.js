const $ = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const br = c => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })
const ERRO = 'A rede de teste não respondeu agora. Tente de novo em instantes.'

fetch('/api/saude').then(r => r.json()).then(d => {
  if (d.erro) throw 0
  $('#lastro').innerHTML = `${d.lastreado ? '<span class="ok">Conferido agora.</span>' : '<span class="nok">Atenção: falta dinheiro no cofre.</span>'} O cofre de teste tem <b>R$ ${br(d.cofre)}</b> para <b>${br(d.cotasEmitidas)} cotas</b> emitidas. ${esc(d.rede)}, bloco ${d.bloco}.`
  const n = { fundo: 'Cotas e cofre', fabrica: 'Criação de contas', modelo: 'Conta da pessoa', real: 'Real de teste' }
  $('#contratos').innerHTML = '<tr><th>Contrato</th><th>Código aberto e verificado</th></tr>' + Object.entries(n).map(([k, v]) => `<tr><td>${v}</td><td><a target="_blank" rel="noopener" href="${esc(d.explorador ? `${d.explorador}/address/${d.contratos[k]}` : '#')}">${esc(d.contratos[k])}</a></td></tr>`).join('')
}).catch(() => { $('#lastro').textContent = ERRO })

$('#rodar').addEventListener('click', async ev => {
  const b = ev.currentTarget; b.disabled = true; b.textContent = 'Rodando…'
  try {
    const r = await fetch('/api/laboratorio', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }), d = await r.json()
    if (!r.ok) throw new Error(d.mensagem)
    $('#saida').innerHTML = `<p><b>${d.passaram} de ${d.total}</b> se comportaram como esperado. <a target="_blank" rel="noopener" href="${esc(d.conferir ?? '#')}">Ver no registro público</a></p><div class="rolar"><table><tr><th>Situação</th><th>Resposta</th><th>Cotas emitidas</th><th></th></tr>${d.casos.map(c => `<tr><td>${esc(c.nome)}<small>${esc(c.porque)}</small></td><td>${esc(c.resposta)}</td><td>${c.cotas}</td><td class="${c.ok ? 'ok' : 'nok'}">${c.ok ? 'Certo' : 'Falhou'}</td></tr>`).join('')}</table></div>`
  } catch (e) { $('#saida').innerHTML = `<p class="nok">${esc(e.message || ERRO)}</p>` }
  b.disabled = false; b.textContent = 'Rodar de novo'
})
