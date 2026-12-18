import React, { useState } from 'react';
import {
  Box,
  AppBar,
  Toolbar,
  Typography,
  Button,
  Drawer,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Container,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Alert
} from '@mui/material';
import {
  Business,
  People,
  Description,
  Dashboard as DashboardIcon,
  ExitToApp,
  Security,
  Storage,
  Settings,
  CalendarToday,
  Timeline,
  Key
} from '@mui/icons-material';
import CompanyManagement from '../components/CompanyManagement';
import UserManagement from '../components/UserManagement';
import DocumentManagement from '../components/DocumentManagement';
import DashboardHome from '../components/DashboardHome';
import UserDashboard from '../components/UserDashboard';
import SecurityMonitoring from '../components/SecurityMonitoring';
import DatabaseManagement from '../components/DatabaseManagement';
import SystemManagement from '../components/SystemManagement';
import DocumentCalendar from '../components/DocumentCalendar';
import ActivityFeed from '../components/ActivityFeed';
import { authAPI } from '../utils/auth';

const Dashboard = ({ user, onLogout }) => {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [passwordMessage, setPasswordMessage] = useState(null);

  const closePasswordDialog = () => {
    setPasswordOpen(false);
    setPasswords({ current: '', next: '', confirm: '' });
    setPasswordMessage(null);
  };

  const handleChangePassword = async () => {
    if (passwords.next !== passwords.confirm) {
      setPasswordMessage({ type: 'error', text: 'The new passwords do not match' });
      return;
    }
    try {
      await authAPI.changePassword(passwords.current, passwords.next);
      setPasswords({ current: '', next: '', confirm: '' });
      setPasswordMessage({ type: 'success', text: 'Password changed' });
    } catch (err) {
      setPasswordMessage({ type: 'error', text: err.response?.data?.message || 'Could not change password' });
    }
  };

  const menuItems = [
    { id: 'dashboard', label: 'Dashboard', icon: <DashboardIcon />, roles: ['admin', 'manager', 'user'] },
    { id: 'companies', label: 'Companies', icon: <Business />, roles: ['admin'] },
    { id: 'users', label: 'Users', icon: <People />, roles: ['admin', 'manager'] },
    { id: 'documents', label: 'Documents', icon: <Description />, roles: ['manager', 'user'] },
    { id: 'calendar', label: 'Calendar', icon: <CalendarToday />, roles: ['manager', 'user'] },
    { id: 'activity', label: 'Activity', icon: <Timeline />, roles: ['manager', 'user'] },
    { id: 'security', label: 'Security', icon: <Security />, roles: ['admin'] },
    { id: 'database', label: 'Database', icon: <Storage />, roles: ['admin'] },
    { id: 'system', label: 'System', icon: <Settings />, roles: ['admin'] }
  ];

  const filteredMenuItems = menuItems.filter(item => item.roles.includes(user.role));

  const renderContent = () => {
    switch (activeTab) {
      case 'companies':
        return <CompanyManagement />;
      case 'users':
        return <UserManagement user={user} />;
      case 'documents':
        return <DocumentManagement user={user} />;
      case 'security':
        return <SecurityMonitoring />;
      case 'database':
        return <DatabaseManagement />;
      case 'system':
        return <SystemManagement />;
      case 'calendar':
        return <DocumentCalendar user={user} />;
      case 'activity':
        return <ActivityFeed user={user} />;
      default:
        return user.role === 'admin' ? <DashboardHome user={user} /> : <UserDashboard user={user} />;
    }
  };

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
      <AppBar 
        position="fixed" 
        sx={{ 
          zIndex: (theme) => theme.zIndex.drawer + 1,
          bgcolor: 'white',
          color: 'text.primary',
          boxShadow: '0 1px 3px 0 rgb(0 0 0 / 0.1)',
          borderBottom: '1px solid #e2e8f0'
        }}
      >
        <Toolbar sx={{ px: 3 }}>
          <Typography variant="h6" component="div" sx={{ flexGrow: 1, fontWeight: 700, color: 'primary.main' }}>
            📄 DMS
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <Box sx={{ textAlign: 'right' }}>
              <Typography variant="body2" sx={{ fontWeight: 500 }}>
                {user.username}
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', textTransform: 'capitalize' }}>
                {user.role}
              </Typography>
            </Box>
            <Button
              variant="text"
              onClick={() => setPasswordOpen(true)}
              startIcon={<Key />}
              sx={{ color: 'text.secondary' }}
            >
              Change password
            </Button>
            <Button 
              variant="outlined" 
              onClick={onLogout} 
              startIcon={<ExitToApp />}
              sx={{ 
                borderRadius: 2,
                color: 'text.primary',
                borderColor: 'text.secondary'
              }}
            >
              Logout
            </Button>
          </Box>
        </Toolbar>
      </AppBar>

      <Drawer
        variant="permanent"
        sx={{
          width: 280,
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            width: 280,
            boxSizing: 'border-box',
            bgcolor: 'white',
            borderRight: '1px solid #e2e8f0',
            boxShadow: 'none',
          },
        }}
      >
        <Toolbar />
        <Box sx={{ overflow: 'auto', p: 2 }}>
          <List sx={{ gap: 1, display: 'flex', flexDirection: 'column' }}>
            {filteredMenuItems.map((item) => (
              <ListItem
                button
                key={item.id}
                selected={activeTab === item.id}
                onClick={() => setActiveTab(item.id)}
                sx={{
                  borderRadius: 2,
                  mb: 0.5,
                  '&.Mui-selected': {
                    bgcolor: 'primary.main',
                    color: 'white',
                    '&:hover': {
                      bgcolor: 'primary.dark',
                    },
                    '& .MuiListItemIcon-root': {
                      color: 'white',
                    },
                  },
                  '&:hover': {
                    bgcolor: 'primary.main',
                    color: 'white',
                    '& .MuiListItemIcon-root': {
                      color: 'white',
                    },
                  },
                }}
              >
                <ListItemIcon sx={{ minWidth: 40 }}>{item.icon}</ListItemIcon>
                <ListItemText 
                  primary={item.label} 
                  primaryTypographyProps={{ fontWeight: 500 }}
                />
              </ListItem>
            ))}
          </List>
        </Box>
      </Drawer>

      <Box component="main" sx={{ flexGrow: 1, p: 4, bgcolor: 'background.default' }}>
        <Toolbar />
        <Container maxWidth="xl" sx={{ mt: 2 }}>
          {renderContent()}
        </Container>
      </Box>

      <Dialog open={passwordOpen} onClose={closePasswordDialog} maxWidth="xs" fullWidth>
        <DialogTitle>Change password</DialogTitle>
        <DialogContent>
          {passwordMessage && (
            <Alert severity={passwordMessage.type} sx={{ mb: 2 }}>{passwordMessage.text}</Alert>
          )}
          <TextField
            margin="dense" fullWidth type="password" label="Current password"
            autoComplete="current-password"
            value={passwords.current}
            onChange={(e) => setPasswords({ ...passwords, current: e.target.value })}
          />
          <TextField
            margin="dense" fullWidth type="password" label="New password"
            autoComplete="new-password"
            value={passwords.next}
            onChange={(e) => setPasswords({ ...passwords, next: e.target.value })}
          />
          <TextField
            margin="dense" fullWidth type="password" label="Repeat new password"
            autoComplete="new-password"
            value={passwords.confirm}
            onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={closePasswordDialog}>Close</Button>
          <Button
            variant="contained"
            onClick={handleChangePassword}
            disabled={!passwords.current || !passwords.next}
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default Dashboard;