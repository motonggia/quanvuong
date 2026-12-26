import { createHash } from 'node:crypto';
import { getEnvironment } from '../server/db.js';
import { getSpreadsheet } from '../server/google-sheets.js';

function reply(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

export async function GET(request) {
  try {
    const cookie = request.headers.get('cookie') || '';

    const token = cookie.match(
      /(?:^|;\s*)qv_session=([a-f0-9]{64})(?:;|$)/
    )?.[1];

    if (!token) {
      return reply({
        success: false,
        message: 'Vui lòng đăng nhập Admin.'
      }, 401);
    }

    const env = await getEnvironment();

    if (!env) {
      return reply({
        success: false,
        message: 'Chưa kết nối cơ sở dữ liệu.'
      }, 503);
    }

    const hash = createHash('sha256')
      .update(token)
      .digest('hex');

    const user = await env.DB.prepare(
      'SELECT a.username,a.role FROM sessions s JOIN accounts a ON a.username=s.username WHERE s.token_hash=? AND s.expires_at>? AND a.active=1'
    ).bind(hash, Date.now()).first();

    if (!user || user.role !== 'admin') {
      return reply({
        success: false,
        message: 'Không có quyền truy cập.'
      }, 403);
    }

    const sheet = await getSpreadsheet();

    return reply({
      success: true,
      message: 'KẾT NỐI GOOGLE SHEETS THÀNH CÔNG',
      spreadsheetId: sheet.spreadsheetId,
      title: sheet.properties?.title,
      tabs: (sheet.sheets || []).map(
        item => item.properties.title
      )
    });

  } catch (error) {
    const message = String(error?.message || '');
    const safe = /^(Missing Google credentials|Missing Google Sheets ID|Google authentication failed: \d{3}|Google Sheets API failed: \d{3})$/.test(message);

    return reply({
      success: false,
      message: 'Kết nối chưa thành công.',
      error: safe ? message : 'Lỗi cấu hình hoặc xử lý hệ thống.'
    }, 502);
  }
}
