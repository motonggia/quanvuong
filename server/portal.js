
async function dealerAccounts(req, env) {
  const user = await session(req, env);

  const reply = (data, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: {
        ...headers,
        'content-type': 'application/json; charset=utf-8'
      }
    });

  if (!user || user.role !== 'admin') {
    return reply({ error: 'Không có quyền truy cập.' }, 403);
  }

  if (req.method === 'GET') {
    const result = await env.DB.prepare(
      "SELECT username, display_name, address, active, created_at FROM accounts WHERE role=? ORDER BY created_at DESC"
    ).bind('customer').run();

    return reply({ accounts: result.rows });
  }

  if (req.method !== 'POST') {
    return reply({ error: 'Phương thức không hợp lệ.' }, 405);
  }

  if (!validOrigin(req)) {
    return reply({ error: 'Yêu cầu không hợp lệ.' }, 403);
  }

  const form = await req.formData();

  const action = String(form.get('action') || 'create');
  const phone = String(form.get('phone') || '').trim();

  if (!/^0[0-9]{9}$/.test(phone)) {
    return reply({ error: 'Số điện thoại không hợp lệ.' }, 400);
  }

  if (action === 'lock' || action === 'unlock') {
    const active = action === 'unlock' ? 1 : 0;

    await env.DB.batch([
      env.DB.prepare(
        "UPDATE accounts SET active=?, updated_at=CURRENT_TIMESTAMP WHERE username=? AND role=?"
      ).bind(active, phone, 'customer'),

      env.DB.prepare(
        "DELETE FROM sessions WHERE username=?"
      ).bind(phone)
    ]);

    return reply({ success: true });
  }

  if (action !== 'create') {
    return reply({ error: 'Thao tác không hợp lệ.' }, 400);
  }

  const name = String(form.get('name') || '').trim();
  const address = String(form.get('address') || '').trim();
  const password = String(form.get('password') || '');

  if (!name || name.length > 150 ||
      !address || address.length > 500) {
    return reply({
      error: 'Vui lòng nhập tên và địa chỉ hợp lệ.'
    }, 400);
  }

  if (password.length < 12 || password.length > 256) {
    return reply({
      error: 'Mật khẩu phải từ 12 đến 256 ký tự.'
    }, 400);
  }

  const salt = random(32);
  const hash = await passwordHash(
    password, salt, env.HNT_PEPPER
  );

  const result = await env.DB.prepare(
    "INSERT INTO accounts (username, display_name, address, salt, password_hash, role, active) VALUES (?,?,?,?,?,?,?) ON CONFLICT (username) DO NOTHING"
  ).bind(
    phone, name, address, salt, hash, 'customer', 1
  ).run();

  if (result.rowCount !== 1) {
    return reply({
      error: 'Số điện thoại đã tồn tại.'
    }, 409);
  }

  return reply({
    success: true,
    message: 'Tạo tài khoản đại lý thành công.'
  }, 201);
}
