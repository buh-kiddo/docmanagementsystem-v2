import React, { useEffect, useState } from 'react';
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Grid, TextField
} from '@mui/material';
import { clientAPI, errorMessage } from '../../utils/api';

const EMPTY_CLIENT = { name: '', email: '', phone: '', address: '', tax_pin: '' };

/** Add or edit a client. Calls onSaved with the saved client. */
export default function ClientDialog({ open, client = null, initialName = '', onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY_CLIENT);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(client ? { ...EMPTY_CLIENT, ...client } : { ...EMPTY_CLIENT, name: initialName });
    setError('');
  }, [open, client, initialName]);

  const field = (key) => ({
    value: form[key],
    onChange: (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))
  });

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const saved = client ? await clientAPI.update(client.id, form) : await clientAPI.create(form);
      onSaved(saved);
    } catch (err) {
      setError(errorMessage(err, 'Could not save the client'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{client ? 'Edit client' : 'New client'}</DialogTitle>
      <DialogContent>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Grid container spacing={2} sx={{ mt: 0 }}>
          <Grid item xs={12}>
            <TextField label="Name" required fullWidth autoFocus {...field('name')} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Phone" fullWidth {...field('phone')} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Email" type="email" fullWidth {...field('email')} />
          </Grid>
          <Grid item xs={12} sm={8}>
            <TextField label="Address" fullWidth multiline minRows={2} {...field('address')} />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField label="KRA PIN" fullWidth {...field('tax_pin')} inputProps={{ style: { textTransform: 'uppercase' } }} />
          </Grid>
        </Grid>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleSave} disabled={saving || !form.name.trim()}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
