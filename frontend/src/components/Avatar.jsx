import { useEffect, useState } from 'react';
import { getToken } from '../api.js';
import { initials } from '../time.js';

/**
 * The signed-in user's picture, or their initials when there is none.
 * The picture needs the sign-in token, so it is fetched and shown from a temporary blob URL.
 * Only the current user's picture can be loaded (GET /api/auth/avatar).
 */
export default function Avatar({ user, size = 36 }) {
  const [src, setSrc] = useState(null);
  const version = user.avatarUpdatedAt;

  useEffect(() => {
    if (!version) {
      setSrc(null);
      return undefined;
    }
    let cancelled = false;
    let url = null;
    fetch('/api/auth/avatar', { headers: { Authorization: `Bearer ${getToken()}` } })
      .then((response) => (response.ok ? response.blob() : null))
      .then((blob) => {
        if (blob && !cancelled) {
          url = URL.createObjectURL(blob);
          setSrc(url);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [version]);

  const style = { width: size, height: size, fontSize: size * 0.38 };
  if (src) return <img className="avatar avatar-img" src={src} alt="" style={style} />;
  return <span className="avatar" aria-hidden="true" style={style}>{initials(user.name)}</span>;
}
