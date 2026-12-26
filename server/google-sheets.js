import { createSign } from 'node:crypto';

async function getAccessToken() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  if (!email || !key) {
    throw new Error('Missing Google credentials');
  }

  const encode = (value) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');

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

  const signature = createSign('RSA-SHA256')
    .update(unsigned)
    .end()
    .sign(key, 'base64url');

  const response = await fetch(
    'https://oauth2.googleapis.com/token',
    {
      method: 'POST',
      body: new URLSearchParams({
        grant_type:
          'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${unsigned}.${signature}`
      })
    }
  );

  if (!response.ok) {
    throw new Error(`Google authentication failed: ${response.status}`);
  }

  const data = await response.json();
  return data.access_token;
}

export async function sheetsRequest(path = '', options = {}) {
  const id = process.env.GOOGLE_SHEETS_ID;

  if (!id) {
    throw new Error('Missing Google Sheets ID');
  }

  const token = await getAccessToken();

  const response = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}${path}`,
    {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
        Authorization: `Bearer ${token}`
      }
    }
  );

  if (!response.ok) {
    throw new Error(`Google Sheets API failed: ${response.status}`);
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
  return sheetsRequest('?fields=spreadsheetId,properties(title),sheets(properties)');
}
