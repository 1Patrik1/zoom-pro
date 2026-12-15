import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';

const PORT = 5000;
const STARTUP_TIMEOUT_MS = 120_000;

export class ZoomProBackendContainer extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.starting = undefined;
    this.monitoring = undefined;
  }

  async fetch(request) {
    this.starting ??= this.ensureStarted().finally(() => {
      this.starting = undefined;
    });

    try {
      await this.starting;
      const incomingUrl = new URL(request.url);
      incomingUrl.protocol = 'http:';
      incomingUrl.hostname = 'container';
      incomingUrl.port = String(PORT);
      incomingUrl.pathname = incomingUrl.pathname.replace(/^\/api-worker(?=\/|$)/, '') || '/';
      const forwarded = new Request(incomingUrl, request);
      forwarded.headers.delete('host');
      return await this.ctx.container.getTcpPort(PORT).fetch(forwarded);
    } catch (error) {
      console.error('[cloudflare-container] request failed:', error?.message || error);
      return Response.json({ error: 'Backend is starting or unavailable' }, { status: 503 });
    }
  }

  async ensureStarted() {
    const container = this.ctx.container;
    if (!container) throw new Error('Container binding is missing');

    if (!container.running) {
      const runtimeEnv = {
        NODE_ENV: 'production',
        PORT: String(PORT),
        APP_NAME: 'zoom-pro',
        TRUST_PROXY: 'true',
        CORS_ORIGIN: this.env.CORS_ORIGIN,
        DATABASE_URL: this.env.DATABASE_URL,
        JWT_SECRET: this.env.JWT_SECRET,
        PG_POOL_MAX: this.env.PG_POOL_MAX || '5',
        PG_IDLE_TIMEOUT_MS: this.env.PG_IDLE_TIMEOUT_MS || '30000',
        VAPID_SUBJECT: this.env.VAPID_SUBJECT || '',
        VAPID_PUBLIC_KEY: this.env.VAPID_PUBLIC_KEY || '',
        VAPID_PRIVATE_KEY: this.env.VAPID_PRIVATE_KEY || '',
        FCM_PROJECT_ID: this.env.FCM_PROJECT_ID || '',
        FCM_SERVICE_ACCOUNT_JSON: this.env.FCM_SERVICE_ACCOUNT_JSON || ''
      };

      container.start({
        image: container.images.backend,
        instance: 'standard-1',
        enableInternet: true,
        env: runtimeEnv
      });
    }

    await container.setInactivityTimeout(6 * 60 * 60 * 1000);
    this.monitoring ??= container.monitor().catch((error) => {
      console.error('[cloudflare-container] process exited:', error?.message || error);
    }).finally(() => {
      this.monitoring = undefined;
    });
    this.ctx.waitUntil(this.monitoring);

    const port = container.getTcpPort(PORT);
    let lastError;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      try {
        const response = await port.fetch(`http://container:${PORT}/health`, {
          signal: AbortSignal.timeout(2000)
        });
        await response.body?.cancel();
        if (response.ok) return;
        lastError = new Error(`Health returned ${response.status}`);
      } catch (error) {
        lastError = error;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    throw new Error(`Backend did not become healthy: ${lastError?.message || 'startup timeout'}`);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return Response.json({ ok: true, service: 'zoom-pro-cloudflare-gateway' });
    }
    if (url.pathname === '/ready') {
      const result = await env.BACKEND.getByName('production').fetch(
        new Request(new URL('/ready', request.url), request)
      );
      return result;
    }

    const backendRequest = new Request(request);
    const internalUrl = new URL(request.url);
    internalUrl.pathname = `/api-worker${url.pathname}`;
    backendRequest.headers.set('x-forwarded-host', url.host);
    backendRequest.headers.set('x-forwarded-proto', 'https');
    return env.BACKEND.getByName('production').fetch(new Request(internalUrl, backendRequest));
  }
};
