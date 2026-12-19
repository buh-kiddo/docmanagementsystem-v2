import { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Card,
  CardContent,
  Button,
  Grid,
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions
} from '@mui/material';
import { Download, CleaningServices, Assessment } from '@mui/icons-material';
import { systemAPI, errorMessage } from '../utils/api';
import BackupsCard from './admin/BackupsCard';

const DatabaseManagement = () => {
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [exportDialog, setExportDialog] = useState(false);
  const [exportData, setExportData] = useState(null);

  useEffect(() => {
    fetchStats();
  }, []);

  const fetchStats = async () => {
    try {
      const data = await systemAPI.getStats();
      setStats(data);
    } catch (error) {
      setMessage(errorMessage(error, 'Failed to fetch system statistics'));
    }
  };

  const handleCleanup = async (type) => {
    if (window.confirm(`Are you sure you want to cleanup ${type}?`)) {
      setLoading(true);
      try {
        const result = await systemAPI.cleanupData(type);
        setMessage(`Successfully cleaned ${result.count} records`);
        fetchStats();
      } catch (error) {
        setMessage(errorMessage(error, 'Cleanup failed'));
      } finally {
        setLoading(false);
      }
    }
  };

  const handleExport = async () => {
    setLoading(true);
    try {
      const data = await systemAPI.exportData();
      setExportData(data);
      setExportDialog(true);
    } catch (error) {
      setMessage(errorMessage(error, 'Export failed'));
    } finally {
      setLoading(false);
    }
  };

  const downloadExport = () => {
    const blob = new Blob([JSON.stringify(exportData, null, 2)], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dms-export-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setExportDialog(false);
  };

  const StatCard = ({ title, value, color }) => (
    <Card>
      <CardContent>
        <Typography variant="h6" color={color}>
          {title}
        </Typography>
        <Typography variant="h3">
          {value}
        </Typography>
      </CardContent>
    </Card>
  );

  return (
    <Box>
      <Typography variant="h4" gutterBottom>
        Database Management
      </Typography>

      {message && (
        <Alert severity="info" sx={{ mb: 3 }} onClose={() => setMessage('')}>
          {message}
        </Alert>
      )}

      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} sm={6} md={2}>
          <StatCard title="Companies" value={stats.companies || 0} color="primary.main" />
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <StatCard title="Users" value={stats.users || 0} color="success.main" />
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <StatCard title="Documents" value={stats.documents || 0} color="warning.main" />
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <StatCard title="Audit Logs" value={stats.auditLogs || 0} color="info.main" />
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <StatCard title="Active Sessions" value={stats.activeSessions || 0} color="secondary.main" />
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <StatCard title="Failed Logins" value={stats.failedLogins || 0} color="error.main" />
        </Grid>
      </Grid>

      <Grid container spacing={3}>
        <Grid item xs={12} md={4}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                <Assessment /> Data Export
              </Typography>
              <Typography variant="body2" color="textSecondary" gutterBottom>
                Export all system data for backup or migration
              </Typography>
              <Button
                variant="contained"
                startIcon={<Download />}
                onClick={handleExport}
                disabled={loading}
                fullWidth
              >
                Export Data
              </Button>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={4}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                <CleaningServices /> Cleanup Old Logs
              </Typography>
              <Typography variant="body2" color="textSecondary" gutterBottom>
                Remove audit logs older than 7 days
              </Typography>
              <Button
                variant="outlined"
                color="warning"
                onClick={() => handleCleanup('old-logs')}
                disabled={loading}
                fullWidth
              >
                Cleanup Logs
              </Button>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={4}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                <CleaningServices /> Cleanup Login Attempts
              </Typography>
              <Typography variant="body2" color="textSecondary" gutterBottom>
                Remove login attempts older than 24 hours
              </Typography>
              <Button
                variant="outlined"
                color="warning"
                onClick={() => handleCleanup('old-attempts')}
                disabled={loading}
                fullWidth
              >
                Cleanup Attempts
              </Button>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={4}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                <CleaningServices /> Cleanup Inactive Sessions
              </Typography>
              <Typography variant="body2" color="textSecondary" gutterBottom>
                Remove sessions inactive for 24+ hours
              </Typography>
              <Button
                variant="outlined"
                color="warning"
                onClick={() => handleCleanup('inactive-sessions')}
                disabled={loading}
                fullWidth
              >
                Cleanup Sessions
              </Button>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Box sx={{ mt: 3 }}>
        <BackupsCard />
      </Box>

      <Dialog open={exportDialog} onClose={() => setExportDialog(false)}>
        <DialogTitle>Export Data</DialogTitle>
        <DialogContent>
          <Typography>
            Export contains {exportData?.companies?.length || 0} companies, {' '}
            {exportData?.users?.length || 0} users, and {' '}
            {exportData?.documents?.length || 0} documents.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setExportDialog(false)}>Cancel</Button>
          <Button onClick={downloadExport} variant="contained">Download</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default DatabaseManagement;