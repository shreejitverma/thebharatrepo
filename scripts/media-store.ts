/**
 * Where scripts/media-sync.ts puts pictures: the R2 bucket, over its S3 API, or a directory, which stands in for it in tests and
 * for a copy of the bucket on another disk. Both refuse to write over a name: what is at a name never changes.
 */

import { createHash, createHmac } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface StoredObject { body: Buffer; type: string; cacheControl: string }

export interface MediaStore {
  /** For the log: where it is. */
  readonly label: string;
  /** Every key that starts with the prefix. */
  list(prefix: string): Promise<Set<string>>;
  /** Writes a new object; fails if the key exists. */
  put(key: string, object: StoredObject): Promise<void>;
  get(key: string): Promise<StoredObject | null>;
}

/** A directory, with each object's headers in a file beside it. */
export function directoryStore(root: string): MediaStore {
  const headers = (key: string) => path.join(root, `${key}.headers.json`);
  return {
    label: root,
    async list(prefix) {
      if (!fs.existsSync(root)) return new Set();
      const keys = (fs.readdirSync(root, { recursive: true, withFileTypes: true }))
        .filter((e) => e.isFile() && !e.name.endsWith('.headers.json'))
        .map((e) => path.relative(root, path.join(e.parentPath, e.name)).split(path.sep).join('/'));
      return new Set(keys.filter((key) => key.startsWith(prefix)));
    },
    async put(key, { body, type, cacheControl }) {
      const file = path.join(root, key);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, body, { flag: 'wx' });
      fs.writeFileSync(headers(key), JSON.stringify({ type, cacheControl }));
    },
    async get(key) {
      const file = path.join(root, key);
      if (!fs.existsSync(file)) return null;
      return { body: fs.readFileSync(file), ...(JSON.parse(fs.readFileSync(headers(key), 'utf8')) as { type: string; cacheControl: string }) };
    },
  };
}

export interface S3Options {
  /** https://<account id>.r2.cloudflarestorage.com */
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** R2 has one region, "auto". */
  region?: string;
  now?: () => Date;
  fetch?: typeof fetch;
}

const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const hmac = (key: string | Buffer, data: string) => createHmac('sha256', key).update(data).digest();
/** As AWS Signature Version 4 encodes a name or value: everything but letters, digits and "-._~". */
const encode = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** The headers of a request signed with AWS Signature Version 4, which R2's S3 API takes. Every header given is signed. */
export function signedHeaders(
  { method, url, headers = {}, body = '' }: { method: string; url: URL; headers?: Record<string, string>; body?: string | Buffer },
  { accessKeyId, secretAccessKey, region = 'auto', service = 's3', now }: { accessKeyId: string; secretAccessKey: string; region?: string; service?: string; now: Date },
): Record<string, string> {
  const time = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const day = time.slice(0, 8);
  const all: Record<string, string> = { host: url.host, 'x-amz-content-sha256': sha256(body), 'x-amz-date': time };
  for (const [name, value] of Object.entries(headers)) all[name.toLowerCase()] = value.trim();
  const names = Object.keys(all).sort();
  const query = [...url.searchParams].map(([k, v]) => `${encode(k)}=${encode(v)}`).sort().join('&');
  const canonical = [method, url.pathname.split('/').map((part) => encode(decodeURIComponent(part))).join('/'), query, ...names.map((n) => `${n}:${all[n]}`), '', names.join(';'), all['x-amz-content-sha256']].join('\n');
  const scope = `${day}/${region}/${service}/aws4_request`;
  const key = hmac(hmac(hmac(hmac(`AWS4${secretAccessKey}`, day), region), service), 'aws4_request');
  const signature = createHmac('sha256', key).update(['AWS4-HMAC-SHA256', time, scope, sha256(canonical)].join('\n')).digest('hex');
  // Everything signed but the host, which the client sends itself.
  const sent = Object.fromEntries(Object.entries(all).filter(([name]) => name !== 'host'));
  return { ...sent, authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}` };
}

const ATTEMPTS = 4;

export function s3Store({ endpoint, bucket, accessKeyId, secretAccessKey, region = 'auto', now = () => new Date(), fetch: send = fetch }: S3Options): MediaStore {
  async function request(method: string, key: string, { query = {}, headers = {}, body }: { query?: Record<string, string>; headers?: Record<string, string>; body?: Buffer } = {}): Promise<Response> {
    const url = new URL(`${endpoint.replace(/\/$/, '')}/${bucket}${key ? `/${key}` : ''}`);
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
    for (let attempt = 1; ; attempt++) {
      let failure: string;
      try {
        const response = await send(url, { method, headers: signedHeaders({ method, url, headers, body }, { accessKeyId, secretAccessKey, region, now: now() }), body: body ? new Uint8Array(body) : undefined });
        if (response.status < 500 && response.status !== 429) return response;
        failure = `${response.status} ${(await response.text()).slice(0, 200)}`;
      } catch (error) {
        failure = (error as Error).message;
      }
      if (attempt === ATTEMPTS) throw new Error(`${method} ${key || bucket}: ${failure} (tried ${ATTEMPTS} times)`);
      await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
    }
  }
  return {
    label: `R2 bucket ${bucket}`,
    async list(prefix) {
      const keys = new Set<string>();
      for (let token = ''; ; ) {
        const response = await request('GET', '', { query: { 'list-type': '2', prefix, ...(token ? { 'continuation-token': token } : {}) } });
        const xml = await response.text();
        if (response.status !== 200) throw new Error(`listing ${bucket}: ${response.status} ${xml.slice(0, 200)}`);
        // Keys are of our own making (objectKey), letters, digits, "/" and ".": nothing in them is escaped.
        for (const [, key] of xml.matchAll(/<Key>([^<]*)<\/Key>/g)) keys.add(key);
        token = /<NextContinuationToken>([^<]*)<\/NextContinuationToken>/.exec(xml)?.[1] ?? '';
        if (!token) return keys;
      }
    },
    async put(key, { body, type, cacheControl }) {
      // If-None-Match: the store itself refuses a name that is taken, whatever this run believes is there.
      const response = await request('PUT', key, { headers: { 'content-type': type, 'cache-control': cacheControl, 'if-none-match': '*' }, body });
      if (response.status === 412) throw new Error(`${key} exists already; a name is never written twice`);
      if (!response.ok) throw new Error(`PUT ${key}: ${response.status} ${(await response.text()).slice(0, 200)}`);
      await response.body?.cancel();
    },
    async get(key) {
      const response = await request('GET', key);
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`GET ${key}: ${response.status} ${(await response.text()).slice(0, 200)}`);
      return { body: Buffer.from(await response.arrayBuffer()), type: response.headers.get('content-type') ?? '', cacheControl: response.headers.get('cache-control') ?? '' };
    },
  };
}
