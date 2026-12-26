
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
  const action = routes[u.pathname] ||
    u.searchParams.get('route');

  const method = request.method;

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
    return new Response('Không tìm thấy trang.', {
      status: 404
    });
  }

  if (method === 'POST') {
    if (request.headers.get('origin') !== u.origin) {
      return new Response('Yêu cầu không hợp lệ.', {
        status: 403
      });
    }

    if (Number(request.headers.get('content-length') || 0) > 4096) {
      return new Response('Yêu cầu quá dài.', {
        status: 413
      });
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
      return new Response('Yêu cầu quá dài.', {
        status: 413
      });
    }

    init.body = body;
  }

  return worker.fetch(
    new Request(internalURL, init),
    env
  );
}

export async function GET(request) {
  return handle(request);
}

export async function POST(request) {
  return handle(request);
}
