import worker, { login } from '../server/portal.js';
import { getEnvironment } from '../server/db.js';

const routes = {
  '/dang-nhap': 'login',
  '/quan-tri': 'dashboard',
  '/doi-mat-khau': 'password',
  '/dang-xuat': 'logout',
  '/api/tai-khoan': 'accounts'
};

export async function handle(
  request,
  loadEnvironment = getEnvironment
) {
  const u = new URL(request.url);
  const action =
    routes[u.pathname] || u.searchParams.get('route');

  const method = request.method;
  const isAPI = action === 'accounts';

  function error(message, status) {
    return new Response(
      isAPI ? JSON.stringify({ error: message }) : message,
      {
        status,
        headers: {
          'content-type': isAPI
            ? 'application/json; charset=utf-8'
            : 'text/plain; charset=utf-8',
          'cache-control': 'no-store'
        }
      }
    );
  }

  const internal =
    action === 'login'
      ? (method === 'POST' ? '/login' : '/')
      : action === 'dashboard' && method === 'GET'
      ? '/'
      : action === 'password'
      ? '/password'
      : action === 'logout' && method === 'POST'
      ? '/logout'
      : action === 'accounts'
      ? '/accounts'
      : null;

  if (!internal || !['GET', 'POST'].includes(method)) {
    return error('Không tìm thấy trang.', 404);
  }

  if (method === 'POST') {
    if (request.headers.get('origin') !== u.origin) {
      return error('Yêu cầu không hợp lệ.', 403);
    }

    if (Number(request.headers.get('content-length') || 0) > 4096) {
      return error('Yêu cầu quá dài.', 413);
    }
  }

  let env;

  try {
    env = await loadEnvironment();
  } catch (e) {
    console.error(
      'QV_ENV_ERROR',
      String(e?.code || e?.name || 'unknown').slice(0, 80)
    );
    env = null;
  }

  if (!env) {
    if (isAPI) {
      return error('Chưa kết nối được cơ sở dữ liệu.', 503);
    }

    return login(
      'Hệ thống đăng nhập đang chờ kết nối cơ sở dữ liệu.',
      method === 'GET' ? 200 : 503,
      true
    );
  }

  const internalURL = new URL(internal, u.origin);

  const init = {
    method,
    headers: request.headers
  };

  if (method === 'POST') {
    const body = await request.arrayBuffer();

    if (body.byteLength > 4096) {
      return error('Yêu cầu quá dài.', 413);
    }

    init.body = body;
  }

  try {
    const response = await worker.fetch(
      new Request(internalURL, init),
      env
    );

    if (
      isAPI &&
      !response.headers
        .get('content-type')
        ?.includes('application/json')
    ) {
      return error(
        'Lỗi xử lý tài khoản. Vui lòng kiểm tra hệ thống.',
        response.status >= 400 ? response.status : 502
      );
    }

    return response;

  } catch (e) {
    console.error(
      'QV_API_ERROR',
      String(e?.code || e?.name || 'unknown')
    );

    return error('Lỗi hệ thống. Vui lòng thử lại.', 500);
  }
}

export async function GET(request) {
  return handle(request);
}

export async function POST(request) {
  return handle(request);
}
