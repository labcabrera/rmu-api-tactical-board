import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BadGatewayError, GatewayTimeoutError } from '../../domain/errors/errors.js';

export class UpstreamHttpError extends BadGatewayError {
  constructor(
    public readonly status: number,
    target: string,
  ) {
    super(`${target} answered with HTTP ${status}`);
  }
}

/** JSON requests to another RMU API, with the same deadline for headers and body. */
@Injectable()
export class HttpClient {
  private readonly timeoutMs: number;

  constructor(config: ConfigService) {
    this.timeoutMs = config.getOrThrow<number>('RMU_HTTP_TIMEOUT_MS');
  }

  async get(url: URL, token: string): Promise<unknown> {
    const target = `${url.hostname}${url.pathname}`;
    const signal = AbortSignal.timeout(this.timeoutMs);
    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
        redirect: 'manual',
        signal,
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new UpstreamHttpError(response.status, target);
      }
      return await response.json();
    } catch (error) {
      if (error instanceof UpstreamHttpError) throw error;
      if (signal.aborted) throw new GatewayTimeoutError(`${target} did not answer in ${this.timeoutMs} ms`);
      throw new BadGatewayError(`${target} did not return a valid response`);
    }
  }
}
