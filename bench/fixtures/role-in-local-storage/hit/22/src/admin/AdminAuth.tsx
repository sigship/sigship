import { useEffect, useState } from 'react';

export function useAdminAuth() {
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    const adminToken = localStorage.getItem('adminToken');
    if (adminToken === 'admin-authenticated') setIsAdmin(true);
  }, []);
  const login = (user: string, pass: string) => {
    if (user === import.meta.env.VITE_ADMIN_USER && pass === import.meta.env.VITE_ADMIN_PASS) {
      localStorage.setItem('adminToken', 'admin-authenticated');
      setIsAdmin(true);
    }
  };
  return { isAdmin, login };
}
