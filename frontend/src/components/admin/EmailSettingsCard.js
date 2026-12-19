import React, { useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, FormControlLabel, Grid, Switch, TextField, Typography
} from '@mui/material';
import { errorMessage, systemAPI } from '../../utils/api';

/** SMTP settings inside the system settings form. Save with the form's Save button. */
export default function EmailSettingsCard({ value = {}, onChange }) {
  const [testTo, setTestTo] = useState('');
  const [result, setResult] = useState(null);

  const set = (key, next) => onChange({ ...value, [key]: next });
  const field = (key, label, props = {}) => (
    <TextField fullWidth size="small" label={label} value={value[key] ?? ''} onChange={(e) => set(key, e.target.value)} {...props} />
  );

  const sendTest = async () => {
    setResult(null);
    try {
      setResult({ severity: 'success', text: (await systemAPI.testEmail(testTo)).message });
    } catch (err) {
      setResult({ severity: 'error', text: errorMessage(err, 'Sending failed') });
    }
  };

  return (
    <Card>
      <CardContent>
        <Typography variant="h6" gutterBottom>Email</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Used to email documents to clients and, if switched on, to send notifications.
          For Gmail use smtp.gmail.com, port 587 and an app password.
        </Typography>
        <Grid container spacing={2}>
          <Grid item xs={12} sm={8}>{field('smtpHost', 'SMTP server')}</Grid>
          <Grid item xs={12} sm={4}>{field('smtpPort', 'Port', { type: 'number' })}</Grid>
          <Grid item xs={12} sm={6}>{field('smtpUser', 'Username')}</Grid>
          <Grid item xs={12} sm={6}>{field('smtpPassword', 'Password', { type: 'password', autoComplete: 'new-password' })}</Grid>
          <Grid item xs={12} sm={6}>{field('fromEmail', 'Send from (email)')}</Grid>
          <Grid item xs={12} sm={6}>{field('fromName', 'Send from (name)')}</Grid>
          <Grid item xs={12}>
            <FormControlLabel
              control={<Switch checked={Boolean(value.notifyByEmail)} onChange={(e) => set('notifyByEmail', e.target.checked)} />}
              label="Also email notifications to people who have an email address"
            />
          </Grid>
        </Grid>
        <Box display="flex" gap={1} mt={2}>
          <TextField size="small" fullWidth label="Send a test email to" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
          <Button variant="outlined" onClick={sendTest} disabled={!testTo}>Test</Button>
        </Box>
        <Typography variant="caption" color="text.secondary">Save the settings first, then test.</Typography>
        {result && <Alert severity={result.severity} sx={{ mt: 1 }}>{result.text}</Alert>}
      </CardContent>
    </Card>
  );
}
