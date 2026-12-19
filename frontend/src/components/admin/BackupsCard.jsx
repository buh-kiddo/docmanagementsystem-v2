import { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, FormControlLabel, List, ListItem, ListItemText, Switch, TextField, Typography
} from '@mui/material';
import { Backup, Download } from '@mui/icons-material';
import { errorMessage, systemAPI } from '../../utils/api';
import { formatDateTime } from '../../utils/format';

const sizeLabel = (bytes) => (bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`);

/** Automatic database backups: schedule, list, download and "back up now". */
export default function BackupsCard() {
  const [backups, setBackups] = useState([]);
  const [schedule, setSchedule] = useState({ enabled: true, intervalHours: 24, keep: 14 });
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [list, settings] = await Promise.all([systemAPI.getBackups(), systemAPI.getSettings()]);
      setBackups(list);
      if (settings.autoBackup) setSchedule(settings.autoBackup);
    } catch (err) {
      setMessage({ severity: 'error', text: errorMessage(err, 'Could not load backups') });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const act = async (action, success) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ severity: 'success', text: success });
      load();
    } catch (err) {
      setMessage({ severity: 'error', text: err.response ? errorMessage(err, 'Failed') : err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardContent>
        <Typography variant="h6" gutterBottom>Automatic backups</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Copies of the database are kept in backend/data/backups. Uploaded files (logos, attachments, signatures)
          are in backend/uploads; back that folder up too.
        </Typography>
        {message && <Alert severity={message.severity} sx={{ mb: 2 }}>{message.text}</Alert>}

        <Box display="flex" gap={2} alignItems="center" flexWrap="wrap" mb={2}>
          <FormControlLabel
            control={<Switch checked={schedule.enabled} onChange={(e) => setSchedule({ ...schedule, enabled: e.target.checked })} />}
            label="On"
          />
          <TextField size="small" type="number" label="Every (hours)" sx={{ width: 130 }} value={schedule.intervalHours}
            onChange={(e) => setSchedule({ ...schedule, intervalHours: e.target.value })} />
          <TextField size="small" type="number" label="Keep (copies)" sx={{ width: 130 }} value={schedule.keep}
            onChange={(e) => setSchedule({ ...schedule, keep: e.target.value })} />
          <Button disabled={busy} onClick={() => act(() => systemAPI.updateSettings({ autoBackup: schedule }), 'Schedule saved')}>
            Save schedule
          </Button>
          <Button variant="contained" startIcon={<Backup />} disabled={busy}
            onClick={() => act(() => systemAPI.createDatabaseBackup(), 'Backup saved')}>
            Back up now
          </Button>
        </Box>

        <List dense disablePadding>
          {backups.map((b) => (
            <ListItem
              key={b.name}
              disableGutters
              secondaryAction={(
                <Button size="small" startIcon={<Download />}
                  onClick={() => act(() => systemAPI.downloadBackup(b.name), `Downloaded ${b.name}`)}>
                  Download
                </Button>
              )}
            >
              <ListItemText primary={formatDateTime(b.createdAt)} secondary={`${b.name} · ${sizeLabel(b.size)}`} />
            </ListItem>
          ))}
          {backups.length === 0 && <Typography color="text.secondary">No backups yet.</Typography>}
        </List>
      </CardContent>
    </Card>
  );
}
