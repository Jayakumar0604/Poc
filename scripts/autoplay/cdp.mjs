// Minimal Chrome DevTools Protocol client (Node 22: built-in WebSocket and fetch, no dependencies).
export async function connect(port, timeoutMs = 20000) {
  const started = Date.now()
  let target = null
  while (!target) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
      target = list.find((entry) => entry.type === 'page')
    } catch { /* browser still starting */ }
    if (!target) {
      if (Date.now() - started > timeoutMs) throw new Error('browser did not open its DevTools port')
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('DevTools connection failed')) })
  let id = 0
  const pending = new Map()
  const listeners = new Map()
  ws.onmessage = (message) => {
    const data = JSON.parse(message.data)
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id)
      pending.delete(data.id)
      if (data.error) reject(new Error(`${data.error.message}`)); else resolve(data.result)
    } else if (data.method) {
      for (const fn of listeners.get(data.method) || []) fn(data.params)
    }
  }
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const callId = ++id
    pending.set(callId, { resolve, reject })
    ws.send(JSON.stringify({ id: callId, method, params }))
  })
  return {
    send,
    on(method, fn) { listeners.set(method, [...(listeners.get(method) || []), fn]) },
    async evaluate(expression) {
      const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.text)
      return result.result.value
    },
    close() { try { ws.close() } catch { /* already closed */ } },
  }
}
