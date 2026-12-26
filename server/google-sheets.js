import { createPrivateKey, sign } from 'node:crypto';

async function getAccessToken() {
  const email = (
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || ''
  ).trim();

  const rawKey = (
    process.env.GOOGLE_PRIVATE_KEY || ''
  ).trim();

  if (!email || !rawKey) {
    throw new Error('Missing Google credentials');
  }

  const key = rawKey
    .replace(/^"|"$/g, '')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .trim();

  let privateKey;

  try {
    privateKey = createPrivateKey(key);
  } catch {
    console.error('QV_SHEETS: PRIVATE_KEY_INVALID');
    throw new Error('Google authentication failed: 422');
  }

  const encode = (value) =>
    Buffer.from(JSON.stringify(value))
      .toString('base64url');

  const now = Math.floor(Date.now() / 1000);

  const header = encode({
    alg: 'RS256',
    typ: 'JWT'
  });

  const payload = encode({
    iss: email,
    scope: 'https://www.googleapis.com/auth/spreadsheets',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  });

  const unsigned = `${header}.${payload}`;

  let signature;

  try {
    signature = sign(
      'RSA-SHA256',
      Buffer.from(unsigned),
      privateKey
    ).toString('base64url');
  } catch {
    console.error('QV_SHEETS: RSA_SIGN_FAILED');
    throw new Error('Google authentication failed: 423');
  }

  let response;

  try {
    response = await fetch(
      'https://oauth2.googleapis.com/token',
      {
        method: 'POST',
        body: new URLSearchParams({
          grant_type:
            'urn:ietf:params:oauth:grant-type:jwt-bearer',
          assertion: `${unsigned}.${signature}`
        }),
        signal: AbortSignal.timeout(15000)
      }
    );
  } catch {
    console.error('QV_SHEETS: TOKEN_NETWORK_FAILED');
    throw new Error('Google authentication failed: 504');
  }

  if (!response.ok) {
    console.error('QV_SHEETS: TOKEN_FAILED', response.status);

    throw new Error(
      `Google authentication failed: ${response.status}`
    );
  }

  const data = await response.json();

  if (!data.access_token) {
    throw new Error('Google authentication failed: 502');
  }

  return data.access_token;
}

export async function sheetsRequest(path = '', options = {}) {
  const id = (
    process.env.GOOGLE_SHEETS_ID || ''
  ).trim();

  if (!id) {
    throw new Error('Missing Google Sheets ID');
  }

  const token = await getAccessToken();

  let response;

  try {
    response = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}${path}`,
      {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...options.headers,
          Authorization: `Bearer ${token}`
        },
        signal: AbortSignal.timeout(15000)
      }
    );
  } catch {
    console.error('QV_SHEETS: API_NETWORK_FAILED');
    throw new Error('Google Sheets API failed: 504');
  }

  if (!response.ok) {
    console.error('QV_SHEETS: API_FAILED', response.status);

    throw new Error(
      `Google Sheets API failed: ${response.status}`
    );
  }

  return response.json();
}

export async function readSheet(range) {
  return sheetsRequest(
    `/values/${encodeURIComponent(range)}`
  );
}

export async function writeSheet(range, values) {
  return sheetsRequest(
    `/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    {
      method: 'PUT',
      body: JSON.stringify({ values })
    }
  );
}

export async function getSpreadsheet() {
  return sheetsRequest(
    '?fields=spreadsheetId,properties(title),sheets(properties)'
  );
}
