const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_BODY_BYTES = 100 * 1024 * 1024; // 100 MB limit

function readRequestBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Ukuran file melebihi batas maksimal 100 MB.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function parseMultipart(buffer, contentType, uploadDir) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '');
  if (!match) {
    throw new Error('Header multipart boundary tidak valid.');
  }
  const boundary = match[1] || match[2].trim();
  const delimiter = Buffer.from(`--${boundary}`);
  const headerSep = Buffer.from('\r\n\r\n');

  const fields = {};
  const files = {};
  fs.mkdirSync(uploadDir, { recursive: true });

  let pos = buffer.indexOf(delimiter);
  if (pos === -1) return { fields, files };

  while (pos !== -1) {
    pos += delimiter.length;
    // Check for closing "--"
    if (buffer[pos] === 45 && buffer[pos + 1] === 45) break;
    // Skip leading CRLF
    if (buffer[pos] === 13 && buffer[pos + 1] === 10) pos += 2;

    const nextPos = buffer.indexOf(delimiter, pos);
    if (nextPos === -1) break;

    const part = buffer.subarray(pos, nextPos);
    const sepIdx = part.indexOf(headerSep);
    if (sepIdx !== -1) {
      const rawHeaders = part.subarray(0, sepIdx).toString('utf8');
      // Strip trailing CRLF before next boundary
      let bodyEnd = part.length;
      if (bodyEnd >= 2 && part[bodyEnd - 2] === 13 && part[bodyEnd - 1] === 10) {
        bodyEnd -= 2;
      }
      const body = part.subarray(sepIdx + 4, bodyEnd);

      const dispMatch = /name="([^"]+)"/i.exec(rawHeaders);
      const fileMatch = /filename="([^"]*)"/i.exec(rawHeaders);
      if (dispMatch) {
        const fieldName = dispMatch[1];
        if (fileMatch) {
          const originalName = path.basename(fileMatch[1] || '');
          if (originalName && body.length > 0) {
            const ext = path.extname(originalName).toLowerCase().replace(/[^.a-z0-9]/g, '');
            const savedName = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
            const savedPath = path.join(uploadDir, savedName);
            fs.writeFileSync(savedPath, body);
            files[fieldName] = {
              originalName,
              path: savedPath,
              size: body.length,
            };
          }
        } else {
          fields[fieldName] = body.toString('utf8');
        }
      }
    }

    pos = nextPos;
  }

  return { fields, files };
}

async function parseRequestPayload(req, uploadDir) {
  const contentType = req.headers['content-type'] || '';
  const raw = await readRequestBody(req);
  if (contentType.includes('multipart/form-data')) {
    return parseMultipart(raw, contentType, uploadDir);
  }
  if (contentType.includes('application/json')) {
    const parsed = raw.length ? JSON.parse(raw.toString('utf8')) : {};
    return { fields: parsed, files: {} };
  }
  return { fields: {}, files: {} };
}

module.exports = { parseRequestPayload };
