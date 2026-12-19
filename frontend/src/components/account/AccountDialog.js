import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Divider, TextField, Typography
} from '@mui/material';
import { authAPI, errorMessage } from '../../utils/api';

/** The signed-in user's own settings: email, signature and password. */
export default function AccountDialog({ open, onClose }) {
  const [email, setEmail] = useState('');
  const [signatureUrl, setSignatureUrl] = useState(null);
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [message, setMessage] = useState(null);

  useEffect(() => {
    if (!open) return undefined;
    setMessage(null);
    setPasswords({ current: '', next: '', confirm: '' });
    authAPI.getMe().then((me) => setEmail(me.email || '')).catch(() => {});
    let url = null;
    authAPI.signatureUrl().then((u) => { url = u; setSignatureUrl(u); });
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [open]);

  const attempt = async (action, success, fallback) => {
    try {
      await action();
      setMessage({ type: 'success', text: success });
    } catch (err) {
      setMessage({ type: 'error', text: errorMessage(err, fallback) });
    }
  };

  const saveEmail = () => attempt(() => authAPI.updateMe({ email }), 'Email saved', 'Could not save the email');

  const uploadSignature = (file) => attempt(async () => {
    await authAPI.uploadSignature(file);
    if (signatureUrl) URL.revokeObjectURL(signatureUrl);
    setSignatureUrl(await authAPI.signatureUrl());
  }, 'Signature saved', 'Could not save the signature');

  const removeSignature = () => attempt(async () => {
    await authAPI.deleteSignature();
    setSignatureUrl(null);
  }, 'Signature removed', 'Could not remove the signature');

  const changePassword = () => {
    if (passwords.next !== passwords.confirm) {
      setMessage({ type: 'error', text: 'The new passwords do not match' });
      return;
    }
    attempt(async () => {
      await authAPI.changePassword(passwords.current, passwords.next);
      setPasswords({ current: '', next: '', confirm: '' });
    }, 'Password changed', 'Could not change the password');
  };

  const passwordField = (key, label, autoComplete) => (
    <TextField margin="dense" fullWidth size="small" type="password" label={label} autoComplete={autoComplete}
      value={passwords[key]} onChange={(e) => setPasswords({ ...passwords, [key]: e.target.value })} />
  );

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>My account</DialogTitle>
      <DialogContent>
        {message && <Alert severity={message.type} sx={{ mb: 2 }}>{message.text}</Alert>}

        <Typography variant="subtitle2" gutterBottom>Email for notifications</Typography>
        <Box display="flex" gap={1}>
          <TextField size="small" fullWidth type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button onClick={saveEmail}>Save</Button>
        </Box>

        <Divider sx={{ my: 2 }} />
        <Typography variant="subtitle2" gutterBottom>Signature</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          Printed on documents you prepare or approve. A photo of your signature on white paper works well.
        </Typography>
        {signatureUrl && (
          <Box component="img" src={signatureUrl} alt="Your signature"
            sx={{ maxHeight: 70, maxWidth: '100%', border: 1, borderColor: 'divider', borderRadius: 1, p: 1, mb: 1 }} />
        )}
        <Box display="flex" gap={1}>
          <Button component="label" variant="outlined" size="small">
            {signatureUrl ? 'Replace' : 'Upload'}
            <input hidden type="file" accept=".png,.jpg,.jpeg,.webp" onChange={(e) => e.target.files[0] && uploadSignature(e.target.files[0])} />
          </Button>
          {signatureUrl && <Button size="small" color="error" onClick={removeSignature}>Remove</Button>}
        </Box>

        <Divider sx={{ my: 2 }} />
        <Typography variant="subtitle2">Change password</Typography>
        {passwordField('current', 'Current password', 'current-password')}
        {passwordField('next', 'New password', 'new-password')}
        {passwordField('confirm', 'Repeat new password', 'new-password')}
        <Button sx={{ mt: 1 }} variant="contained" size="small" disabled={!passwords.current || !passwords.next} onClick={changePassword}>
          Change password
        </Button>
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
    </Dialog>
  );
}
