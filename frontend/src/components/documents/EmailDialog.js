import React, { useEffect, useState } from 'react';
import {
  Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, TextField
} from '@mui/material';
import { documentAPI, errorMessage } from '../../utils/api';

/** Emails a document, with its PDF attached, to the client or anyone else. */
export default function EmailDialog({ doc, typeDef, clientEmail, companyName, onClose, onSent }) {
  const [form, setForm] = useState({ to: '', cc: '', subject: '', message: '', attachPdf: true });
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const heading = typeDef.heading.toLowerCase();
    setForm({
      to: clientEmail || '',
      cc: '',
      subject: `${typeDef.heading} ${doc.document_number}${companyName ? ` from ${companyName}` : ''}`,
      message: `Hello,\n\nPlease find attached our ${heading} ${doc.document_number}.\n\nKind regards,\n${companyName || ''}`,
      attachPdf: true
    });
  }, [doc, typeDef, clientEmail, companyName]);

  const field = (key) => ({ value: form[key], onChange: (e) => setForm((prev) => ({ ...prev, [key]: e.target.value })) });

  const send = async () => {
    setSending(true);
    setError('');
    try {
      const { message } = await documentAPI.email(doc.id, form);
      onSent(message);
    } catch (err) {
      setError(errorMessage(err, 'The email could not be sent'));
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Email {doc.document_number}</DialogTitle>
      <DialogContent>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <TextField margin="dense" fullWidth label="To" helperText="Separate several addresses with commas" {...field('to')} />
        <TextField margin="dense" fullWidth label="Cc" {...field('cc')} />
        <TextField margin="dense" fullWidth label="Subject" {...field('subject')} />
        <TextField margin="dense" fullWidth label="Message" multiline minRows={5} {...field('message')} />
        <FormControlLabel
          control={<Checkbox checked={form.attachPdf} onChange={(e) => setForm((prev) => ({ ...prev, attachPdf: e.target.checked }))} />}
          label="Attach the PDF"
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={send} disabled={sending || !form.to.trim()}>
          {sending ? 'Sending…' : 'Send'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
