/* Conexão Qualidade — service worker
   Estratégia pensada para nunca prender o usuário numa versão velha:
   - Navegação (HTML): network-first. Online, sempre busca a versão nova;
     o cache só entra se a rede falhar (offline).
   - Arquivos do próprio site com hash no nome (assets/): cache-first,
     porque o nome muda a cada versão.
   - Qualquer outra origem (API do Supabase, mapas, fotos) e qualquer
     requisição que não seja GET: passa direto, sem cache. */
const CACHE = 'conexao-qualidade-v1'
const ESCOPO = new URL(self.registration.scope).pathname

self.addEventListener('install', (evento) => {
  evento.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    (async () => {
      const nomes = await caches.keys()
      await Promise.all(nomes.filter((nome) => nome !== CACHE).map((nome) => caches.delete(nome)))
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (evento) => {
  const requisicao = evento.request
  if (requisicao.method !== 'GET') return

  const url = new URL(requisicao.url)
  // Só o próprio site e só dentro do escopo do app. Supabase/mapas: direto.
  if (url.origin !== self.location.origin || !url.pathname.startsWith(ESCOPO)) return

  if (requisicao.mode === 'navigate') {
    evento.respondWith(
      (async () => {
        try {
          const resposta = await fetch(requisicao)
          if (resposta.ok) {
            const cache = await caches.open(CACHE)
            cache.put(ESCOPO, resposta.clone())
          }
          return resposta
        } catch {
          const cache = await caches.open(CACHE)
          const guardado = await cache.match(ESCOPO)
          if (guardado) return guardado
          throw new Error('Sem conexão e sem cópia guardada do app.')
        }
      })(),
    )
    return
  }

  // Assets com hash e ícones: cache-first com atualização em segundo plano.
  evento.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      const guardado = await cache.match(requisicao)
      const daRede = fetch(requisicao)
        .then((resposta) => {
          if (resposta.ok) cache.put(requisicao, resposta.clone())
          return resposta
        })
        .catch(() => guardado)
      return guardado || daRede
    })(),
  )
})
