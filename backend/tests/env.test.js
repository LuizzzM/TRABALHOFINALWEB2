import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Cada teste reimporta env.js com variáveis controladas ("" = ausente; dotenv não sobrescreve).
async function loadEnv(vars) {
  vi.resetModules();
  for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
  return import('../src/config/env.js');
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
beforeEach(() => {
  vi.stubEnv('VERCEL', '');
});

describe('validação do ambiente na inicialização', () => {
  it('produção sem JWT_SECRET não sobe', async () => {
    await expect(
      loadEnv({ NODE_ENV: 'production', JWT_SECRET: '', DATABASE_URL: 'postgresql://x' }),
    ).rejects.toThrow(/JWT_SECRET/);
  });

  it('produção sem DATABASE_URL não sobe', async () => {
    await expect(
      loadEnv({ NODE_ENV: 'production', JWT_SECRET: 'a'.repeat(40), DATABASE_URL: '' }),
    ).rejects.toThrow(/DATABASE_URL/);
  });

  it('produção com segredo curto sobe, mas avisa', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { env } = await loadEnv({
      NODE_ENV: 'production',
      JWT_SECRET: 'curto',
      DATABASE_URL: 'postgresql://x',
    });
    expect(env.nodeEnv).toBe('production');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('32 caracteres'));
  });

  it('produção com segredo forte não avisa', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await loadEnv({
      NODE_ENV: 'production',
      JWT_SECRET: 'a'.repeat(64),
      DATABASE_URL: 'postgresql://x',
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('fuso inválido é recusado; padrão é America/Sao_Paulo', async () => {
    await expect(loadEnv({ NODE_ENV: 'test', SCHOOL_TIMEZONE: 'Marte/Olympus' })).rejects.toThrow(
      /SCHOOL_TIMEZONE/,
    );
    const { env } = await loadEnv({ NODE_ENV: 'test', SCHOOL_TIMEZONE: '' });
    expect(env.timeZone).toBe('America/Sao_Paulo');
  });

  it('valores padrão em desenvolvimento e leitura de PORT/CORS_ORIGIN', async () => {
    const dev = (
      await loadEnv({ NODE_ENV: 'development', PORT: '', CORS_ORIGIN: '', JWT_EXPIRES_IN: '' })
    ).env;
    expect(dev.port).toBe(3000);
    expect(dev.corsOrigin).toBe('*');
    expect(dev.jwtExpiresIn).toBe('1d');
    const custom = (
      await loadEnv({ NODE_ENV: 'test', PORT: '4100', CORS_ORIGIN: 'https://escola.com.br' })
    ).env;
    expect(custom.port).toBe(4100);
    expect(custom.corsOrigin).toBe('https://escola.com.br');
  });

  it('na Vercel os uploads vão para /tmp e o front não é servido pelo Express', async () => {
    const { env } = await loadEnv({ NODE_ENV: 'test', VERCEL: '1', UPLOAD_DIR: '' });
    expect(env.uploadDir).toBe('/tmp/uploads');
    expect(env.frontendDir).toBeNull();
  });
});
