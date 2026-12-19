import React, { useEffect, useState } from 'react';
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Grid, MenuItem, TextField
} from '@mui/material';
import { errorMessage, taskAPI } from '../../utils/api';

export const TASK_STATUSES = { open: 'To do', in_progress: 'In progress', done: 'Done' };
export const TASK_PRIORITIES = { low: 'Low', normal: 'Normal', high: 'High' };

const blankTask = () => ({ title: '', description: '', assignedTo: '', dueDate: '', priority: 'normal', status: 'open', documentId: '' });

export default function TaskDialog({ open, task, colleagues, documents, onClose, onSaved }) {
  const [form, setForm] = useState(blankTask);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(task ? {
      title: task.title,
      description: task.description,
      assignedTo: task.assignedTo || '',
      dueDate: task.dueDate || '',
      priority: task.priority,
      status: task.status,
      documentId: task.documentId || ''
    } : blankTask());
    setError('');
  }, [open, task]);

  const field = (key) => ({ value: form[key], onChange: (e) => setForm((prev) => ({ ...prev, [key]: e.target.value })) });

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      onSaved(task ? await taskAPI.update(task.id, form) : await taskAPI.create(form));
    } catch (err) {
      setError(errorMessage(err, 'Could not save the task'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{task ? 'Edit task' : 'New task'}</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Grid container spacing={2}>
          <Grid item xs={12}><TextField label="Title" required fullWidth autoFocus {...field('title')} /></Grid>
          <Grid item xs={12}><TextField label="Details" fullWidth multiline minRows={3} {...field('description')} /></Grid>
          <Grid item xs={12} sm={6}>
            <TextField select label="Assigned to" fullWidth {...field('assignedTo')}>
              <MenuItem value="">Nobody</MenuItem>
              {colleagues.map((c) => <MenuItem key={c.id} value={c.id}>{c.username}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Due date" type="date" fullWidth InputLabelProps={{ shrink: true }} {...field('dueDate')} />
          </Grid>
          <Grid item xs={6}>
            <TextField select label="Priority" fullWidth {...field('priority')}>
              {Object.entries(TASK_PRIORITIES).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid item xs={6}>
            <TextField select label="Status" fullWidth {...field('status')}>
              {Object.entries(TASK_STATUSES).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid item xs={12}>
            <TextField select label="Related document" fullWidth {...field('documentId')}>
              <MenuItem value="">None</MenuItem>
              {documents.map((d) => <MenuItem key={d.id} value={d.id}>{d.document_number}: {d.title}</MenuItem>)}
            </TextField>
          </Grid>
        </Grid>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={saving || !form.title.trim()}>{saving ? 'Saving…' : 'Save'}</Button>
      </DialogActions>
    </Dialog>
  );
}
