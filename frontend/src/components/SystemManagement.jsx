import { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Card,
  CardContent,
  Button,
  Grid,
  TextField,
  Switch,
  FormControlLabel,
  Tabs,
  Tab,
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Chip
} from '@mui/material';
import { Save, Backup, Restore } from '@mui/icons-material';
import { systemAPI, errorMessage } from '../utils/api';
import EmailSettingsCard from './admin/EmailSettingsCard';

const SystemManagement = () => {
  const [tabValue, setTabValue] = useState(0);
  const [settings, setSettings] = useState({});
  const [health, setHealth] = useState({});
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [restoreDialog, setRestoreDialog] = useState(false);
  const [backupFile, setBackupFile] = useState(null);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [settingsData, healthData] = await Promise.all([
        systemAPI.getSettings(),
        systemAPI.getHealth()
      ]);
      setSettings(settingsData);
      setHealth(healthData);
    } catch (error) {
      setMessage(errorMessage(error, 'Failed to fetch system data'));
    }
  };

  const handleSaveSettings = async () => {
    setLoading(true);
    try {
      await systemAPI.updateSettings(settings);
      setMessage('Settings saved successfully');
    } catch (error) {
      setMessage(errorMessage(error, 'Failed to save settings'));
    } finally {
      setLoading(false);
    }
  };

  const handleBackup = async () => {
    setLoading(true);
    try {
      const backup = await systemAPI.createBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: 'application/json'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dms-backup-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setMessage('Backup created successfully');
    } catch (error) {
      setMessage(errorMessage(error, 'Backup failed'));
    } finally {
      setLoading(false);
    }
  };

  const handleRestore = async () => {
    if (!backupFile) return;

    setLoading(true);
    try {
      const text = await backupFile.text();
      const backup = JSON.parse(text);
      await systemAPI.restoreBackup(backup);
      setMessage('System restored successfully');
      setRestoreDialog(false);
      fetchData();
    } catch (error) {
      setMessage(errorMessage(error, 'Restore failed - Invalid backup file'));
    } finally {
      setLoading(false);
    }
  };

  const formatUptime = (seconds) => {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return `${hours}h ${minutes}m`;
  };

  const formatMemory = (bytes) => {
    return `${Math.round(bytes / 1024 / 1024)}MB`;
  };

  return (
    <Box>
      <Typography variant="h4" gutterBottom>
        System Management
      </Typography>

      {message && (
        <Alert severity="info" sx={{ mb: 3 }} onClose={() => setMessage('')}>
          {message}
        </Alert>
      )}

      <Tabs value={tabValue} onChange={(e, v) => setTabValue(v)} sx={{ mb: 3 }}>
        <Tab label="Settings" />
        <Tab label="Backup & Restore" />
        <Tab label="System Health" />
      </Tabs>

      {tabValue === 0 && (
        <Grid container spacing={3}>
          <Grid item xs={12} md={6}>
            <Card>
              <CardContent>
                <Typography variant="h6" gutterBottom>General Settings</Typography>
                <TextField
                  fullWidth
                  label="Application Name"
                  value={settings.appName || ''}
                  onChange={(e) => setSettings({...settings, appName: e.target.value})}
                  sx={{ mb: 2 }}
                />
                <TextField
                  fullWidth
                  label="Max File Size (MB)"
                  type="number"
                  value={settings.maxFileSize || 10}
                  onChange={(e) => setSettings({...settings, maxFileSize: parseInt(e.target.value)})}
                  sx={{ mb: 2 }}
                />
                <TextField
                  fullWidth
                  label="Session Timeout (hours)"
                  type="number"
                  value={settings.sessionTimeout || 24}
                  onChange={(e) => setSettings({...settings, sessionTimeout: parseInt(e.target.value)})}
                  sx={{ mb: 2 }}
                />
                <FormControlLabel
                  control={
                    <Switch
                      checked={settings.maintenanceMode || false}
                      onChange={(e) => setSettings({...settings, maintenanceMode: e.target.checked})}
                    />
                  }
                  label="Maintenance Mode"
                />
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={6}>
            <Card>
              <CardContent>
                <Typography variant="h6" gutterBottom>Password Policy</Typography>
                <TextField
                  fullWidth
                  label="Minimum Length"
                  type="number"
                  value={settings.passwordPolicy?.minLength || 6}
                  onChange={(e) => setSettings({
                    ...settings,
                    passwordPolicy: {
                      ...settings.passwordPolicy,
                      minLength: parseInt(e.target.value)
                    }
                  })}
                  sx={{ mb: 2 }}
                />
                <FormControlLabel
                  control={
                    <Switch
                      checked={settings.passwordPolicy?.requireUppercase || false}
                      onChange={(e) => setSettings({
                        ...settings,
                        passwordPolicy: {
                          ...settings.passwordPolicy,
                          requireUppercase: e.target.checked
                        }
                      })}
                    />
                  }
                  label="Require Uppercase"
                  sx={{ display: 'block', mb: 1 }}
                />
                <FormControlLabel
                  control={
                    <Switch
                      checked={settings.passwordPolicy?.requireNumbers || false}
                      onChange={(e) => setSettings({
                        ...settings,
                        passwordPolicy: {
                          ...settings.passwordPolicy,
                          requireNumbers: e.target.checked
                        }
                      })}
                    />
                  }
                  label="Require Numbers"
                  sx={{ display: 'block', mb: 1 }}
                />
                <FormControlLabel
                  control={
                    <Switch
                      checked={settings.passwordPolicy?.requireSpecialChars || false}
                      onChange={(e) => setSettings({
                        ...settings,
                        passwordPolicy: {
                          ...settings.passwordPolicy,
                          requireSpecialChars: e.target.checked
                        }
                      })}
                    />
                  }
                  label="Require Special Characters"
                />
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12}>
            <EmailSettingsCard
              value={settings.emailSettings}
              onChange={(emailSettings) => setSettings({ ...settings, emailSettings })}
            />
          </Grid>

          <Grid item xs={12}>
            <Button
              variant="contained"
              startIcon={<Save />}
              onClick={handleSaveSettings}
              disabled={loading}
            >
              Save Settings
            </Button>
          </Grid>
        </Grid>
      )}

      {tabValue === 1 && (
        <Grid container spacing={3}>
          <Grid item xs={12} md={6}>
            <Card>
              <CardContent>
                <Typography variant="h6" gutterBottom>
                  <Backup /> Create Backup
                </Typography>
                <Typography variant="body2" color="textSecondary" gutterBottom>
                  Download a complete backup of your system data
                </Typography>
                <Button
                  variant="contained"
                  onClick={handleBackup}
                  disabled={loading}
                  fullWidth
                >
                  Create Backup
                </Button>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={6}>
            <Card>
              <CardContent>
                <Typography variant="h6" gutterBottom>
                  <Restore /> Restore System
                </Typography>
                <Typography variant="body2" color="textSecondary" gutterBottom>
                  Restore system from a backup file
                </Typography>
                <Button
                  variant="outlined"
                  color="warning"
                  onClick={() => setRestoreDialog(true)}
                  disabled={loading}
                  fullWidth
                >
                  Restore from Backup
                </Button>
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      )}

      {tabValue === 2 && (
        <Grid container spacing={3}>
          <Grid item xs={12} md={4}>
            <Card>
              <CardContent>
                <Typography variant="h6" gutterBottom>System Status</Typography>
                <Chip
                  label={health.status || 'Unknown'}
                  color={health.status === 'healthy' ? 'success' : 'error'}
                  sx={{ mb: 2 }}
                />
                <Typography variant="body2">
                  Uptime: {health.uptime ? formatUptime(health.uptime) : 'N/A'}
                </Typography>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={4}>
            <Card>
              <CardContent>
                <Typography variant="h6" gutterBottom>Memory Usage</Typography>
                <Typography variant="body2">
                  Used: {health.memory ? formatMemory(health.memory.heapUsed) : 'N/A'}
                </Typography>
                <Typography variant="body2">
                  Total: {health.memory ? formatMemory(health.memory.heapTotal) : 'N/A'}
                </Typography>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={4}>
            <Card>
              <CardContent>
                <Typography variant="h6" gutterBottom>Services</Typography>
                {health.services && Object.entries(health.services).map(([service, status]) => (
                  <Box key={service} display="flex" justifyContent="space-between" mb={1}>
                    <Typography variant="body2">{service}:</Typography>
                    <Chip
                      label={status}
                      color={status === 'active' || status === 'connected' || status === 'accessible' ? 'success' : 'error'}
                      size="small"
                    />
                  </Box>
                ))}
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      )}

      <Dialog open={restoreDialog} onClose={() => setRestoreDialog(false)}>
        <DialogTitle>Restore System</DialogTitle>
        <DialogContent>
          <Typography gutterBottom>
            Select a backup file to restore the system. This will overwrite current data.
          </Typography>
          <input
            type="file"
            accept=".json"
            onChange={(e) => setBackupFile(e.target.files[0])}
            style={{ width: '100%', marginTop: 16 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRestoreDialog(false)}>Cancel</Button>
          <Button
            onClick={handleRestore}
            variant="contained"
            color="warning"
            disabled={!backupFile || loading}
          >
            Restore
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default SystemManagement;