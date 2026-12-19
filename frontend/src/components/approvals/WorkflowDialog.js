import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Grid, IconButton,
  MenuItem, Switch, TextField, Typography
} from '@mui/material';
import { Add, Delete } from '@mui/icons-material';
import { approvalAPI, errorMessage } from '../../utils/api';

const DOCUMENT_TYPES = ['Quotation', 'L.P.O', 'Invoice', 'Receipt', 'Delivery Note'];
const ANY_MANAGER = '';

const blankWorkflow = () => ({
  name: '',
  documentType: 'Invoice',
  minAmount: 0,
  active: true,
  steps: [{ name: 'Manager approval', approverUserId: ANY_MANAGER }]
});

/** Create or edit an approval workflow: which documents it covers and who approves, in order. */
export default function WorkflowDialog({ open, workflow, colleagues, onClose, onSaved }) {
  const [form, setForm] = useState(blankWorkflow);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(workflow
      ? { ...workflow, steps: workflow.steps.map((s) => ({ name: s.name, approverUserId: s.approverUserId || ANY_MANAGER })) }
      : blankWorkflow());
    setError('');
  }, [open, workflow]);

  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  const setStep = (index, key, value) =>
    set('steps', form.steps.map((step, i) => (i === index ? { ...step, [key]: value } : step)));

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const saved = workflow
        ? await approvalAPI.updateWorkflow(workflow.id, form)
        : await approvalAPI.createWorkflow(form);
      onSaved(saved);
    } catch (err) {
      setError(errorMessage(err, 'Could not save the workflow'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{workflow ? 'Edit approval workflow' : 'New approval workflow'}</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Grid container spacing={2}>
          <Grid item xs={12}>
            <TextField label="Name" fullWidth placeholder="e.g. Large invoices" value={form.name} onChange={(e) => set('name', e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField select label="Document type" fullWidth value={form.documentType} onChange={(e) => set('documentType', e.target.value)}>
              {DOCUMENT_TYPES.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Applies from amount" type="number" fullWidth value={form.minAmount}
              helperText="0 means every document of this type"
              onChange={(e) => set('minAmount', e.target.value)} inputProps={{ min: 0 }} />
          </Grid>
        </Grid>

        <Typography variant="subtitle1" fontWeight={600} sx={{ mt: 3, mb: 1 }}>Steps, in order</Typography>
        {form.steps.map((step, index) => (
          // Steps are edited in place and have no id until saved.
          <Box key={index} display="flex" gap={1} alignItems="center" mb={1.5}>
            <Typography sx={{ width: 20 }} color="text.secondary">{index + 1}.</Typography>
            <TextField size="small" label="Step name" sx={{ flex: 1 }} value={step.name}
              onChange={(e) => setStep(index, 'name', e.target.value)} />
            <TextField select size="small" label="Approved by" sx={{ flex: 1 }} value={step.approverUserId}
              onChange={(e) => setStep(index, 'approverUserId', e.target.value)}>
              <MenuItem value={ANY_MANAGER}>Any manager</MenuItem>
              {colleagues.map((c) => <MenuItem key={c.id} value={c.id}>{c.username}</MenuItem>)}
            </TextField>
            <IconButton aria-label="Remove step" disabled={form.steps.length === 1}
              onClick={() => set('steps', form.steps.filter((_, i) => i !== index))}>
              <Delete fontSize="small" />
            </IconButton>
          </Box>
        ))}
        <Button startIcon={<Add />} disabled={form.steps.length >= 10}
          onClick={() => set('steps', [...form.steps, { name: `Step ${form.steps.length + 1}`, approverUserId: ANY_MANAGER }])}>
          Add step
        </Button>

        <FormControlLabel sx={{ display: 'block', mt: 2 }}
          control={<Switch checked={form.active} onChange={(e) => set('active', e.target.checked)} />}
          label="Active" />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={saving || !form.name.trim()}>{saving ? 'Saving…' : 'Save'}</Button>
      </DialogActions>
    </Dialog>
  );
}
