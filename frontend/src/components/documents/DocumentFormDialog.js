import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider,
  FormControl, Grid, InputLabel, MenuItem, Select, TextField, Typography
} from '@mui/material';
import { AttachFile } from '@mui/icons-material';
import { documentAPI, errorMessage } from '../../utils/api';
import { formatMoney } from '../../utils/format';
import { documentTotals } from '../../utils/totals';
import ClientDialog from '../clients/ClientDialog';
import LineItemsEditor, { newLineItem } from './LineItemsEditor';

const CATEGORIES = ['Financial', 'Sales', 'Procurement', 'Operations', 'General'];
const ADD_CLIENT_OPTION = { id: '__new__', name: '' };

function initialForm(typeDef, existing) {
  if (existing) {
    return {
      title: existing.title,
      description: existing.description,
      category: existing.category,
      client_id: existing.client_id || '',
      tags: existing.tags,
      template_fields: { ...existing.template_fields },
      shipping_amount: existing.shipping_amount || '',
      items: existing.items.map(({ description, quantity, unit_price, tax_rate, discount_rate }) => ({
        description, quantity, unit_price, tax_rate, discount_rate
      }))
    };
  }
  return {
    title: '',
    description: '',
    category: 'Financial',
    client_id: '',
    tags: [],
    template_fields: { terms: typeDef.defaultTerms || '' },
    shipping_amount: '',
    items: typeDef.itemsOptional ? [] : [newLineItem()]
  };
}

function TemplateField({ field, value, onChange }) {
  if (field.type === 'select') {
    return (
      <FormControl fullWidth required={field.required}>
        <InputLabel>{field.label}</InputLabel>
        <Select label={field.label} value={value || ''} onChange={(e) => onChange(e.target.value)}>
          {field.options.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
        </Select>
      </FormControl>
    );
  }
  return (
    <TextField
      label={field.label}
      required={field.required}
      fullWidth
      type={field.type === 'textarea' ? 'text' : field.type}
      multiline={field.type === 'textarea'}
      minRows={field.type === 'textarea' ? 2 : undefined}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      InputLabelProps={field.type === 'date' ? { shrink: true } : undefined}
      inputProps={field.type === 'number' ? { min: 0, step: 'any' } : undefined}
    />
  );
}

/**
 * Create a new document of `typeDef`, or edit `existing` when given.
 * Field definitions come from the server (GET /api/documents/types).
 */
export default function DocumentFormDialog({
  open, typeDef, commonFields, existing, clients, currency, onClientCreated, onClose, onSaved
}) {
  const [form, setForm] = useState(null);
  const [file, setFile] = useState(null);
  const [removeFile, setRemoveFile] = useState(false);
  const [clientDialog, setClientDialog] = useState({ open: false, name: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !typeDef) return;
    setForm(initialForm(typeDef, existing));
    setFile(null);
    setRemoveFile(false);
    setError('');
  }, [open, typeDef, existing]);

  const totals = useMemo(
    () => (form ? documentTotals(form.items, typeDef?.shipping ? form.shipping_amount : 0) : null),
    [form, typeDef]
  );

  if (!form || !typeDef) return null;

  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  const setField = (key, value) => setForm((prev) => ({ ...prev, template_fields: { ...prev.template_fields, [key]: value } }));
  const docCurrency = existing?.currency || currency;
  const selectedClient = clients.find((c) => c.id === form.client_id) || null;

  const handleSubmit = async () => {
    setSaving(true);
    setError('');
    const data = new FormData();
    data.append('type', typeDef.name);
    data.append('title', form.title);
    data.append('description', form.description);
    data.append('category', form.category);
    data.append('client_id', form.client_id);
    data.append('tags', JSON.stringify(form.tags));
    data.append('template_fields', JSON.stringify(form.template_fields));
    data.append('items', JSON.stringify(form.items));
    if (typeDef.shipping) data.append('shipping_amount', form.shipping_amount || 0);
    if (file) data.append('file', file);
    if (removeFile) data.append('remove_file', 'true');

    try {
      const saved = existing ? await documentAPI.update(existing.id, data) : await documentAPI.create(data);
      onSaved(saved);
    } catch (err) {
      setError(errorMessage(err, 'Could not save the document'));
    } finally {
      setSaving(false);
    }
  };

  const handleClientCreated = (client) => {
    setClientDialog({ open: false, name: '' });
    onClientCreated(client);
    set('client_id', client.id);
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="lg" fullWidth>
      <DialogTitle>
        {existing ? `Edit ${existing.document_number}` : `New ${typeDef.heading.toLowerCase()}`}
        {!existing && (
          <Typography variant="body2" color="text.secondary">The number is assigned when you save.</Typography>
        )}
      </DialogTitle>

      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

        <Grid container spacing={2}>
          <Grid item xs={12} md={6}>
            <TextField label="Title" required fullWidth value={form.title} onChange={(e) => set('title', e.target.value)} />
          </Grid>
          <Grid item xs={12} md={6}>
            <Autocomplete
              options={[...clients, ADD_CLIENT_OPTION]}
              value={selectedClient}
              getOptionLabel={(option) => option.name}
              isOptionEqualToValue={(option, value) => option.id === value.id}
              filterOptions={(options, { inputValue }) => {
                const term = inputValue.trim().toLowerCase();
                const matches = options.filter((o) => o !== ADD_CLIENT_OPTION
                  && [o.name, o.phone, o.email].some((v) => (v || '').toLowerCase().includes(term)));
                return [...matches, { ...ADD_CLIENT_OPTION, name: inputValue.trim() }];
              }}
              renderOption={({ key, ...props }, option) => (
                <li key={option.id} {...props}>
                  {option.id === ADD_CLIENT_OPTION.id
                    ? <Typography color="primary">+ Add {option.name ? `"${option.name}"` : 'a new client'}</Typography>
                    : (
                      <Box>
                        <Typography>{option.name}</Typography>
                        <Typography variant="caption" color="text.secondary">{[option.phone, option.email].filter(Boolean).join(' · ')}</Typography>
                      </Box>
                    )}
                </li>
              )}
              onChange={(_event, option) => {
                if (option?.id === ADD_CLIENT_OPTION.id) setClientDialog({ open: true, name: option.name });
                else set('client_id', option?.id || '');
              }}
              renderInput={(params) => <TextField {...params} label={typeDef.parties.to} placeholder="Walk-in customer" />}
            />
          </Grid>

          {typeDef.fields.map((field) => (
            <Grid item xs={12} md={field.type === 'textarea' ? 12 : 6} key={field.key}>
              <TemplateField field={field} value={form.template_fields[field.key]} onChange={(v) => setField(field.key, v)} />
            </Grid>
          ))}
        </Grid>

        <Divider sx={{ my: 3 }} />
        <Typography variant="h6" gutterBottom>
          {typeDef.pricing ? 'Items' : 'Items delivered'}
          {typeDef.itemsOptional && <Typography component="span" color="text.secondary"> (optional)</Typography>}
        </Typography>
        <LineItemsEditor items={form.items} onChange={(items) => set('items', items)} pricing={typeDef.pricing} currency={docCurrency} />

        {typeDef.pricing && form.items.length > 0 && (
          <Box sx={{ ml: 'auto', mt: 2, maxWidth: 360 }}>
            {typeDef.shipping && (
              <TextField
                label="Delivery / shipping"
                type="number"
                size="small"
                fullWidth
                sx={{ mb: 1.5 }}
                value={form.shipping_amount}
                onChange={(e) => set('shipping_amount', e.target.value)}
                inputProps={{ min: 0, step: 'any' }}
              />
            )}
            {[['Subtotal', totals.subtotal], ['VAT', totals.tax], ...(totals.shipping ? [['Shipping', totals.shipping]] : [])]
              .map(([label, value]) => (
                <Box key={label} display="flex" justifyContent="space-between">
                  <Typography color="text.secondary">{label}</Typography>
                  <Typography>{formatMoney(value, docCurrency)}</Typography>
                </Box>
              ))}
            <Box display="flex" justifyContent="space-between" mt={1} pt={1} borderTop={1} borderColor="divider">
              <Typography fontWeight={700}>Total</Typography>
              <Typography fontWeight={700}>{formatMoney(totals.total, docCurrency)}</Typography>
            </Box>
          </Box>
        )}

        <Divider sx={{ my: 3 }} />
        <Grid container spacing={2}>
          {commonFields.map((field) => (
            <Grid item xs={12} md={6} key={field.key}>
              <TemplateField field={field} value={form.template_fields[field.key]} onChange={(v) => setField(field.key, v)} />
            </Grid>
          ))}
          <Grid item xs={12} md={6}>
            <TextField
              label="Internal description"
              helperText="Not printed on the document"
              fullWidth
              multiline
              minRows={2}
              value={form.description}
              onChange={(e) => set('description', e.target.value)}
            />
          </Grid>
          <Grid item xs={12} md={3}>
            <FormControl fullWidth>
              <InputLabel>Category</InputLabel>
              <Select label="Category" value={form.category} onChange={(e) => set('category', e.target.value)}>
                {CATEGORIES.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={3}>
            <Autocomplete
              multiple
              freeSolo
              options={[]}
              value={form.tags}
              onChange={(_event, tags) => set('tags', tags)}
              renderTags={(tags, getTagProps) => tags.map((tag, index) => {
                const { key, ...tagProps } = getTagProps({ index });
                return <Chip key={key} size="small" label={tag} {...tagProps} />;
              })}
              renderInput={(params) => <TextField {...params} label="Tags" placeholder="Type and press Enter" />}
            />
          </Grid>
          <Grid item xs={12}>
            <Box display="flex" alignItems="center" gap={2} flexWrap="wrap">
              <Button component="label" variant="outlined" startIcon={<AttachFile />}>
                {file ? 'Change attachment' : 'Attach a file'}
                <input hidden type="file" onChange={(e) => { setFile(e.target.files[0] || null); setRemoveFile(false); }} />
              </Button>
              {file && <Typography variant="body2">{file.name}</Typography>}
              {!file && existing?.file_name && !removeFile && (
                <>
                  <Typography variant="body2">Current: {existing.file_name}</Typography>
                  <Button size="small" color="error" onClick={() => setRemoveFile(true)}>Remove</Button>
                </>
              )}
              {removeFile && <Typography variant="body2" color="error">The attachment will be removed</Typography>}
            </Box>
          </Grid>
        </Grid>
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleSubmit} disabled={saving || !form.title.trim()}>
          {saving ? 'Saving…' : existing ? 'Save changes' : `Create ${typeDef.heading.toLowerCase()}`}
        </Button>
      </DialogActions>

      <ClientDialog
        open={clientDialog.open}
        initialName={clientDialog.name}
        onClose={() => setClientDialog({ open: false, name: '' })}
        onSaved={handleClientCreated}
      />
    </Dialog>
  );
}
