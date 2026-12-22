import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { badRequest } from '../utils/errors.js';

const router = Router();

const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']);
const allowedExt = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.pdf']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, env.uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${randomUUID()}${allowedExt.has(ext) ? ext : '.bin'}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!allowedMimeTypes.has(file.mimetype)) {
      cb(badRequest('Only JPG, PNG, WEBP, HEIC images or PDF documents up to 5 MB are allowed'));
      return;
    }
    cb(null, true);
  },
});

router.post('/uploads', requireAuth, (req, res, next) => {
  upload.single('file')(req, res, (error: unknown) => {
    if (error) {
      if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
          next(badRequest('File is too large. Maximum upload size is 5 MB.'));
          return;
        }
        next(badRequest(`Upload failed: ${error.message}`));
        return;
      }
      next(error);
      return;
    }
    const file = req.file;
    if (!file) {
      next(badRequest('No file received. Attach a JPG, PNG, WEBP or PDF under "file".'));
      return;
    }
    res.status(201).json({
      url: `/uploads/${file.filename}`,
      original_name: file.originalname,
      size: file.size,
      mime_type: file.mimetype,
    });
  });
});

export default router;
