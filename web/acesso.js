// Acesso por biometria. Nenhuma senha, nenhuma frase secreta, nenhuma chave no servidor.
import { bytesToHex, encodeAbiParameters, hexToBytes, keccak256, toBytes } from 'viem'

const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const num = b => BigInt(bytesToHex(b))
const aleatorio = n => crypto.getRandomValues(new Uint8Array(n))
const junta = (...p) => { const r = new Uint8Array(p.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of p) { r.set(x, i); i += x.length } return r }
const sha = async b => new Uint8Array(await crypto.subtle.digest('SHA-256', b))

export const temBiometria = async () => Boolean(window.PublicKeyCredential) && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false)

// Acesso de teste: uma chave que não pode ser copiada, guardada neste navegador, no mesmo formato da biometria.
const gaveta = modo => new Promise((ok, erro) => { const r = indexedDB.open('horizonte', 1); r.onupgradeneeded = () => r.result.createObjectStore('chaves'); r.onerror = () => erro(r.error); r.onsuccess = () => ok(r.result.transaction('chaves', modo).objectStore('chaves')) })
const esperar = r => new Promise((ok, erro) => { r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error) })

export async function criarAcesso(modo) {
  if (modo === 'teste') {
    const id = b64(aleatorio(32)), par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
    const pub = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey))
    await esperar((await gaveta('readwrite')).put(par.privateKey, id))
    return { modo, id, credencial: keccak256(un64(id)), x: String(num(pub.slice(1, 33))), y: String(num(pub.slice(33))) }
  }
  const c = await navigator.credentials.create({ publicKey: {
    challenge: aleatorio(32), rp: { name: 'Horizonte (teste)', id: location.hostname }, user: { id: aleatorio(16), name: 'Minha conta de teste', displayName: 'Minha conta de teste' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }], authenticatorSelection: { residentKey: 'required', userVerification: 'required' }, timeout: 60000,
  } })
  const spki = new Uint8Array(c.response.getPublicKey())
  return { modo, id: b64(c.rawId), credencial: keccak256(new Uint8Array(c.rawId)), x: String(num(spki.slice(-64, -32))), y: String(num(spki.slice(-32))) }
}

export async function acharAcesso() {
  const c = await navigator.credentials.get({ publicKey: { challenge: aleatorio(32), rpId: location.hostname, userVerification: 'required' } })
  return { modo: 'biometria', id: b64(c.rawId), credencial: keccak256(new Uint8Array(c.rawId)) }
}

/** O desafio é recalculado aqui, a partir da frase que está na tela. O servidor não escolhe o que a pessoa assina. */
export const desafio = ({ rede, conta, nonce, prazo, frase }) => keccak256(encodeAbiParameters(['uint256', 'address', 'uint256', 'uint256', 'bytes32'].map(type => ({ type })), [BigInt(rede), conta, BigInt(nonce), BigInt(prazo), keccak256(toBytes(frase))]))

export async function autorizar(acesso, pedido) {
  const d = hexToBytes(desafio(pedido))
  let dados, cliente, r, s
  if (acesso.modo === 'teste') {
    const chave = await esperar((await gaveta('readonly')).get(acesso.id))
    dados = junta(await sha(toBytes(location.hostname)), new Uint8Array([5, 0, 0, 0, 0]))
    cliente = JSON.stringify({ type: 'webauthn.get', challenge: b64(d), origin: location.origin, crossOrigin: false })
    const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, chave, junta(dados, await sha(toBytes(cliente)))));
    [r, s] = [sig.slice(0, 32), sig.slice(32)]
  } else {
    const c = await navigator.credentials.get({ publicKey: { challenge: d, rpId: location.hostname, userVerification: 'required', allowCredentials: [{ type: 'public-key', id: un64(acesso.id) }] } })
    dados = new Uint8Array(c.response.authenticatorData); cliente = new TextDecoder().decode(c.response.clientDataJSON)
    const der = new Uint8Array(c.response.signature), fimR = 4 + der[3]; // 30 len 02 lenR R 02 lenS S
    [r, s] = [der.slice(4, fimR), der.slice(fimR + 2, fimR + 2 + der[fimR + 1])]
  }
  let sn = num(s); if (sn > N / 2n) sn = N - sn
  const h = n => '0x' + n.toString(16).padStart(64, '0')
  return { r: h(num(r)), s: h(sn), challengeIndex: cliente.indexOf('"challenge"'), typeIndex: cliente.indexOf('"type"'), authenticatorData: bytesToHex(dados), clientDataJSON: cliente }
}
