// S3 storage layer for MathScore.
//
// Everything the backend used to keep on the server's own disk goes through here:
//   - uploaded files (homework, challenge answers, audio, library PDFs, covers)
//     are stored under  <S3_PREFIX>uploads/<filename>
//   - the JSON data store (tasks, challenges, library, chats, settings, ...)
//     that used to live in db.json is stored at  <S3_PREFIX>db/db.json
//
// Configuration (environment variables):
//   S3_BUCKET              bucket name                         (required to enable S3)
//   S3_ACCESS_KEY_ID       access key                          (required)
//   S3_SECRET_ACCESS_KEY   secret key                          (required)
//   S3_REGION              region, e.g. us-east-1              (default: us-east-1)
//   S3_ENDPOINT            endpoint URL for S3-compatible providers (omit for AWS)
//   S3_FORCE_PATH_STYLE    "true" for most S3-compatible providers
//   S3_PREFIX              optional key prefix, e.g. "mathscore/"
//
// If S3_BUCKET is not set, S3 is disabled and the server keeps using the local disk
// (local development keeps working without any credentials).

const fs = require('fs');
const path = require('path');

const cfg = {
  bucket: (process.env.S3_BUCKET || '').trim(),
  accessKeyId: (process.env.S3_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID || '').trim(),
  secretAccessKey: (process.env.S3_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY || '').trim(),
  region: (process.env.S3_REGION || process.env.AWS_REGION || 'us-east-1').trim(),
  endpoint: (process.env.S3_ENDPOINT || '').trim() || undefined,
  forcePathStyle: String(process.env.S3_FORCE_PATH_STYLE || '').toLowerCase() === 'true',
  prefix: (process.env.S3_PREFIX || '').trim().replace(/^\/+/, '')
};
if (cfg.prefix && !cfg.prefix.endsWith('/')) cfg.prefix += '/';

const enabled = Boolean(cfg.bucket && cfg.accessKeyId && cfg.secretAccessKey);

let _sdk = null;
let _client = null;
function sdk() {
  if (!_sdk) _sdk = require('@aws-sdk/client-s3');
  return _sdk;
}
function client() {
  if (!enabled) throw new Error('S3 sozlanmagan (S3_BUCKET / S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY)');
  if (!_client) {
    const { S3Client } = sdk();
    _client = new S3Client({
      region: cfg.region,
      endpoint: cfg.endpoint,
      forcePathStyle: cfg.forcePathStyle,
      credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey }
    });
  }
  return _client;
}

const uploadKey = (filename) => `${cfg.prefix}uploads/${filename}`;
const DB_KEY = `${cfg.prefix}db/db.json`;
const dbBackupKey = (tag) => `${cfg.prefix}db/backups/db-${new Date().toISOString().replace(/[:.]/g, '-')}${tag ? '-' + tag : ''}.json`;

const isNotFound = (err) =>
  err && (err.name === 'NoSuchKey' || err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404);

async function bodyToString(body) {
  if (!body) return '';
  if (typeof body.transformToString === 'function') return body.transformToString('utf8');
  const chunks = [];
  for await (const chunk of body) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

// ---------- generic objects ----------

async function putObject(key, body, contentType) {
  const { PutObjectCommand } = sdk();
  return client().send(new PutObjectCommand({ Bucket: cfg.bucket, Key: key, Body: body, ContentType: contentType }));
}

async function headObject(key) {
  const { HeadObjectCommand } = sdk();
  try {
    return await client().send(new HeadObjectCommand({ Bucket: cfg.bucket, Key: key }));
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
}

async function deleteObject(key) {
  const { DeleteObjectCommand } = sdk();
  return client().send(new DeleteObjectCommand({ Bucket: cfg.bucket, Key: key }));
}

async function getObject(key, range) {
  const { GetObjectCommand } = sdk();
  try {
    return await client().send(new GetObjectCommand({ Bucket: cfg.bucket, Key: key, Range: range }));
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
}

async function listKeys(prefix) {
  const { ListObjectsV2Command } = sdk();
  const out = [];
  let token;
  do {
    const res = await client().send(new ListObjectsV2Command({ Bucket: cfg.bucket, Prefix: prefix, ContinuationToken: token }));
    (res.Contents || []).forEach((o) => out.push({ key: o.Key, size: o.Size }));
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  return out;
}

// ---------- uploaded files ----------

// Streams a local file to S3 (multipart for big videos), returns the S3 key.
async function uploadLocalFile(localPath, filename, contentType) {
  const { Upload } = require('@aws-sdk/lib-storage');
  const key = uploadKey(filename);
  const uploader = new Upload({
    client: client(),
    params: {
      Bucket: cfg.bucket,
      Key: key,
      Body: fs.createReadStream(localPath),
      ContentType: contentType || 'application/octet-stream'
    },
    queueSize: 4,
    partSize: 8 * 1024 * 1024
  });
  await uploader.done();
  return key;
}

// ---------- JSON data store (former db.json) ----------

const readDbJson = () => readJson(DB_KEY);

async function readJson(key) {
  const obj = await getObject(key);
  if (!obj) return null;
  return JSON.parse(await bodyToString(obj.Body));
}

async function writeDbJson(jsonString) {
  return putObject(DB_KEY, jsonString, 'application/json; charset=utf-8');
}

async function backupDbJson(jsonString, tag) {
  const key = dbBackupKey(tag);
  await putObject(key, jsonString, 'application/json; charset=utf-8');
  return key;
}

// ---------- express middleware: serve /uploads/<file> from S3 ----------

function serveUploadFromS3() {
  return async (req, res, next) => {
    if (!enabled) return next();
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    let filename;
    try {
      filename = decodeURIComponent(req.path.replace(/^\/+/, ''));
    } catch (e) {
      return next();
    }
    if (!filename || filename.includes('..') || filename.includes('/')) return next();

    try {
      const range = req.headers.range;
      const obj = await getObject(uploadKey(filename), range);
      if (!obj) return next(); // not in S3 -> fall back to local disk (if any)

      res.status(range && obj.ContentRange ? 206 : 200);
      res.setHeader('Accept-Ranges', 'bytes');
      if (obj.ContentType) res.setHeader('Content-Type', obj.ContentType);
      if (obj.ContentLength != null) res.setHeader('Content-Length', String(obj.ContentLength));
      if (obj.ContentRange) res.setHeader('Content-Range', obj.ContentRange);
      if (obj.ETag) res.setHeader('ETag', obj.ETag);
      if (obj.LastModified) res.setHeader('Last-Modified', new Date(obj.LastModified).toUTCString());
      // Admin foni nomi takrorlanmas: brauzer uni bir marta yuklab, qayta so'ramaydi
      res.setHeader('Cache-Control', filename.startsWith('admin-bg-') ? 'public, max-age=31536000, immutable' : 'public, max-age=86400');

      if (req.method === 'HEAD') {
        if (obj.Body && typeof obj.Body.destroy === 'function') obj.Body.destroy();
        return res.end();
      }
      obj.Body.on('error', (err) => {
        console.error('[S3] stream error', filename, err.message);
        res.destroy(err);
      });
      req.on('close', () => { if (typeof obj.Body.destroy === 'function') obj.Body.destroy(); });
      obj.Body.pipe(res);
    } catch (err) {
      if (err && err.$metadata?.httpStatusCode === 416) return res.status(416).end();
      console.error('[S3] read failed', filename, err.message);
      next();
    }
  };
}

// ---------- express middleware: after multer, push files to S3 ----------
//
// Multer writes the incoming file to a temporary folder first (needed for big videos);
// this middleware moves it into S3 and deletes the temporary copy, so nothing stays
// on the server. If the route then rejects the request (status >= 400), the object is
// removed from S3 again so rejected uploads do not pile up in the bucket.
function pushUploadsToS3(req, res, next) {
  if (!enabled) return next();
  const files = [];
  if (req.file) files.push(req.file);
  if (req.files) {
    const all = Array.isArray(req.files) ? req.files : Object.values(req.files).flat();
    files.push(...all);
  }
  if (files.length === 0) return next();

  Promise.all(files.map(async (f) => {
    try {
      f.s3Key = await uploadLocalFile(f.path, f.filename, f.mimetype);
    } finally {
      fs.promises.unlink(f.path).catch(() => {});
    }
  })).then(() => {
    res.on('finish', () => {
      if (res.statusCode >= 400) {
        files.forEach((f) => f.s3Key && deleteObject(f.s3Key).catch(() => {}));
      }
    });
    next();
  }).catch((err) => {
    console.error('[S3] upload failed', err);
    res.status(502).json({ error: "Faylni saqlab bo'lmadi (S3). Iltimos, qayta urinib ko'ring." });
  });
}

module.exports = {
  enabled,
  config: { ...cfg, accessKeyId: cfg.accessKeyId ? '***' : '', secretAccessKey: cfg.secretAccessKey ? '***' : '' },
  DB_KEY,
  uploadKey,
  putObject,
  headObject,
  getObject,
  deleteObject,
  listKeys,
  uploadLocalFile,
  readDbJson,
  readJson,
  writeDbJson,
  backupDbJson,
  serveUploadFromS3,
  pushUploadsToS3
};
