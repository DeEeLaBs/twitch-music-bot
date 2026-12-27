import { Router } from 'express';
import path from 'path';
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import crypto from 'node:crypto';
import { parseFontDataUrl } from '../../alertFonts.ts';
import { BotError } from '../errors.ts';
import { asyncRoute } from '../http.ts';
import { writeJson } from '../atomicStore.ts';

interface FontLibrary { version: 1; fonts: Array<{ id: string; family: string; url: string; format: string }> }

function readLibrary(file: string): FontLibrary {
  try {
    const value = JSON.parse(readFileSync(file, 'utf8')) as Partial<FontLibrary>;
    if (value?.version !== 1 || !Array.isArray(value.fonts)) throw new Error('Invalid font library');
    return value as FontLibrary;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { version: 1, fonts: [] };
    throw new BotError('INTERNAL', 'Schriftbibliothek konnte nicht gelesen werden.', 500);
  }
}

export function createAlertFontRoutes(overlayAssetsDir: string) {
  const router = Router();
  const libraryFile = path.join(overlayAssetsDir, 'overlay-font-library.json');
  router.get('/overlay/fonts', asyncRoute(async (_req, res) => {
    const stored = readLibrary(libraryFile);
    res.json({ success: true, fonts: stored.fonts });
  }));
  router.post('/overlay/fonts', asyncRoute(async (req, res) => {
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName : '';
    const parsed = parseFontDataUrl(dataUrl, fileName);
    if (parsed.ok === false) throw new BotError('VALIDATION', parsed.error, 400);
    const filename = `alert-font-${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${parsed.font.extension}`;
    try {
      await fs.writeFile(path.join(overlayAssetsDir, filename), parsed.font.bytes, { flag: 'wx' });
    } catch {
      throw new BotError('INTERNAL', 'Schrift konnte nicht gespeichert werden.', 500);
    }
    const asset = {
      id: `font_${crypto.randomBytes(4).toString('hex')}`,
      family: parsed.font.family,
      url: `/overlay-assets/${filename}`,
      format: parsed.font.format,
      mime: parsed.font.mime
    };
    try {
      const current = readLibrary(libraryFile);
      const fonts = current.fonts;
      writeJson(libraryFile, { version: 1, fonts: [...fonts.filter(font => font.url !== asset.url), asset].slice(-100) }, { strictAtomic: true });
    } catch {
      await fs.rm(path.join(overlayAssetsDir, filename), { force: true }).catch(() => undefined);
      throw new BotError('INTERNAL', 'Schriftbibliothek konnte nicht aktualisiert werden.', 500);
    }
    res.json({ success: true, ...asset });
  }));
  return router;
}
