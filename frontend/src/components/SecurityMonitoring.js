import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Tabs,
  Tab,
  Button,
  Chip,
  IconButton,
  Alert
} from '@mui/material';
import { Refresh, Block } from '@mui/icons-material';
import { securityAPI, errorMessage } from '../utils/api';

const SecurityMonitoring = () => {
  const [loadError, setLoadError] = useState('');
  const [tabValue, setTabValue] = useState(0);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loginAttempts, setLoginAttempts] = useState([]);
  const [activeSessions, setActiveSessions] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [logs, attempts, sessions] = await Promise.all([
        securityAPI.getAuditLogs(),
        securityAPI.getLoginAttempts(),
        securityAPI.getActiveSessions()
      ]);
      setAuditLogs(logs);
      setLoginAttempts(attempts);
      setActiveSessions(sessions);
    } catch (error) {
      setLoadError(errorMessage(error, 'Could not load security data'));
    } finally {
      setLoading(false);
    }
  };

  const handleTerminateSession = async (sessionId) => {
    if (window.confirm('Are you sure you want to terminate this session?')) {
      try {
        await securityAPI.terminateSession(sessionId);
        fetchData();
      } catch (error) {
        setLoadError(errorMessage(error, 'Could not end the session'));
      }
    }
  };

  const getActionColor = (action) => {
    switch (action) {
      case 'LOGIN': return 'success';
      case 'FAILED_LOGIN': return 'error';
      case 'DELETE_USER': case 'DELETE_COMPANY': return 'warning';
      default: return 'primary';
    }
  };

  return (
    <Box>
      {loadError && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setLoadError('')}>{loadError}</Alert>}
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
        <Typography variant="h4">Security Monitoring</Typography>
        <Button
          variant="outlined"
          startIcon={<Refresh />}
          onClick={fetchData}
          disabled={loading}
        >
          Refresh
        </Button>
      </Box>

      <Tabs value={tabValue} onChange={(e, v) => setTabValue(v)} sx={{ mb: 3 }}>
        <Tab label="Audit Logs" />
        <Tab label="Login Attempts" />
        <Tab label="Active Sessions" />
      </Tabs>

      {tabValue === 0 && (
        <TableContainer component={Paper}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Timestamp</TableCell>
                <TableCell>User</TableCell>
                <TableCell>Action</TableCell>
                <TableCell>Details</TableCell>
                <TableCell>IP Address</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {auditLogs.map((log) => (
                <TableRow key={log.id}>
                  <TableCell>{new Date(log.timestamp).toLocaleString()}</TableCell>
                  <TableCell>{log.username || log.userId || 'System'}</TableCell>
                  <TableCell>
                    <Chip
                      label={log.action}
                      color={getActionColor(log.action)}
                      size="small"
                    />
                  </TableCell>
                  <TableCell>{log.details}</TableCell>
                  <TableCell>{log.ip}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {tabValue === 1 && (
        <TableContainer component={Paper}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Timestamp</TableCell>
                <TableCell>Username</TableCell>
                <TableCell>IP Address</TableCell>
                <TableCell>Status</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loginAttempts.map((attempt) => (
                <TableRow key={attempt.id}>
                  <TableCell>{new Date(attempt.timestamp).toLocaleString()}</TableCell>
                  <TableCell>{attempt.username}</TableCell>
                  <TableCell>{attempt.ip}</TableCell>
                  <TableCell>
                    <Chip
                      label={attempt.success ? 'Success' : 'Failed'}
                      color={attempt.success ? 'success' : 'error'}
                      size="small"
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {tabValue === 2 && (
        <TableContainer component={Paper}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Username</TableCell>
                <TableCell>IP Address</TableCell>
                <TableCell>Login Time</TableCell>
                <TableCell>Last Activity</TableCell>
                <TableCell>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {activeSessions.map((session) => (
                <TableRow key={session.id}>
                  <TableCell>{session.username}</TableCell>
                  <TableCell>{session.ip}</TableCell>
                  <TableCell>{new Date(session.loginTime).toLocaleString()}</TableCell>
                  <TableCell>{new Date(session.lastActivity).toLocaleString()}</TableCell>
                  <TableCell>
                    <IconButton
                      color="error"
                      onClick={() => handleTerminateSession(session.id)}
                    >
                      <Block />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Box>
  );
};

export default SecurityMonitoring;