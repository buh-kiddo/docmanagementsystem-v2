import React, { useCallback, useState } from 'react';
import {
  AppBar, Box, Button, Container, Drawer, IconButton, List, ListItemButton, ListItemIcon, ListItemText,
  Toolbar, Tooltip, Typography, useMediaQuery
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import {
  AccountCircle, Assessment, Business, CalendarToday, Contacts, Dashboard as DashboardIcon, Description,
  ExitToApp, FactCheck, Menu as MenuIcon, People, Security, Settings, Storage, TaskAlt, Timeline
} from '@mui/icons-material';
import CompaniesPage from '../components/companies/CompaniesPage';
import UserManagement from '../components/UserManagement';
import DocumentsPage from '../components/documents/DocumentsPage';
import ClientsPage from '../components/clients/ClientsPage';
import ApprovalsPage from '../components/approvals/ApprovalsPage';
import TasksPage from '../components/tasks/TasksPage';
import ReportsPage from '../components/reports/ReportsPage';
import DashboardHome from '../components/DashboardHome';
import UserDashboard from '../components/UserDashboard';
import SecurityMonitoring from '../components/SecurityMonitoring';
import DatabaseManagement from '../components/DatabaseManagement';
import SystemManagement from '../components/SystemManagement';
import DocumentCalendar from '../components/DocumentCalendar';
import ActivityFeed from '../components/ActivityFeed';
import NotificationBell from '../components/layout/NotificationBell';
import AccountDialog from '../components/account/AccountDialog';

const DRAWER_WIDTH = 260;

const MENU = [
  { id: 'dashboard', label: 'Dashboard', icon: <DashboardIcon />, roles: ['admin', 'manager', 'user'] },
  { id: 'companies', label: 'Companies', icon: <Business />, roles: ['admin'] },
  { id: 'users', label: 'Users', icon: <People />, roles: ['admin', 'manager'] },
  { id: 'documents', label: 'Documents', icon: <Description />, roles: ['manager', 'user'] },
  { id: 'approvals', label: 'Approvals', icon: <FactCheck />, roles: ['manager', 'user'] },
  { id: 'tasks', label: 'Tasks', icon: <TaskAlt />, roles: ['manager', 'user'] },
  { id: 'clients', label: 'Clients', icon: <Contacts />, roles: ['manager', 'user'] },
  { id: 'reports', label: 'Reports', icon: <Assessment />, roles: ['manager'] },
  { id: 'calendar', label: 'Calendar', icon: <CalendarToday />, roles: ['manager', 'user'] },
  { id: 'activity', label: 'Activity', icon: <Timeline />, roles: ['manager', 'user'] },
  { id: 'security', label: 'Security', icon: <Security />, roles: ['admin'] },
  { id: 'database', label: 'Database', icon: <Storage />, roles: ['admin'] },
  { id: 'system', label: 'System', icon: <Settings />, roles: ['admin'] }
];

export default function Dashboard({ user, onLogout }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [activeTab, setActiveTab] = useState('dashboard');
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [focusDocumentId, setFocusDocumentId] = useState(null);

  const menuItems = MENU.filter((item) => item.roles.includes(user.role));

  const go = (tab) => {
    setActiveTab(tab);
    setMenuOpen(false);
  };

  const openDocument = useCallback((documentId) => {
    setFocusDocumentId(documentId);
    setActiveTab('documents');
  }, []);
  const clearFocus = useCallback(() => setFocusDocumentId(null), []);

  const openNotification = (item) => {
    if (item.documentId) openDocument(item.documentId);
    else if (item.taskId) go('tasks');
  };

  const pages = {
    companies: () => <CompaniesPage />,
    users: () => <UserManagement user={user} />,
    documents: () => <DocumentsPage user={user} focusDocumentId={focusDocumentId} onFocusHandled={clearFocus} />,
    approvals: () => <ApprovalsPage user={user} onOpenDocument={openDocument} />,
    tasks: () => <TasksPage user={user} onOpenDocument={openDocument} />,
    clients: () => <ClientsPage user={user} />,
    reports: () => <ReportsPage onOpenDocument={openDocument} />,
    security: () => <SecurityMonitoring />,
    database: () => <DatabaseManagement />,
    system: () => <SystemManagement />,
    calendar: () => <DocumentCalendar user={user} />,
    activity: () => <ActivityFeed user={user} />
  };
  const renderPage = pages[activeTab]
    || (() => (user.role === 'admin' ? <DashboardHome user={user} /> : <UserDashboard user={user} />));

  const menu = (
    <Box sx={{ overflow: 'auto', p: 2 }}>
      <List sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        {menuItems.map((item) => (
          <ListItemButton
            key={item.id}
            selected={activeTab === item.id}
            onClick={() => go(item.id)}
            sx={{
              borderRadius: 2,
              '&.Mui-selected, &.Mui-selected:hover': {
                bgcolor: 'primary.main',
                color: 'common.white',
                '& .MuiListItemIcon-root': { color: 'common.white' }
              }
            }}
          >
            <ListItemIcon sx={{ minWidth: 40 }}>{item.icon}</ListItemIcon>
            <ListItemText primary={item.label} primaryTypographyProps={{ fontWeight: 500 }} />
          </ListItemButton>
        ))}
      </List>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
      <AppBar
        position="fixed"
        color="inherit"
        elevation={0}
        sx={{ zIndex: (t) => t.zIndex.drawer + 1, borderBottom: 1, borderColor: 'divider' }}
      >
        <Toolbar sx={{ gap: 1 }}>
          {isMobile && (
            <IconButton edge="start" onClick={() => setMenuOpen(true)} aria-label="Open menu"><MenuIcon /></IconButton>
          )}
          <Box sx={{ flexGrow: 1, display: 'flex', alignItems: 'center', gap: 1, color: 'primary.main', minWidth: 0 }}>
            <Description />
            <Typography variant="h6" noWrap sx={{ fontWeight: 700 }}>
              {isMobile ? 'DMS' : 'Document Management'}
            </Typography>
          </Box>
          {user.role !== 'admin' && <NotificationBell onOpen={openNotification} />}
          <Tooltip title="My account">
            <Button color="inherit" onClick={() => setAccountOpen(true)} startIcon={<AccountCircle />} sx={{ textTransform: 'none' }}>
              {!isMobile && (
                <Box textAlign="left" lineHeight={1.2}>
                  <Typography variant="body2" fontWeight={500}>{user.username}</Typography>
                  <Typography variant="caption" color="text.secondary" textTransform="capitalize">{user.role}</Typography>
                </Box>
              )}
            </Button>
          </Tooltip>
          <Tooltip title="Log out">
            <IconButton onClick={onLogout} aria-label="Log out"><ExitToApp /></IconButton>
          </Tooltip>
        </Toolbar>
      </AppBar>

      <Drawer
        variant={isMobile ? 'temporary' : 'permanent'}
        open={isMobile ? menuOpen : true}
        onClose={() => setMenuOpen(false)}
        ModalProps={{ keepMounted: true }}
        sx={{
          width: isMobile ? undefined : DRAWER_WIDTH,
          flexShrink: 0,
          '& .MuiDrawer-paper': { width: DRAWER_WIDTH, boxSizing: 'border-box', borderRight: 1, borderColor: 'divider' }
        }}
      >
        <Toolbar />
        {menu}
      </Drawer>

      <Box component="main" sx={{ flexGrow: 1, minWidth: 0, p: { xs: 2, md: 4 } }}>
        <Toolbar />
        <Container maxWidth="xl" disableGutters={isMobile} sx={{ mt: { xs: 1, md: 2 } }}>
          {renderPage()}
        </Container>
      </Box>

      <AccountDialog open={accountOpen} onClose={() => setAccountOpen(false)} />
    </Box>
  );
}
