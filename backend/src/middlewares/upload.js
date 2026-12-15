import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { badRequest } from '../utils/AppError.js';

const EXT_BY_MIME = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

// Assinaturas (magic bytes) reais de cada formato aceito.
const SIGNATURES = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) =>
    b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': (b) =>
    b.subarray(0, 4).toString('latin1') === 'RIFF' &&
    b.subarray(8, 12).toString('latin1') === 'WEBP',
};

// Depois do multer gravar o arquivo, confere se o conteúdo bate com o tipo declarado.
export async function verifyImageContent(req, _res, next) {
  if (!req.file) return next();
  try {
    const handle = await fs.promises.open(req.file.path, 'r');
    const head = Buffer.alloc(12);
    await handle.read(head, 0, 12, 0);
    await handle.close();
    if (!SIGNATURES[req.file.mimetype]?.(head)) {
      await fs.promises.unlink(req.file.path).catch(() => {});
      return next(
        badRequest('O conteúdo do arquivo não corresponde a uma imagem JPG, PNG ou WEBP'),
      );
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function createAvatarUpload(uploadDir) {
  fs.mkdirSync(uploadDir, { recursive: true });
  const upload = multer({
    storage: multer.diskStorage({
      destination: uploadDir,
      // A extensão vem do mimetype validado, nunca do nome enviado pelo cliente.
      filename: (req, file, cb) =>
        cb(null, `avatar-${req.params.id}-${Date.now()}${EXT_BY_MIME[file.mimetype]}`),
    }),
    limits: { fileSize: 2 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, cb) => {
      if (!EXT_BY_MIME[file.mimetype]) {
        return cb(badRequest('Envie uma imagem JPG, PNG ou WEBP'));
      }
      cb(null, true);
    },
  });
  return [upload.single('avatar'), verifyImageContent];
}

export function removeUploadedFile(uploadDir, publicUrl) {
  if (!publicUrl?.startsWith('/uploads/')) return;
  const file = path.join(uploadDir, path.basename(publicUrl));
  fs.promises.unlink(file).catch(() => {});
}
