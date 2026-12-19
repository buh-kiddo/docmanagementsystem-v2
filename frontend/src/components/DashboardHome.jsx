import React, { useState, useEffect } from 'react';
import {
  Grid,
  Card,
  CardContent,
  Typography,
  Box,
  Alert
} from '@mui/material';
import {
  Business,
  People,
  Description,
  TrendingUp
} from '@mui/icons-material';
import { companyAPI, userAPI, documentAPI, errorMessage } from '../utils/api';

const DashboardHome = ({ user }) => {
  const [loadError, setLoadError] = useState('');
  const [stats, setStats] = useState({
    companies: 0,
    users: 0,
    documents: 0
  });

  useEffect(() => {
    const fetchStats = async () => {
      try {
        if (user.role === 'admin') {
          const [companies, users] = await Promise.all([
            companyAPI.getAll().catch(() => []),
            userAPI.getAll().catch(() => [])
          ]);
          setStats({
            companies: companies.length,
            users: users.length,
            documents: 0
          });
        } else {
          const [users, documents] = await Promise.all([
            userAPI.getAll().catch(() => []),
            documentAPI.getAll().catch(() => [])
          ]);
          setStats({
            companies: 1,
            users: users.length,
            documents: documents.length
          });
        }
      } catch (error) {
        setLoadError(errorMessage(error, 'Could not load statistics'));
        setStats({ companies: 0, users: 0, documents: 0 });
      }
    };

    fetchStats();
  }, [user.role]);

  const StatCard = ({ title, value, icon, color }) => (
    <Card sx={{
      background: 'white',
      border: `2px solid ${color}`,
      boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
    }}>
      <CardContent sx={{ p: 3 }}>
        <Box display="flex" alignItems="center" justifyContent="space-between">
          <Box>
            <Typography variant="h3" component="div" sx={{ fontWeight: 700, mb: 1, color: 'text.primary' }}>
              {value}
            </Typography>
            <Typography variant="body1" sx={{ fontWeight: 500, color: 'text.secondary' }}>
              {title}
            </Typography>
          </Box>
          <Box
            sx={{
              backgroundColor: color,
              borderRadius: 3,
              width: 56,
              height: 56,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {React.cloneElement(icon, { sx: { fontSize: 28, color: 'white' } })}
          </Box>
        </Box>
      </CardContent>
    </Card>
  );

  return (
    <Box>
      {loadError && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setLoadError('')}>{loadError}</Alert>}
      <Typography variant="h4" gutterBottom>
        Welcome, {user.username}!
      </Typography>
      <Typography variant="body1" color="textSecondary" gutterBottom>
        Role: {user.role.charAt(0).toUpperCase() + user.role.slice(1)}
      </Typography>

      <Grid container spacing={3} sx={{ mt: 2 }}>
        {user.role === 'admin' && (
          <Grid item xs={12} sm={6} md={3}>
            <StatCard
              title="Companies"
              value={stats.companies}
              icon={<Business sx={{ color: 'white' }} />}
              color="primary.main"
            />
          </Grid>
        )}
        <Grid item xs={12} sm={6} md={3}>
          <StatCard
            title="Users"
            value={stats.users}
            icon={<People sx={{ color: 'white' }} />}
            color="success.main"
          />
        </Grid>
        {user.role !== 'admin' && (
          <Grid item xs={12} sm={6} md={3}>
            <StatCard
              title="Documents"
              value={stats.documents}
              icon={<Description sx={{ color: 'white' }} />}
              color="warning.main"
            />
          </Grid>
        )}
        <Grid item xs={12} sm={6} md={3}>
          <StatCard
            title="Active"
            value="100%"
            icon={<TrendingUp sx={{ color: 'white' }} />}
            color="error.main"
          />
        </Grid>
      </Grid>

      <Card sx={{ mt: 4, borderRadius: 3 }}>
        <CardContent sx={{ p: 4 }}>
          <Box display="flex" alignItems="center" mb={3}>
            <Box
              sx={{
                backgroundColor: 'primary.main',
                borderRadius: 2,
                width: 48,
                height: 48,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                mr: 2
              }}
            >
              <TrendingUp sx={{ color: 'white' }} />
            </Box>
            <Typography variant="h5" sx={{ fontWeight: 600 }}>
              System Overview
            </Typography>
          </Box>
          <Typography variant="body1" color="text.secondary" sx={{ mb: 3, lineHeight: 1.6 }}>
            This Document Management System provides comprehensive document handling capabilities for modern businesses.
          </Typography>
          <Grid container spacing={2}>
            {['Quotations', 'Local Purchase Orders (L.P.O)', 'Invoices', 'Receipts', 'Delivery Notes'].map((item) => (
              <Grid item xs={12} sm={6} md={4} key={item}>
                <Box
                  sx={{
                    p: 2,
                    bgcolor: 'background.default',
                    borderRadius: 2,
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <Typography variant="body2" sx={{ fontWeight: 500 }}>
                    • {item}
                  </Typography>
                </Box>
              </Grid>
            ))}
          </Grid>
        </CardContent>
      </Card>
    </Box>
  );
};

export default DashboardHome;