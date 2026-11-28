export async function adminLogin(email: string, password: string) {
  const res = await fetch('/api/admin/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  const data = await res.json();
  localStorage.setItem('adminToken', data.token);
}

export function adminFetch(path: string) {
  return fetch(path, { headers: { Authorization: `Bearer ${localStorage.getItem('adminToken')}` } });
}
