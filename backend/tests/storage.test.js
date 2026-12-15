import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const put = vi.fn();
const del = vi.fn();
vi.mock('@vercel/blob', () => ({ put: (...a) => put(...a), del: (...a) => del(...a) }));
const { blobEnabled, saveAvatarToBlob, removeBlob } = await import('../src/utils/storage.js');

beforeEach(() => {
  put.mockReset();
  del.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe('armazenamento de avatares (Vercel Blob)', () => {
  it('só usa o Blob quando o token existe', () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', '');
    expect(blobEnabled()).toBe(false);
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'token-qualquer');
    expect(blobEnabled()).toBe(true);
  });

  it('envia o arquivo ao Blob e apaga a cópia local', async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'blob-')), 'avatar-1.png');
    fs.writeFileSync(file, 'conteudo');
    put.mockResolvedValue({ url: 'https://blob.exemplo/avatars/avatar-1.png' });
    const url = await saveAvatarToBlob({
      path: file,
      filename: 'avatar-1.png',
      mimetype: 'image/png',
    });
    expect(url).toBe('https://blob.exemplo/avatars/avatar-1.png');
    expect(put).toHaveBeenCalledWith('avatars/avatar-1.png', expect.any(Buffer), {
      access: 'public',
      contentType: 'image/png',
    });
    expect(fs.existsSync(file)).toBe(false);
  });

  it('falha do Blob propaga o erro (o arquivo local é mantido para diagnóstico)', async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'blob-')), 'a.png');
    fs.writeFileSync(file, 'x');
    put.mockRejectedValue(new Error('Blob indisponível'));
    await expect(
      saveAvatarToBlob({ path: file, filename: 'a.png', mimetype: 'image/png' }),
    ).rejects.toThrow('Blob indisponível');
  });

  it('removeBlob ignora URLs locais e engole falhas de remoção', async () => {
    await removeBlob('/uploads/avatar-1.png');
    await removeBlob(null);
    expect(del).not.toHaveBeenCalled();
    del.mockRejectedValue(new Error('falhou'));
    await expect(removeBlob('https://blob.exemplo/a.png')).resolves.toBeUndefined();
    expect(del).toHaveBeenCalledWith('https://blob.exemplo/a.png');
  });
});
