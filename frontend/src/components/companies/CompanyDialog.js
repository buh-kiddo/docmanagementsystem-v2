import React, { useEffect, useState } from 'react';
import {
  Alert, Avatar, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, Divider,
  FormControl, FormControlLabel, FormGroup, Grid, InputLabel, MenuItem, Select, TextField, Typography
} from '@mui/material';
import { companyAPI, errorMessage } from '../../utils/api';

const DOCUMENT_TYPES = ['Quotation', 'L.P.O', 'Invoice', 'Receipt', 'Delivery Note'];

const blankCompany = () => ({
  name: '',
  address: '',
  phone: '',
  email: '',
  document_types: DOCUMENT_TYPES,
  settings: { currency: 'KES', taxPin: '', paymentDetails: '', defaultTerms: {} }
});

/** Add or edit a company, including its branding and document settings. */
export default function CompanyDialog({ open, company, currencies, onClose, onSaved }) {
  const [form, setForm] = useState(blankCompany);
  const [logo, setLogo] = useState(null);
  const [logoPreview, setLogoPreview] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(company ? { ...blankCompany(), ...company, settings: { ...blankCompany().settings, ...company.settings } } : blankCompany());
    setLogo(null);
    setError('');
  }, [open, company]);

  useEffect(() => {
    if (!logo) {
      setLogoPreview(null);
      return undefined;
    }
    const url = URL.createObjectURL(logo);
    setLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [logo]);

  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  const setSetting = (key, value) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, [key]: value } }));
  const toggleType = (type) => set('document_types', form.document_types.includes(type)
    ? form.document_types.filter((t) => t !== type)
    : [...form.document_types, type]);

  const handleSave = async () => {
    setSaving(true);
    setError('');
    const data = new FormData();
    ['name', 'address', 'phone', 'email'].forEach((key) => data.append(key, form[key] || ''));
    data.append('document_types', JSON.stringify(form.document_types));
    data.append('settings', JSON.stringify(form.settings));
    if (logo) data.append('logo', logo);

    try {
      onSaved(company ? await companyAPI.update(company.id, data) : await companyAPI.create(data));
    } catch (err) {
      setError(errorMessage(err, 'Could not save the company'));
    } finally {
      setSaving(false);
    }
  };

  const logoSrc = logoPreview || companyAPI.logoUrl(company?.logo);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>{company ? `Edit ${company.name}` : 'New company'}</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

        <Grid container spacing={2}>
          <Grid item xs={12} sm={8}>
            <TextField label="Company name" required fullWidth value={form.name} onChange={(e) => set('name', e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField label="KRA PIN" fullWidth value={form.settings.taxPin} onChange={(e) => setSetting('taxPin', e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Phone" fullWidth value={form.phone} onChange={(e) => set('phone', e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Email" type="email" fullWidth value={form.email} onChange={(e) => set('email', e.target.value)} />
          </Grid>
          <Grid item xs={12}>
            <TextField label="Address" fullWidth value={form.address} onChange={(e) => set('address', e.target.value)} />
          </Grid>
          <Grid item xs={12}>
            <Box display="flex" alignItems="center" gap={2}>
              <Avatar variant="rounded" src={logoSrc || undefined} sx={{ width: 64, height: 64, bgcolor: 'grey.100' }} />
              <Button component="label" variant="outlined">
                {logoSrc ? 'Change logo' : 'Upload logo'}
                <input hidden type="file" accept=".png,.jpg,.jpeg,.webp,.gif" onChange={(e) => setLogo(e.target.files[0] || null)} />
              </Button>
              <Typography variant="body2" color="text.secondary">Printed at the top of every document</Typography>
            </Box>
          </Grid>
        </Grid>

        <Divider sx={{ my: 3 }} />
        <Typography variant="subtitle1" fontWeight={600} gutterBottom>Documents</Typography>
        <Grid container spacing={2}>
          <Grid item xs={12} sm={4}>
            <FormControl fullWidth>
              <InputLabel>Currency</InputLabel>
              <Select label="Currency" value={form.settings.currency} onChange={(e) => setSetting('currency', e.target.value)}>
                {currencies.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} sm={8}>
            <FormGroup row>
              {DOCUMENT_TYPES.map((type) => (
                <FormControlLabel
                  key={type}
                  label={type}
                  control={<Checkbox checked={form.document_types.includes(type)} onChange={() => toggleType(type)} />}
                />
              ))}
            </FormGroup>
          </Grid>
          <Grid item xs={12}>
            <TextField
              label="Payment details"
              helperText="Printed on invoices, e.g. M-Pesa Paybill and bank account"
              fullWidth
              multiline
              minRows={2}
              value={form.settings.paymentDetails}
              onChange={(e) => setSetting('paymentDetails', e.target.value)}
            />
          </Grid>
          {form.document_types.map((type) => (
            <Grid item xs={12} sm={6} key={type}>
              <TextField
                label={`Default terms: ${type}`}
                placeholder="Leave empty to use the standard wording"
                fullWidth
                multiline
                minRows={2}
                value={form.settings.defaultTerms[type] || ''}
                onChange={(e) => setSetting('defaultTerms', { ...form.settings.defaultTerms, [type]: e.target.value })}
              />
            </Grid>
          ))}
        </Grid>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          onClick={handleSave}
          disabled={saving || !form.name.trim() || form.document_types.length === 0}
        >
          {saving ? 'Saving…' : 'Save'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
