import { useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import Avatar from '../components/Avatar.jsx';
import { Button, FormField, useConfirm, useToast } from '../components/ui';

const MAX_PICTURE_BYTES = 1024 * 1024;
const PICTURE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const PASSWORD_HINT = 'At least 8 characters, with a letter and a number.';

function passwordProblem(password) {
  const ok = password.length >= 8 && password.length <= 128 && /[A-Za-z]/.test(password) && /\d/.test(password);
  return ok ? '' : `Use 8 or more characters with at least one letter and one number.`;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// US8 (Member E): change my name, password and picture, and sign out of my other devices.
export default function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();

  // ----- picture -----
  const fileInput = useRef(null);
  const [pictureError, setPictureError] = useState('');
  const [uploading, setUploading] = useState(false);

  async function onPictureChosen(event) {
    const file = event.target.files[0];
    event.target.value = ''; // so choosing the same file again still triggers a change
    if (!file) return;
    if (!PICTURE_TYPES.includes(file.type)) {
      setPictureError('Choose a PNG, JPEG or WebP picture.');
      return;
    }
    if (file.size > MAX_PICTURE_BYTES) {
      setPictureError('The picture must be 1 MB or smaller.');
      return;
    }
    setPictureError('');
    setUploading(true);
    try {
      await api('/auth/avatar', null, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
      await refreshUser();
      toast.success('Profile picture updated.');
    } catch (e) {
      setPictureError(e.message);
    } finally {
      setUploading(false);
    }
  }

  async function removePicture() {
    const ok = await confirm({
      title: 'Remove your picture?',
      message: 'Your initials will be shown instead.',
      confirmLabel: 'Remove picture',
      danger: true,
    });
    if (!ok) return;
    try {
      await api('/auth/avatar', null, { method: 'DELETE' });
      await refreshUser();
      toast.success('Profile picture removed.');
    } catch (e) {
      toast.error(e.message);
    }
  }

  // ----- name -----
  const [name, setName] = useState(user.name);
  const [nameError, setNameError] = useState('');
  const [savingName, setSavingName] = useState(false);

  async function saveName(event) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 80) {
      setNameError('Enter your name (2 to 80 characters).');
      return;
    }
    setNameError('');
    setSavingName(true);
    try {
      await api('/auth/profile', null, { method: 'PATCH', body: JSON.stringify({ name: trimmed }) });
      await refreshUser();
      setName(trimmed);
      toast.success('Name updated.');
    } catch (e) {
      setNameError(e.message);
    } finally {
      setSavingName(false);
    }
  }

  // ----- password -----
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [passwordErrors, setPasswordErrors] = useState({});
  const [savingPassword, setSavingPassword] = useState(false);
  const setPassword = (key) => (event) => setPasswords({ ...passwords, [key]: event.target.value });

  async function changePassword(event) {
    event.preventDefault();
    const found = {};
    if (!passwords.current) found.current = 'Enter your current password.';
    const problem = passwordProblem(passwords.next);
    if (problem) found.next = problem;
    else if (passwords.next === passwords.current) found.next = 'Choose a password that is different from the current one.';
    if (passwords.confirm !== passwords.next) found.confirm = 'The two passwords do not match.';
    setPasswordErrors(found);
    if (Object.keys(found).length > 0) return;

    setSavingPassword(true);
    try {
      const result = await api('/auth/change-password', null, {
        method: 'POST',
        body: JSON.stringify({ currentPassword: passwords.current, newPassword: passwords.next }),
      });
      setPasswords({ current: '', next: '', confirm: '' });
      const others = result.otherSessionsEnded;
      toast.success(others > 0 ? `Password changed. ${plural(others, 'other device')} signed out.` : 'Password changed.');
    } catch (e) {
      if (/current password/i.test(e.message)) setPasswordErrors({ current: e.message });
      else setPasswordErrors({ form: e.message });
    } finally {
      setSavingPassword(false);
    }
  }

  // ----- other devices -----
  async function signOutOthers() {
    const ok = await confirm({
      title: 'Sign out of other devices?',
      message: 'You stay signed in here. Everywhere else you will have to sign in again.',
      confirmLabel: 'Sign out other devices',
      danger: true,
    });
    if (!ok) return;
    try {
      const { sessionsEnded } = await api('/auth/sign-out-others', null, { method: 'POST' });
      toast.success(sessionsEnded > 0 ? `Signed out of ${plural(sessionsEnded, 'other device')}.` : 'No other devices were signed in.');
    } catch (e) {
      toast.error(e.message);
    }
  }

  const memberships = user.memberships || [];

  return (
    <section>
      <h2>Profile</h2>
      <p className="subtitle">Manage how you appear and keep your account secure.</p>

      <div className="profile-card">
        <h3>Profile picture</h3>
        <p>Shown next to your name in the sidebar. PNG, JPEG or WebP, up to 1 MB.</p>
        <div className="picture-row">
          <Avatar user={user} size={88} />
          <div>
            <div className="picture-actions">
              <input
                ref={fileInput}
                type="file"
                hidden
                accept="image/png,image/jpeg,image/webp"
                aria-label="Profile picture file"
                onChange={onPictureChosen}
              />
              <Button variant="secondary" loading={uploading} onClick={() => fileInput.current.click()}>
                {user.avatarUpdatedAt ? 'Change picture' : 'Upload picture'}
              </Button>
              {user.avatarUpdatedAt && <Button variant="ghost" onClick={removePicture}>Remove picture</Button>}
            </div>
            {pictureError && <p className="form-error" role="alert">{pictureError}</p>}
          </div>
        </div>
      </div>

      <form className="profile-card" onSubmit={saveName} noValidate>
        <h3>Name</h3>
        <p>This is how your name appears to your team, including in comments and mentions.</p>
        <FormField label="Full name" error={nameError}>
          {(field) => <input {...field} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />}
        </FormField>
        <div className="form-actions"><Button type="submit" loading={savingName}>Save name</Button></div>
      </form>

      <form className="profile-card" onSubmit={changePassword} noValidate>
        <h3>Password</h3>
        <p>Changing your password signs you out of your other devices.</p>
        {passwordErrors.form && <p className="form-alert" role="alert">{passwordErrors.form}</p>}
        <FormField label="Current password" error={passwordErrors.current}>
          {(field) => <input {...field} type="password" value={passwords.current} onChange={setPassword('current')} autoComplete="current-password" />}
        </FormField>
        <FormField label="New password" error={passwordErrors.next} hint={passwordErrors.next ? undefined : PASSWORD_HINT}>
          {(field) => <input {...field} type="password" value={passwords.next} onChange={setPassword('next')} autoComplete="new-password" />}
        </FormField>
        <FormField label="Confirm new password" error={passwordErrors.confirm}>
          {(field) => <input {...field} type="password" value={passwords.confirm} onChange={setPassword('confirm')} autoComplete="new-password" />}
        </FormField>
        <div className="form-actions"><Button type="submit" loading={savingPassword}>Change password</Button></div>
      </form>

      <div className="profile-card">
        <h3>Devices</h3>
        <p>Signed in on a shared or lost device? End every other session.</p>
        <Button variant="secondary" onClick={signOutOthers}>Sign out of other devices</Button>
      </div>

      <div className="profile-card">
        <h3>Your account</h3>
        <dl className="profile-facts">
          <dt>Email</dt>
          <dd>{user.email}</dd>
          <dt>Projects</dt>
          <dd>
            {memberships.length === 0
              ? 'You are not in a project yet. Ask a project manager to add you.'
              : memberships.map((m) => `${m.projectName} (${m.role === 'MANAGER' ? 'manager' : 'member'})`).join(', ')}
          </dd>
        </dl>
      </div>
    </section>
  );
}
