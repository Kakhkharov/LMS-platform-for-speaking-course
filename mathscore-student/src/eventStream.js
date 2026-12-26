// EventSource o'rniga: EventSource sarlavha yubora olmaydi, token esa havolada ko'rinmasligi kerak.
// Token yo'q bo'lsa ulanmaydi; login qilinganda yoki token almashganda o'zi qayta ulanadi.
const RETRY_MS = 5000;
const DENIED_RETRY_MS = 60000;
const TOKEN_CHECK_MS = 2000;

export default class AuthEventStream extends EventTarget {
  onmessage = null;
  #closed = false;
  #controller = null;

  constructor(url, getToken) {
    super();
    this.#run(url, getToken);
  }

  close() {
    this.#closed = true;
    this.#controller?.abort();
  }

  async #run(url, getToken) {
    while (!this.#closed) {
      const token = getToken();
      const delay = token ? await this.#connect(url, token, getToken) : Infinity;
      const until = Date.now() + delay;
      while (!this.#closed && getToken() === token && Date.now() < until) {
        await new Promise((r) => setTimeout(r, TOKEN_CHECK_MS));
      }
    }
  }

  async #connect(url, token, getToken) {
    const controller = new AbortController();
    this.#controller = controller;
    const watch = setInterval(() => { if (getToken() !== token) controller.abort(); }, TOKEN_CHECK_MS);
    try {
      const res = await fetch(url, {
        headers: { Accept: 'text/event-stream', Authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal: controller.signal
      });
      if (!res.ok || !res.body) return res.status === 401 || res.status === 403 ? DENIED_RETRY_MS : RETRY_MS;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done || this.#closed) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop();
        blocks.forEach((block) => this.#emit(block));
      }
    } catch {
      // uzilgan ulanish: pastdagi muddatdan keyin qayta ulanadi
    } finally {
      clearInterval(watch);
    }
    return RETRY_MS;
  }

  #emit(block) {
    const lines = block.split('\n');
    const data = lines.filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
    if (!data || this.#closed) return;
    const name = lines.find((l) => l.startsWith('event:'))?.slice(6).trim() || 'message';
    const event = new MessageEvent(name, { data });
    if (name === 'message') this.onmessage?.(event);
    this.dispatchEvent(event);
  }
}
