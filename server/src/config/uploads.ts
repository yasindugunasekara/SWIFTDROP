import path from 'node:path';

// Web BFF and standalone API must use the same persistent location.
export const uploadDirectory = path.resolve(process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads'));
const configuredLimit = Number(process.env.MAX_FILE_SIZE_MB || 5);
export const maxUploadBytes = Number.isFinite(configuredLimit) && configuredLimit > 0
  ? Math.floor(configuredLimit * 1024 * 1024) : 5 * 1024 * 1024;
